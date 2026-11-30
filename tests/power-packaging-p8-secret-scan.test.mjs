// Feature: power-packaging, Property 8: The secret scan finds every planted shape and nothing in clean text
// **Validates: Requirements 7.2, 7.6, 7.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { scanSecrets, readBundle, readMcpJson, readPluginJson, readReadme, readSkill } from './power-packaging-helpers.mjs';

const KINDS = ['private-key', 'bearer-token', 'password-assignment', 'aws-key', 'github-token'];
const alnum = (min, max) => fc.stringMatching(new RegExp(`^[A-Za-z0-9]{${min},${max}}$`));
const prose = fc.array(fc.stringMatching(/^[a-z]{1,8}$/), { maxLength: 12 }).map((w) => w.join(' '));

const planted = fc.oneof(
  fc.constantFrom('RSA ', 'EC ', 'OPENSSH ', '').map((k) => ({ kind: 'private-key', text: `-----BEGIN ${k}PRIVATE KEY-----` })),
  fc.oneof(alnum(8, 8), alnum(9, 40)).map((t) => ({ kind: 'bearer-token', text: `Authorization: Bearer ${t}` })),
  fc.tuple(fc.constantFrom('HIBEAM_PASSWORD', 'password'), fc.oneof(alnum(1, 1), alnum(2, 20))).map(([k, v]) => ({ kind: 'password-assignment', text: `${k}=${v}` })),
  fc.stringMatching(/^[A-Z0-9]{16}$/).map((t) => ({ kind: 'aws-key', text: `AKIA${t}` })),
  fc.tuple(fc.constantFrom('ghp', 'gho', 'ghs'), alnum(36, 36)).map(([p, t]) => ({ kind: 'github-token', text: `${p}_${t}` })),
);
const clean = fc.constantFrom('HIBEAM_PASSWORD=your-password', 'HIBEAM_USERNAME=your-username', 'password=', 'HIBEAM_PASSWORD=', 'password= ', 'a password is needed', 'Authorization: Bearer: none', 'AKIA123', 'ghp_short', '-----BEGIN CERTIFICATE-----');

// position 0, the end, and anywhere between
const insertAt = (text, piece, pos) => `${text.slice(0, pos)} ${piece} ${text.slice(pos)}`;
const position = fc.oneof(fc.constant(0), fc.constant(1e9), fc.nat(60));

test('a planted secret shape is found at any position, and the result holds kinds only', () => {
  fc.assert(fc.property(prose, planted, position, (p, s, pos) => {
    const kinds = scanSecrets(insertAt(p, s.text, Math.min(pos, p.length)));
    assert.ok(kinds.includes(s.kind), `${s.kind} not found`);
    assert.ok(kinds.every((k) => KINDS.includes(k)), 'result must be kind names, not text');
  }), { numRuns: 300 });
});

test('clean prose, placeholders and empty assignments report nothing', () => {
  fc.assert(fc.property(prose, clean, position, (p, c, pos) => {
    assert.deepEqual(scanSecrets(insertAt(p, c, Math.min(pos, p.length))), []);
  }), { numRuns: 300 });
});

test('the real bundle and manifests contain no secret shape', () => {
  const files = { bundle: readBundle(), 'mcp.json': readMcpJson(), 'plugin.json': readPluginJson(), 'README.md': readReadme(), 'SKILL.md': readSkill() };
  for (const [name, text] of Object.entries(files)) assert.deepEqual(scanSecrets(text), [], `${name} has a secret shape`);
});
