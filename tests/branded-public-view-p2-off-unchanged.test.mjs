// Feature: branded-public-view, Property 2: With branding off, nothing changes
// **Validates: Requirements 1.2, 8.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { brandingMode } from '../Web/frontend/scripts/view/branding.js';
const require = createRequire(import.meta.url);
const now = require('../Web/backend/lib/page-meta.js');
// the module exactly as it was before this feature (tests/fixtures/page-meta-before-branding.cjs)
const before = require('./fixtures/page-meta-before-branding.cjs');
const { validateDashboardDefinition } = require('../Web/backend/lib/validators.js');
const FRONTEND = path.join(import.meta.dirname, '../Web/frontend');
const VIEW_HTML = fs.readFileSync(path.join(FRONTEND, 'pages/view.html'), 'utf8');
const OLD_VIEW_HTML = VIEW_HTML.replace('<!--#body-class-->', '');
const offArb = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.record({ enabled: fc.constant(false), title: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }), logoUrl: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }) }),
);
// No "$": the old code passed names to String.replace as a pattern, so "$&" and "$'" in a board name
// were expanded. The new code inserts them literally (checked in branded-public-view.test.mjs).
const nameArb = fc.oneof(fc.string({ minLength: 1, maxLength: 60 }).map((s) => s.replace(/\$/g, 's')), fc.constantFrom('Homelab <Ops>', 'A "quoted" & \'odd\' name'));
const idArb = fc.stringMatching(/^[A-Za-z0-9_-]{1,20}$/);
const urlOpts = fc.record({ baseUrl: fc.constantFrom('', 'https://dash.example.com'), index: fc.boolean(), description: fc.option(fc.string({ maxLength: 80 }).map((s) => s.replace(/\$/g, 's')), { nil: undefined }) });
test('the viewer mode is unbranded for every owner and preview value', () => {
  fc.assert(fc.property(offArb, fc.boolean(), fc.oneof(fc.boolean(), fc.constant('branded')), (branding, isOwner, preview) => {
    const mode = brandingMode({ branding, isOwner, preview });
    assert.equal(mode.branded, false);
    assert.equal(mode.showChrome, true);
    assert.equal(mode.showControls, true);
    assert.equal(mode.showPreviewBar, false);
    assert.equal(mode.showPreviewToggle, false);
  }));
});
test('buildMeta and renderPage give byte-identical output to the pre-feature code', () => {
  fc.assert(fc.property(nameArb, urlOpts, (title, opts) => {
    const meta = { title, url: '/view/x', ...opts };
    assert.equal(now.buildMeta(meta), before.buildMeta(meta));
    assert.equal(now.renderPage(VIEW_HTML, meta), before.renderPage(OLD_VIEW_HTML, meta));
    assert.equal(now.pageTitle(title), before.pageTitle(title));
  }), { numRuns: 300 });
});
test('a public board with branding absent or off gets the same meta as before', async () => {
  await fc.assert(fc.asyncProperty(idArb, nameArb, offArb, fc.integer({ min: 0, max: 5 }), async (id, name, branding, count) => {
    const definition = { name, widgets: Array.from({ length: count }, () => ({})), ...(branding === undefined ? {} : { branding }) };
    const legacy = { name, widgets: definition.widgets };
    const row = { id, name, definition };
    const newMeta = await now.publicBoardMeta(async () => row, id);
    const oldMeta = await before.publicBoardMeta(async () => ({ id, name, definition: legacy }), id);
    assert.deepEqual(newMeta, oldMeta);
    if (newMeta === null) return;
    assert.equal(now.renderPage(VIEW_HTML, newMeta), before.renderPage(OLD_VIEW_HTML, oldMeta));
  }), { numRuns: 200 });
});
test('validation returns the definition unchanged when branding is absent or off', () => {
  fc.assert(fc.property(offArb.filter((b) => b !== null), fc.string({ minLength: 1, maxLength: 30 }), (branding, name) => {
    // an off block may carry a title or logo; keep only values the schema accepts so the input is valid
    const off = branding && { enabled: false, ...(branding.title && branding.title.trim() === branding.title && branding.title.length <= 80 ? { title: branding.title } : {}) };
    const def = { name, grid: { columns: 48, showGrid: true }, widgets: [], ...(off ? { branding: off } : {}) };
    const res = validateDashboardDefinition(def);
    assert.equal(res.ok, true);
    assert.deepEqual(res.value, def);
  }));
});
