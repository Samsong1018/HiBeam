// Feature: chart-options, Property 3: Folding a pie keeps the total
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { foldPieSlices } from '../Web/frontend/scripts/editor/data.js';

// Real labels include the ones the fold wants for itself.
const POOL = ['Other', 'All other', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const value = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: -5, max: 20 }) },
  { weight: 1, arbitrary: fc.constantFrom(null, undefined, NaN, Infinity, 'x') },
);
const pie = fc.uniqueArray(fc.constantFrom(...POOL), { minLength: 0, maxLength: POOL.length }).chain((labels) => fc.record({
  labels: fc.constant(labels),
  series: fc.array(value, { minLength: labels.length, maxLength: labels.length }).map((values) => [{ label: 'share', values }]),
}, { noNullPrototype: true }));
const topNFor = (len) => fc.oneof(
  fc.constantFrom(0, 1, Math.max(len - 2, 0), Math.max(len - 1, 0), len, len + 1),
  fc.integer({ min: -1, max: 12 }),
  fc.constantFrom(NaN, 1.5, '2', null, undefined),
);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

test('Property 3: the folded pie adds up to the input and keeps the largest slices', () => {
  fc.assert(fc.property(pie.chain((d) => fc.tuple(fc.constant(d), topNFor(d.labels.length))), ([data, topN]) => {
    const snapshot = structuredClone(data);
    const out = foldPieSlices(data, topN);
    assert.deepEqual(data, snapshot, 'input was mutated');
    const len = data.labels.length;
    const limit = Number.isInteger(topN) && topN > 0 ? topN : 0;
    const values = data.series[0].values;

    // 4.3: nothing folds for topN 0, or topN of length - 1 and up (one slice would only lose its name)
    if (!limit || limit >= len - 1) {
      assert.equal(out.otherIndex, -1);
      assert.deepEqual(out.labels, data.labels);
      assert.deepEqual(out.series, data.series);
      return;
    }
    // 4.2: otherIndex marks the extra slice, which is last
    assert.equal(out.otherIndex, limit);
    assert.equal(out.labels.length, limit + 1);
    const outValues = out.series[0].values;
    assert.equal(outValues.length, limit + 1);
    // 4.1: the whole still adds up (integers, so the sums are exact)
    assert.equal(sum(outValues), sum(values.map(num)));
    // 4.1: the kept slices are the largest, largest first, and each keeps its own label and value
    const kept = outValues.slice(0, limit);
    for (let i = 1; i < kept.length; i += 1) assert.ok(kept[i - 1] >= kept[i]);
    const topValues = values.map(num).sort((a, b) => b - a).slice(0, limit);
    assert.deepEqual(kept, topValues);
    out.labels.slice(0, limit).forEach((label, i) => {
      const at = data.labels.indexOf(label);
      assert.ok(at >= 0, `unknown label ${label}`);
      assert.equal(kept[i], num(values[at]));
    });
    // 4.4: the folded slice never takes the name of a kept slice
    assert.ok(!out.labels.slice(0, limit).includes(out.labels[limit]), `duplicate label ${out.labels[limit]}`);
  }), { numRuns: 1500 });
});
