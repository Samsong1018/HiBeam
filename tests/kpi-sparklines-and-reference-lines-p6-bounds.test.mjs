// Feature: kpi-sparklines-and-reference-lines, Property 6: Axis bounds
// Validates: Requirements 5.1, 5.2, 5.3, 5.4
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { thresholdBounds } from '../Web/frontend/scripts/editor/data.js';
import { finiteNumber, notAList } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

const entry = fc.oneof(
  { weight: 6, arbitrary: finiteNumber.map((value) => ({ value })) },
  fc.constantFrom({ value: NaN }, { value: Infinity }, { value: '5' }, { value: null }, {}, null, undefined, 'x', 7),
);
const entries = fc.oneof(fc.array(entry, { maxLength: 6 }), fc.array(finiteNumber.map((value) => ({ value })), { minLength: 1, maxLength: 3 }));
const isNum = (e) => typeof e?.value === 'number' && Number.isFinite(e.value);

test('Property 6: null exactly when no entry has a finite numeric value', () => {
  fc.assert(fc.property(entries, (list) => {
    assert.equal(thresholdBounds(list) === null, !list.some(isNum));
  }));
  fc.assert(fc.property(notAList, (v) => assert.equal(thresholdBounds(v), null)));
});

test('Property 6: only suggested bounds, both finite, every line inside, no zero crossing', () => {
  fc.assert(fc.property(entries, (list) => {
    const b = thresholdBounds(list);
    if (b === null) return;
    assert.deepEqual(Object.keys(b).sort(), ['suggestedMax', 'suggestedMin']);
    assert.ok(Number.isFinite(b.suggestedMin) && Number.isFinite(b.suggestedMax), JSON.stringify(b));
    const values = list.filter(isNum).map((e) => e.value);
    values.forEach((v) => assert.ok(b.suggestedMin <= v && v <= b.suggestedMax, `${v} outside ${JSON.stringify(b)}`));
    if (values.every((v) => v >= 0)) assert.ok(b.suggestedMin >= 0);
    if (values.every((v) => v <= 0)) assert.ok(b.suggestedMax <= 0);
  }), { numRuns: 500 });
});

test('Property 6: values at the edge of the number range', () => {
  const edge = fc.constantFrom(Number.MAX_VALUE, -Number.MAX_VALUE, 1e308, -1e308, 1.7e308, 5e-324, -5e-324, 0, -0);
  fc.assert(fc.property(fc.array(edge, { minLength: 1, maxLength: 3 }), (vs) => {
    const b = thresholdBounds(vs.map((value) => ({ value })));
    assert.ok(Number.isFinite(b.suggestedMin) && Number.isFinite(b.suggestedMax));
    vs.forEach((v) => assert.ok(b.suggestedMin <= v && v <= b.suggestedMax));
  }));
});
