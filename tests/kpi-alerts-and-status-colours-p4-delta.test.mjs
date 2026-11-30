// Feature: kpi-alerts-and-status-colours, Property 4: Delta is the aggregate difference
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { kpiDelta } from '../Web/frontend/scripts/editor/kpi.js';
import { aggregate, toNumber, AGGREGATIONS } from '../Web/frontend/scripts/editor/data.js';

const AGGS = [...Object.keys(AGGREGATIONS), 'median'];
const cell = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: -1000, max: 1000 }) },
  { weight: 2, arbitrary: fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 }) },
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 9999 }).map((n) => `$${n.toLocaleString('en-US')}`) },
  { weight: 1, arbitrary: fc.constantFrom('n/a', '', null, undefined, NaN, Infinity, '—') },
  { weight: 1, arbitrary: fc.constantFrom(1.7e308, -1.7e308) },
);

test('Property 4: delta is aggregate(all) minus aggregate(all but newest), or null', () => {
  fc.assert(fc.property(fc.array(cell, { maxLength: 12 }), fc.constantFrom(...AGGS), (values, agg) => {
    const snapshot = [...values];
    const got = kpiDelta(values, agg);
    assert.deepEqual(values, snapshot, 'input is not changed');
    const numeric = values.map(toNumber).filter((n) => n !== null).length;
    if (agg === 'count' || numeric < 2) return assert.equal(got, null);
    const diff = aggregate(values, agg) - aggregate(values.slice(0, -1), agg);
    if (Number.isFinite(diff)) assert.ok(Object.is(got, diff) || got === diff, `${got} vs ${diff}`);
    else assert.equal(got, null, 'a non-finite change is hidden');
  }), { numRuns: 500 });
});

test('Property 4: last is newest minus previous, sum is the newest row', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: -100000, max: 100000 }), { minLength: 2, maxLength: 20 }), (nums) => {
    assert.equal(kpiDelta(nums, 'last'), nums.at(-1) - nums.at(-2));
    assert.equal(kpiDelta(nums, 'sum'), nums.at(-1));
    assert.equal(kpiDelta(nums), nums.at(-1), 'sum is the default');
    assert.equal(kpiDelta(nums, 'count'), null);
  }));
});

test('Property 4: fewer than two numeric rows, or a non-array, gives null', () => {
  fc.assert(fc.property(fc.anything().filter((v) => !Array.isArray(v)), (v) => kpiDelta(v, 'last') === null));
  assert.equal(kpiDelta([], 'last'), null);
  assert.equal(kpiDelta([5], 'sum'), null);
  assert.equal(kpiDelta(['x', 5, null], 'last'), null);
});

test('Property 4: a change that overflows is null, not Infinity', () => {
  assert.equal(kpiDelta([1.7e308, 1.7e308], 'sum'), null);
  assert.equal(kpiDelta([-1.7e308, 1.7e308], 'last'), null);
});
