// Feature: power-packaging, Property 4: A stated tool count matches the count of registered tools
// **Validates: Requirements 3.1, 4.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, statedCountOk, statedToolCounts, statedReadOnlyCounts, autoApproveOf, readMcpJson, readReadme, readSkill, readPluginJson } from './power-packaging-helpers.mjs';

const n = fc.oneof(fc.constantFrom(0, 1, 9, 10, 19, 99), fc.integer({ min: 0, max: 99 }));
const phrase = (k, style) => [`gives Kiro ${k} tools for`, `gives Kiro ${k} [HiBeam](https://example.org) tools for`, `lists all ${k} tools.`][style];
const prose = fc.array(fc.stringMatching(/^[a-z]{1,8}$/), { maxLength: 6 }).map((w) => w.join(' '));

test('a stated count is accepted exactly when it equals the real count', () => {
  fc.assert(fc.property(n, fc.oneof(n, fc.constant(null)), fc.integer({ min: 0, max: 2 }), prose, prose, (stated, offset, style, a, b) => {
    const text = `${a} ${phrase(stated, style)} ${b}`;
    const real = offset === null ? Math.max(0, stated - 1) : offset;
    assert.equal(statedCountOk(text, real), stated === real);
  }), { numRuns: 300 });
});

test('two stated counts must both match', () => {
  fc.assert(fc.property(n, n, n, (x, y, real) => {
    const text = `${phrase(x, 0)}\n${phrase(y, 2)}`;
    assert.equal(statedCountOk(text, real), x === real && y === real);
  }));
});

test('text without a count is accepted', () => {
  fc.assert(fc.property(prose, n, (a, real) => {
    assert.deepEqual(statedToolCounts(a), []);
    assert.equal(statedCountOk(a, real), true);
  }));
});

test('the real README states 19 and every stated count equals the registered tools; read-only counts equal the auto-approve list', () => {
  const real = registeredTools().length;
  const approve = autoApproveOf(JSON.parse(readMcpJson())).length;
  const texts = [readReadme(), readSkill(), JSON.parse(readPluginJson()).description];
  assert.ok(statedToolCounts(readReadme()).length >= 1, 'README no longer states a tool count');
  for (const t of texts) {
    assert.equal(statedCountOk(t, real), true, `stated ${statedToolCounts(t)} vs ${real}`);
    assert.ok(statedReadOnlyCounts(t).every((x) => x === approve));
  }
});
