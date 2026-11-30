// Feature: chart-options, Property 2: Sort and top N order bars correctly
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { sortBars } from '../Web/frontend/scripts/editor/data.js';

// Values repeat on purpose (small integer range) so ties are common; null, undefined,
// NaN and a string stand for missing or non-numeric values.
const cell = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: -3, max: 3 }) },
  { weight: 1, arbitrary: fc.constantFrom(null, undefined, NaN, Infinity, 'x', 0, -0) },
  { weight: 1, arbitrary: fc.double({ noNaN: true, min: -50, max: 50 }) },
);

const chart = fc.integer({ min: 0, max: 12 }).chain((len) => fc.record({
  labels: fc.constant(Array.from({ length: len }, (_, i) => `L${i}`)),
  series: fc.array(
    fc.record({ label: fc.constantFrom('rev', 'cost', 'budget'), values: fc.array(cell, { minLength: len, maxLength: len }) }, { noNullPrototype: true }),
    { minLength: 1, maxLength: 3 },
  ),
  len: fc.constant(len),
}, { noNullPrototype: true }));

// topN around the limits: 0, 1, length - 1, length, length + 1, plus junk the code must ignore
const topNFor = (len) => fc.oneof(
  fc.constantFrom(0, 1, Math.max(len - 1, 0), len, len + 1),
  fc.integer({ min: -2, max: 15 }),
  fc.constantFrom(1.5, NaN, '3', null, undefined),
);

// An independent reading of the rules: rank is the first series' number, or null.
const rankOf = (data, i) => {
  const v = data.series[0].values[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
// true when i goes before j; ties go to the lower index
function before(data, dir) {
  return (i, j) => {
    const a = rankOf(data, i);
    const b = rankOf(data, j);
    if (a === null && b === null) return i < j;
    if (a === null) return false;
    if (b === null) return true;
    if (a === b) return i < j;
    return dir === 'asc' ? a < b : a > b;
  };
}
const orderBy = (idx, lt) => [...idx].sort((i, j) => (lt(i, j) ? -1 : lt(j, i) ? 1 : 0));

test('Property 2: sortBars orders, cuts and keeps every series aligned', () => {
  fc.assert(fc.property(
    chart.chain((d) => fc.tuple(fc.constant(d), fc.constantFrom('none', 'asc', 'desc', undefined, 'sideways'), topNFor(d.len))),
    ([data, sort, topN]) => {
      const { len, ...input } = data;
      const snapshot = structuredClone(input);
      const out = sortBars(input, { sort, topN });
      // 3.5: the input is not mutated
      assert.deepEqual(input, snapshot);

      const ordered = sort === 'asc' || sort === 'desc';
      const limit = Number.isInteger(topN) && topN > 0 ? topN : 0;
      const cuts = limit > 0 && limit < len;
      // 3.4: nothing to do returns the input itself
      if (!ordered && !cuts) {
        assert.equal(out, input);
        return;
      }
      const all = input.labels.map((_, i) => i);
      let expected = all;
      if (cuts) expected = orderBy(all, before(input, 'desc')).slice(0, limit);
      // 3.2: with sort none the kept bars stay in their original order
      expected = ordered ? orderBy(expected, before(input, sort)) : [...expected].sort((a, b) => a - b);
      // 3.1 and 3.2: the exact order, including ties (stable) and missing values last
      assert.deepEqual(out.labels, expected.map((i) => input.labels[i]));
      // 3.3: every series follows its labels and keeps the length of the labels
      assert.equal(out.series.length, input.series.length);
      out.series.forEach((s, k) => {
        assert.equal(s.label, input.series[k].label);
        assert.equal(s.values.length, out.labels.length);
        assert.deepEqual(s.values, expected.map((i) => input.series[k].values[i] ?? null));
      });
    },
  ), { numRuns: 1000 });
});

test('Property 2: desc puts the largest first and asc the smallest, missing values last in both', () => {
  fc.assert(fc.property(chart, fc.constantFrom('asc', 'desc'), ({ len, ...data }, sort) => {
    const out = sortBars(data, { sort });
    const ranks = out.series[0].values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
    const firstNull = ranks.indexOf(null);
    const numeric = firstNull === -1 ? ranks : ranks.slice(0, firstNull);
    assert.ok(ranks.slice(numeric.length).every((r) => r === null), 'a number came after a missing value');
    for (let i = 1; i < numeric.length; i += 1) {
      assert.ok(sort === 'asc' ? numeric[i - 1] <= numeric[i] : numeric[i - 1] >= numeric[i]);
    }
    assert.equal(out.labels.length, len);
  }));
});
