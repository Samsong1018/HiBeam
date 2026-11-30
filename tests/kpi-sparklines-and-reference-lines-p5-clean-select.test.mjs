// Feature: kpi-sparklines-and-reference-lines, Property 5: Reference line selection
// Validates: Requirements 4.1, 4.2, 4.3
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { normalizeThresholds, MAX_THRESHOLDS } from '../Web/frontend/scripts/editor/data.js';
import { lineList, notAList } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

// an independent reading of requirement 4.2
function readValue(entry) {
  if (entry === null || typeof entry !== 'object') return null;
  const v = entry.value;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

test('Property 5: the kept lines are the first valid ones, in input order, up to the cap', () => {
  fc.assert(fc.property(lineList, (list) => {
    const expected = list.map(readValue).filter((v) => v !== null).slice(0, MAX_THRESHOLDS);
    const got = normalizeThresholds(list).map((e) => e.value);
    assert.equal(got.length, expected.length);
    got.forEach((v, i) => assert.ok(v === expected[i], `line ${i}: ${v} vs ${expected[i]}`));
  }), { numRuns: 500 });
});

test('Property 5: invalid entries do not use up the cap', () => {
  const bad = fc.constantFrom('junk', null, { value: 'lots' }, { value: Infinity }, { value: '1e400' }, { value: '' }, {});
  fc.assert(fc.property(fc.array(bad, { maxLength: 6 }), fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 0, maxLength: 6 }), (junk, good) => {
    const list = [...junk, ...good.map((value) => ({ value }))];
    assert.deepEqual(normalizeThresholds(list).map((e) => e.value), good.slice(0, MAX_THRESHOLDS).map((v) => v + 0));
  }));
});

test('Property 5: anything that is not a list gives an empty list', () => {
  fc.assert(fc.property(notAList, (v) => {
    assert.deepEqual(normalizeThresholds(v), []);
  }));
});
