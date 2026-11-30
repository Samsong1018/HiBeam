// Branded public view: example tests (the properties live in branded-public-view-p<N>-*.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { setBranding, normalizeDashboard } from '../Web/frontend/scripts/editor/model.js';
import { toTemplate, parseTemplate, fillTemplate } from '../Web/frontend/scripts/editor/template.js';
const require = createRequire(import.meta.url);
const { SecurityHeaders } = require('../Web/backend/lib/security.js');
const { validateDashboardDefinition } = require('../Web/backend/lib/validators.js');
const { pageMeta, publicBoardMeta, renderPage } = require('../Web/backend/lib/page-meta.js');
const CreateDashboardsRouter = require('../Web/backend/lib/routes/dashboards.js');
const ROOT = path.join(import.meta.dirname, '..');
const FRONTEND = path.join(ROOT, 'Web/frontend');
const BASE = { name: 'Board', grid: { columns: 48, showGrid: true }, widgets: [] };
const LOGO = 'https://cdn.example.com/logo.png';
async function listen(app) {
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
// ---- 1: routes ----
function dashboardApp() {
  const rows = new Map();
  const repos = {
    sources: { findOwnedIds: async () => [] },
    users: { getEmail: async () => 'owner@example.com' },
    dashboards: {
      list: async () => [...rows.values()],
      create: async (u, { id, name, definition }) => { rows.set(id, { id, name, definition, is_public: 0, updated_at: new Date() }); },
      get: async (u, id) => rows.get(id) || null,
      update: async (u, id, { name, definition }) => { const r = rows.get(id); if (!r) return false; Object.assign(r, { name, definition }); return true; },
    },
  };
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.userId = 7; next(); });
  app.use('/api/dashboards', CreateDashboardsRouter({ repos }));
  return app;
}
async function send(base, method, url, body) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
test('create and update refuse a bad logo with a message naming branding.logoUrl', async () => {
  const { server, base } = await listen(dashboardApp());
  try {
    const bad = await send(base, 'POST', '/api/dashboards', { ...BASE, branding: { enabled: true, logoUrl: 'http://a.example/x.png' } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /branding\.logoUrl: /);
    const made = await send(base, 'POST', '/api/dashboards', { ...BASE, branding: { enabled: true, title: ' status ', logoUrl: LOGO } });
    assert.equal(made.status, 201);
    assert.deepEqual(made.body.data.definition.branding, { enabled: true, title: 'status', logoUrl: LOGO });
    const id = made.body.data.id;
    const badUpdate = await send(base, 'PATCH', `/api/dashboards/${id}`, { ...BASE, branding: { enabled: true, logoUrl: 'javascript:alert(1)' } });
    assert.equal(badUpdate.status, 400);
    assert.match(badUpdate.body.error, /branding\.logoUrl: /);
    const kept = await send(base, 'PATCH', `/api/dashboards/${id}`, { ...BASE, branding: { enabled: false, title: 'status', logoUrl: LOGO } });
    assert.equal(kept.status, 200);
  } finally { server.close(); }
});
test('an unknown key inside branding, and a whitespace-only title, are rejected', () => {
  const unknown = validateDashboardDefinition({ ...BASE, branding: { enabled: true, color: 'red' } });
  assert.equal(unknown.ok, false);
  assert.ok(Object.keys(unknown.fields).some((k) => k.startsWith('branding')));
  for (const title of ['   ', '', '\n\t']) {
    const res = validateDashboardDefinition({ ...BASE, branding: { enabled: true, title } });
    assert.equal(res.ok, false, JSON.stringify(title));
    assert.ok('branding.title' in res.fields);
  }
  assert.equal(validateDashboardDefinition({ ...BASE, branding: { enabled: true, title: 'x'.repeat(81) } }).ok, false);
  assert.equal(validateDashboardDefinition({ ...BASE, branding: { title: 'no enabled flag' } }).ok, false);
  assert.equal(validateDashboardDefinition({ ...BASE, branding: { enabled: true } }).ok, true);
});
// ---- 2: CSP ----
test('img-src allows https: on /view and /edit only; the other directives never change', async () => {
  const app = express();
  app.use(SecurityHeaders());
  app.use((req, res) => res.send('ok'));
  const { server, base } = await listen(app);
  try {
    const csp = async (p) => (await fetch(base + p)).headers.get('content-security-policy');
    const directive = (policy, name) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
    const strict = "img-src 'self' data: blob:";
    for (const p of ['/view/abc', '/edit/abc']) assert.equal(directive(await csp(p), 'img-src'), `${strict} https:`, p);
    for (const p of ['/login', '/api/dashboards/abc', '/', '/viewer', '/account']) assert.equal(directive(await csp(p), 'img-src'), strict, p);
    const tight = await csp('/login');
    const loose = await csp('/view/abc');
    for (const name of ['script-src', 'connect-src', 'frame-src', 'default-src', 'style-src']) {
      assert.equal(directive(loose, name), directive(tight, name), name);
    }
    assert.ok(!/unsafe-inline/.test(directive(loose, 'script-src')));
  } finally { server.close(); }
});
// ---- 3: server-rendered head ----
const ID = 'abc123DEF456';
const brandedRow = (branding, name = 'Homelab <Ops>') => ({ id: ID, name, definition: { name, widgets: [{}, {}], ...(branding ? { branding } : {}) } });
async function page(getPublic) {
  const app = express();
  app.use(pageMeta({ dir: FRONTEND, baseUrl: 'https://dash.example.com', getPublic }));
  const { server, base } = await listen(app);
  try { return await (await fetch(`${base}/view/${ID}`)).text(); } finally { server.close(); }
}
const metaContent = (html, attr, key) => new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(html)?.[1];
test('a branded public board: title, og/twitter title, site name, application-name, description, favicon, body class', async () => {
  const html = await page(async () => brandedRow({ enabled: true, title: 'crypt-01 status', logoUrl: LOGO }));
  assert.match(html, /<title>crypt-01 status<\/title>/);
  assert.equal(metaContent(html, 'property', 'og:title'), 'crypt-01 status');
  assert.equal(metaContent(html, 'name', 'twitter:title'), 'crypt-01 status');
  assert.equal(metaContent(html, 'property', 'og:site_name'), 'crypt-01 status');
  assert.equal(metaContent(html, 'name', 'application-name'), 'crypt-01 status');
  for (const [attr, key] of [['name', 'description'], ['property', 'og:description'], ['name', 'twitter:description']]) {
    assert.equal(metaContent(html, attr, key), 'A live status page.');
  }
  assert.ok(!/HiBeam<\/title>|· HiBeam/.test(html));
  assert.match(html, /<body class="page-view is-branded">/);
  const icons = html.match(/<link rel="icon"[^>]*>/g);
  assert.deepEqual(icons, [`<link rel="icon" href="${LOGO}" referrerpolicy="no-referrer">`]);
});
test('branding enabled without a title uses the board name (1.4), and keeps the default icons without a logo', async () => {
  const html = await page(async () => brandedRow({ enabled: true }, 'Rack 12'));
  assert.match(html, /<title>Rack 12<\/title>/);
  assert.equal(metaContent(html, 'property', 'og:title'), 'Rack 12');
  assert.equal(metaContent(html, 'name', 'twitter:title'), 'Rack 12');
  assert.equal(metaContent(html, 'property', 'og:site_name'), 'Rack 12');
  assert.match(html, /<link rel="icon" href="\/favicon\.svg"/);
  assert.match(html, /is-branded/);
});
test('private or missing boards stay generic, and branding off keeps the HiBeam page', async () => {
  const generic = await page(async () => null);
  assert.match(generic, /<title>Dashboard · HiBeam<\/title>/);
  assert.match(generic, /<body class="page-view">/);
  const off = await page(async () => brandedRow({ enabled: false, title: 'zz-secret-title', logoUrl: LOGO }));
  assert.match(off, /<title>Homelab &lt;Ops&gt; · HiBeam<\/title>/);
  assert.ok(!off.includes('zz-secret-title') && !off.includes('is-branded'));
});
test('a hostile title and a quote in the logo URL are escaped; the logo is re-checked at render', async () => {
  const html = await page(async () => brandedRow({ enabled: true, title: '"><script>alert(1)</script>', logoUrl: 'https://a.example/x.png?a="b"&c=<d>' }));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /<title>&quot;&gt;&lt;script&gt;/);
  // a quote or angle bracket in the URL is allowed by the rule but must come out escaped
  assert.ok(!html.includes('href="https://a.example/x.png?a="b"'));
  assert.match(html, /href="https:\/\/a\.example\/x\.png\?a=%22b%22&amp;c=%3Cd%3E"|href="https:\/\/a\.example\/x\.png\?a=&quot;b&quot;&amp;c=&lt;d&gt;"/);
  // an unexpected stored value is dropped, not rendered
  const meta = await publicBoardMeta(async () => brandedRow({ enabled: true, title: 't', logoUrl: 'javascript:alert(1)' }), ID);
  assert.deepEqual(meta.branding, { title: 't' });
  assert.ok(!renderPage('<link rel="icon" href="/favicon.svg"><!--#meta-->', meta).includes('javascript'));
});
test('"$" patterns in a board name are inserted literally', async () => {
  const html = await page(async () => brandedRow({ enabled: true }, "Cost $& $' report"));
  assert.match(html, /<title>Cost \$&amp; \$&#39; report<\/title>/);
});
// ---- 6: editor model and templates ----
test('setBranding keeps title and logo when turned off, drops empty strings, and removes an empty block', () => {
  let d = { name: 'x', widgets: [] };
  assert.equal(setBranding(d, { enabled: false }), d);
  d = setBranding(d, { enabled: true, title: 'T', logoUrl: LOGO });
  d = setBranding(d, { enabled: false });
  assert.deepEqual(d.branding, { enabled: false, title: 'T', logoUrl: LOGO });
  d = setBranding(d, { enabled: true });
  assert.deepEqual(d.branding, { enabled: true, title: 'T', logoUrl: LOGO });
  d = setBranding(d, { title: '' });
  assert.deepEqual(d.branding, { enabled: true, logoUrl: LOGO });
  d = setBranding(setBranding(d, { logoUrl: '  ' }), { enabled: false });
  assert.equal('branding' in d, false);
  const same = setBranding({ name: 'x', widgets: [] }, { enabled: true });
  assert.equal(setBranding(same, { enabled: true }), same);
  assert.equal(setBranding({ name: 'x', widgets: [] }, { enabled: true, title: 'y'.repeat(200) }).branding.title.length, 80);
});
test('branding survives load, template export and import', () => {
  const branding = { enabled: true, title: 'crypt-01 status', logoUrl: LOGO };
  const dash = normalizeDashboard({ ...BASE, branding });
  assert.deepEqual(dash.branding, branding);
  assert.equal('branding' in normalizeDashboard(BASE), false);
  const { definition } = toTemplate(dash);
  assert.deepEqual(definition.branding, branding);
  const parsed = parseTemplate(JSON.stringify(definition));
  assert.deepEqual(fillTemplate(parsed).branding, branding);
  assert.deepEqual(normalizeDashboard(parsed).branding, branding);
});
// ---- 8: APP1 and the skeleton rule ----
test('the APP1 template validates, keeps the Kiroween theme and carries the branding', () => {
  const tpl = JSON.parse(readFileSync(path.join(ROOT, 'APP1/dashboard.template.json'), 'utf8').replace(/\{\{(\w+)\}\}/g, 'src_$1'));
  assert.deepEqual(tpl.branding, { enabled: true, title: 'crypt-01 status' });
  assert.equal(tpl.theme, 'kiroween');
  const res = validateDashboardDefinition(tpl);
  assert.equal(res.ok, true, JSON.stringify(res.fields));
  assert.deepEqual(res.value.branding, tpl.branding);
});
test('the branded-view code under Web/ does not mention APP1, Homelab or crypt-01', () => {
  const files = ['Web/frontend/scripts/view/branding.js', 'Web/frontend/scripts/view/main.js', 'Web/frontend/style/view.css',
    'Web/frontend/pages/view.html', 'Web/frontend/scripts/editor/model.js', 'Web/backend/lib/security.js',
    'Web/backend/lib/validators.js', 'Web/frontend/scripts/editor/inspector.js', 'Web/frontend/style/edit.css'];
  for (const f of files) assert.ok(!/APP1|homelab|crypt-01/i.test(readFileSync(path.join(ROOT, f), 'utf8')), f);
});
