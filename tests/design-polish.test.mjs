// Design polish: branded 404 page, login layout, shared file-input rule, signed-out hint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CreateApp } = require('../Web/backend/server.js');
const FRONTEND = path.join(import.meta.dirname, '../Web/frontend');
const read = (p) => fs.readFileSync(path.join(FRONTEND, p), 'utf8');

async function withApp(fn) {
  const server = await new Promise((resolve) => { const s = CreateApp().listen(0, () => resolve(s)); });
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

test('an unknown page gets the branded 404 page with status 404', async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const body = await res.text();
    assert.match(body, /Back to dashboards/);
    assert.match(body, /class="site-logo"/);
    assert.doesNotMatch(body, /Cannot GET/);
  });
});

test('the 404 page has no inline script, so the CSP holds', () => {
  const html = read('404.html');
  for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.match(tag, /\ssrc="/);
  assert.doesNotMatch(html, /<script[^>]*>\s*[^<\s]/);
  assert.doesNotMatch(html, /\son[a-z]+="/);
});

test('/ still answers 200, and unknown API paths still answer JSON 404', async () => {
  await withApp(async (base) => {
    assert.equal((await fetch(`${base}/`)).status, 200);
    const api = await fetch(`${base}/api/nope`);
    assert.equal(api.status, 404);
    assert.match(api.headers.get('content-type'), /application\/json/);
    assert.equal((await api.json()).success, false);
  });
});

test('a POST to an unknown path does not get the page', async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/nope`, { method: 'POST' });
    assert.equal(res.status, 404);
    assert.doesNotMatch(await res.text(), /Back to dashboards/);
  });
});

test('the login page no longer has the decorative chart', () => {
  assert.doesNotMatch(read('pages/login.html'), /entry-chart|Characters per field/);
  assert.doesNotMatch(read('scripts/auth.js'), /renderChart|updateChart|entry-bar/);
  assert.doesNotMatch(read('style/login.css'), /entry-chart|entry-bar/);
});

test('the sign-in form comes right after the demo card in the forms column', () => {
  const html = read('pages/login.html');
  const forms = html.indexOf('class="auth-forms"');
  assert.ok(forms > html.indexOf('class="pitch"'));
  assert.ok(html.indexOf('data-demo-entry') > forms);
  assert.ok(html.indexOf('data-view="login"') > html.indexOf('data-demo-entry'));
  assert.match(read('style/login.css'), /\.auth-forms \{ display: contents; \}/);
});

test('both file-input dialogs use the one rule in general.css', () => {
  const general = read('style/general.css');
  assert.match(general, /\.modal-import input\[type="file"\],\s*\.source-fields input\[type="file"\]/);
  assert.doesNotMatch(read('style/home.css'), /input\[type="file"\]/);
  assert.doesNotMatch(read('style/edit.css'), /input\[type="file"\]/);
});

test('the signed-out note in localStorage is gone from view/main.js and auth.js', () => {
  assert.doesNotMatch(read('scripts/view/main.js'), /hibeam\.signedOut|writeSignedOut|readSignedOut|localStorage/);
  assert.doesNotMatch(read('scripts/auth.js'), /hibeam\.signedOut/);
});

// Run the real loadDashboard from view/main.js with stubbed collaborators and report which route came first.
async function routeOrder(metaContent) {
  const main = read('scripts/view/main.js');
  const start = main.indexOf('async function loadDashboard');
  const end = main.indexOf('\n}\n', start) + 3;
  const calls = [];
  const api = {
    getPublicDashboard: async () => { calls.push('public'); return { name: 'B' }; },
    getDashboard: async () => { calls.push('owner'); return { name: 'B', isOwner: true }; },
    getPublicDashboardData: async () => ({}),
  };
  const document = { querySelector: (sel) => (sel === 'meta[name="hibeam-session"]' && metaContent !== undefined ? { content: metaContent } : null) };
  const factory = new Function('api', 'document', 'createSourceRegistry', 'createPublicRegistry',
    `${main.slice(start, end)}\nreturn loadDashboard;`);
  const load = factory(api, document, () => ({ load: async () => {} }), () => ({}));
  const result = await load('dash_x');
  return { calls, signedIn: result.signedIn };
}

test('view/main.js goes straight to the public route when the session meta is "0"', async () => {
  assert.deepEqual(await routeOrder('0'), { calls: ['public'], signedIn: false });
});

test('view/main.js keeps the owner-first order when the session meta is "1" or missing', async () => {
  assert.deepEqual(await routeOrder('1'), { calls: ['owner'], signedIn: true });
  assert.deepEqual(await routeOrder(undefined), { calls: ['owner'], signedIn: true });
});
