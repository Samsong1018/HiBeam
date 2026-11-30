// Feature: kpi-sparklines-and-reference-lines, Property 4: Reference line shape and safety
// Validates: Requirements 4.4, 4.5, 4.6, 4.7, 4.8, 4.9
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { normalizeThresholds, MAX_THRESHOLD_LABEL, THRESHOLD_TONES } from '../Web/frontend/scripts/editor/data.js';
import { lineList } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test('Property 4: every output entry has only value, label and tone, with safe contents', () => {
  const before = Object.getOwnPropertyNames(Object.prototype).sort().join();
  fc.assert(fc.property(lineList, (list) => {
    for (const e of normalizeThresholds(list)) {
      assert.deepEqual(Object.keys(e).sort(), ['label', 'tone', 'value']);
      assert.equal(Object.getPrototypeOf(e), Object.prototype);
      assert.equal(typeof e.value, 'number');
      assert.ok(Number.isFinite(e.value));
      assert.ok(!Object.is(e.value, -0), 'minus zero is stored as 0');
      assert.equal(typeof e.label, 'string');
      assert.ok(e.label.length <= MAX_THRESHOLD_LABEL);
      assert.doesNotMatch(e.label, LONE_SURROGATE);
      assert.ok(THRESHOLD_TONES.includes(e.tone), `tone ${String(e.tone)}`);
    }
  }), { numRuns: 500 });
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), before, 'Object.prototype untouched');
  assert.equal({}.polluted, undefined);
  assert.equal({}.value, undefined);
});

test('Property 4: a label is the input cut at 24 units, or empty when it is not a string', () => {
  const label = fc.oneof(
    fc.string({ maxLength: 60 }),
    fc.constantFrom('a'.repeat(23) + '\u{1F600}', 'a'.repeat(24) + '\u{1F600}', 'a'.repeat(22) + '\u{1F600}x', '\u{1F600}'.repeat(13)),
    fc.constantFrom(7, null, undefined, true, ['a'], { toString: {} }, { toString: () => 'x' }),
  );
  fc.assert(fc.property(label, (l) => {
    const [e] = normalizeThresholds([{ value: 1, label: l }]);
    if (typeof l !== 'string') return assert.equal(e.label, '');
    assert.ok(l.startsWith(e.label));
    if (l.length <= MAX_THRESHOLD_LABEL) assert.equal(e.label, l);
    else assert.ok(e.label.length >= MAX_THRESHOLD_LABEL - 1, 'cuts at most one unit to keep a pair whole');
  }), { numRuns: 300 });
});

test('Property 4: unknown tones, crafted ones included, become warn; known tones stay', () => {
  fc.assert(fc.property(fc.oneof(fc.constantFrom(...THRESHOLD_TONES, '__proto__', 'constructor', 'toString', 'WARN', '', null, undefined, 7, { toString: () => 'ok' }, ['ok']), fc.string({ maxLength: 8 })), (tone) => {
    const [e] = normalizeThresholds([{ value: 1, tone }]);
    assert.equal(e.tone, THRESHOLD_TONES.includes(tone) ? tone : 'warn');
  }));
});

test('Property 4: cleaning twice equals cleaning once, and the input is not changed', () => {
  fc.assert(fc.property(lineList, (list) => {
    const snapshot = JSON.stringify(list);
    const once = normalizeThresholds(list);
    assert.equal(JSON.stringify(list), snapshot, 'input untouched');
    assert.deepEqual(normalizeThresholds(once), once);
  }), { numRuns: 300 });
});
