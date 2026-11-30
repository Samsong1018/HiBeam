// Feature: branded-public-view, Property 3: A bad logo is rejected on save, a good one is accepted
// **Validates: Requirements 2.1, 2.2, 8.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fc from 'fast-check';
import { isValidLogoUrl as clientIsValid } from '../Web/frontend/scripts/view/branding.js';
const require = createRequire(import.meta.url);
const { validateDashboardDefinition, IsValidLogoUrl } = require('../Web/backend/lib/validators.js');
const BASE = { name: 'Board', grid: { columns: 48, showGrid: true }, widgets: [] };
const withLogo = (logoUrl) => validateDashboardDefinition({ ...BASE, branding: { enabled: true, logoUrl } });
const label = fc.stringMatching(/^[a-z][a-z0-9]{0,10}$/);
const host = fc.tuple(label, fc.constantFrom('com', 'org', 'dev', 'io')).map(([l, t]) => `${l}.${t}`);
const pathPart = fc.stringMatching(/^(\/[A-Za-z0-9_.~-]{0,12}){0,4}$/);
const b64 = fc.stringMatching(/^[A-Za-z0-9+/]{1,200}$/);
const GOOD_TYPES = ['png', 'jpeg', 'webp', 'gif'];
// strings the rule must accept
const goodArb = fc.oneof(
  fc.tuple(host, pathPart).map(([h, p]) => `https://${h}${p}`),
  fc.tuple(host, fc.integer({ min: 1, max: 65535 }), pathPart).map(([h, port, p]) => `https://${h}:${port}${p}`),
  fc.tuple(fc.constantFrom(...GOOD_TYPES), b64, fc.constantFrom('', '=', '==')).map(([t, d, pad]) => `data:image/${t};base64,${d}${pad}`),
);
// strings the rule must refuse, each from a named category of Requirement 2.2
const badArb = fc.oneof(
  fc.tuple(host, pathPart).map(([h, p]) => `http://${h}${p}`),
  fc.tuple(host, pathPart).map(([h, p]) => `//${h}${p}`),
  fc.tuple(host, pathPart).map(([h, p]) => `${h}${p}`),
  pathPart.map((p) => `/img${p}`),
  fc.string({ maxLength: 30 }).map((s) => `javascript:${s}`),
  fc.string({ maxLength: 30 }).map((s) => `file:///${s}`),
  fc.string({ maxLength: 30 }).map((s) => `blob:https://example.com/${s}`),
  b64.map((d) => `data:image/svg+xml;base64,${d}`),
  fc.tuple(fc.constantFrom('text/html', 'text/plain', 'application/json', 'image/bmp', 'image/x-icon'), b64).map(([t, d]) => `data:${t};base64,${d}`),
  b64.map((d) => `data:image/png,${d}`), // not base64
  fc.tuple(label, label, host).map(([u, pw, h]) => `https://${u}:${pw}@${h}/x.png`),
  fc.tuple(label, host).map(([u, h]) => `https://${u}@${h}/x.png`),
  fc.tuple(host, fc.constantFrom(' ', '\t', '\n', '\r', '\u0000', '\u001f', '\u007f')).map(([h, c]) => `https://${h}/a${c}b.png`),
  host.map((h) => ` https://${h}/x.png`),
  host.map((h) => `https://${h}/${'a'.repeat(2048)}`),
  b64.map((d) => `data:image/png;base64,${d}${'A'.repeat(65536)}`),
  fc.constant(''),
  fc.constant('https://'),
);
test('every well-formed logo URL is accepted by the server and the client rule', () => {
  fc.assert(fc.property(goodArb, (url) => {
    assert.equal(IsValidLogoUrl(url), true, url);
    assert.equal(clientIsValid(url), true, url);
    assert.equal(withLogo(url).ok, true, url);
  }), { numRuns: 300 });
});
test('every refused category is rejected with a field message under branding.logoUrl', () => {
  fc.assert(fc.property(badArb, (url) => {
    assert.equal(IsValidLogoUrl(url), false, url);
    assert.equal(clientIsValid(url), false, url);
    const res = withLogo(url);
    assert.equal(res.ok, false);
    assert.ok(typeof res.fields['branding.logoUrl'] === 'string' && res.fields['branding.logoUrl'].length > 0);
  }), { numRuns: 400 });
});
test('for any string, validation accepts exactly when IsValidLogoUrl does, and never echoes the input', () => {
  fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 80 }), fc.webUrl(), goodArb, badArb), (url) => {
    const res = withLogo(url);
    assert.equal(res.ok, IsValidLogoUrl(url));
    assert.equal(clientIsValid(url), IsValidLogoUrl(url));
    if (!res.ok && url.length > 40) assert.ok(!res.fields['branding.logoUrl'].includes(url));
  }), { numRuns: 400 });
});
test('the limits sit exactly at 2048 and 65536 characters', () => {
  const url = (n) => `https://a.example/${'a'.repeat(n - 'https://a.example/'.length)}`;
  assert.equal(IsValidLogoUrl(url(2048)), true);
  assert.equal(IsValidLogoUrl(url(2049)), false);
  const head = 'data:image/png;base64,';
  assert.equal(IsValidLogoUrl(head + 'A'.repeat(65536 - head.length)), true);
  assert.equal(IsValidLogoUrl(head + 'A'.repeat(65537 - head.length)), false);
});
