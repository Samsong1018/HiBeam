// Feature: chart-options, Property 4: The time axis is ordered, contiguous and capped, and gaps are null
// **Validates: Requirements 5.3, 5.4, 5.5, 5.6**
// Keys are built with nextBucket from a local start, so they are real bucket starts
// in any time zone. The bases sit on the 2026 US daylight saving changes (8 Mar, 1 Nov).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { mergeTimeSeries, nextBucket, bucketStart, MAX_FILLED_BUCKETS } from '../Web/frontend/scripts/editor/data.js';

const BUCKETS = ['minute', 'hour', 'day', 'week', 'month'];
const BASES = [new Date(2026, 0, 1), new Date(2026, 2, 7, 22, 0), new Date(2026, 10, 1, 0, 0), new Date(2026, 11, 28, 23, 0), new Date(2025, 11, 31, 23, 59)]
  .map((d) => d.getTime());

// the first `count` bucket starts from base
function chain(base, bucket, count) {
  const out = [bucketStart(base, bucket)];
  while (out.length < count) out.push(nextBucket(out[out.length - 1], bucket));
  return out;
}

// span: how many buckets from first to last. Each series holds the first and last
// bucket or not, plus random positions in between.
const scenario = fc.record({
  bucket: fc.constantFrom(...BUCKETS),
  base: fc.constantFrom(...BASES),
  max: fc.integer({ min: 2, max: 12 }),
  spanShift: fc.constantFrom(-1, 0, 1, 2),
  extra: fc.integer({ min: 0, max: 15 }),
  useExtra: fc.boolean(),
  series: fc.array(fc.record({
    first: fc.boolean(),
    last: fc.boolean(),
    picks: fc.array(fc.nat(40), { maxLength: 8 }),
    seed: fc.integer({ min: -9, max: 9 }),
  }, { noNullPrototype: true }), { minLength: 1, maxLength: 3 }),
}, { noNullPrototype: true }).map((s) => {
  const span = Math.max(2, s.useExtra ? s.extra + 2 : s.max + s.spanShift);
  const all = chain(s.base, s.bucket, span);
  const series = s.series.map((x, n) => {
    const idx = new Set(x.picks.map((p) => p % span));
    if (n === 0 || x.first) idx.add(0); // series 0 pins both ends so the span is what we meant
    if (n === 0 || x.last) idx.add(span - 1);
    const keys = [...idx].sort((a, b) => a - b).map((i) => all[i]);
    return { keys, values: keys.map((k, j) => x.seed * 1000 + j) };
  });
  return { bucket: s.bucket, max: s.max, span, all, series };
});

test('Property 4: keys are unique and ascending, filled across the span up to the cap, gaps are null', () => {
  fc.assert(fc.property(scenario, ({ bucket, max, span, all, series }) => {
    const out = mergeTimeSeries(series, bucket, { maxBuckets: max });
    const present = [...new Set(series.flatMap((s) => s.keys))].sort((a, b) => a - b);

    // 5.3: unique, ascending, holds every real key
    for (let i = 1; i < out.keys.length; i += 1) assert.ok(out.keys[i - 1] < out.keys[i], 'keys must ascend without repeats');
    present.forEach((k) => assert.ok(out.keys.includes(k), `real key ${k} is missing`));
    assert.equal(out.labels.length, out.keys.length);

    if (span <= max) {
      // 5.4: the whole span is there, one bucket after the other
      assert.deepEqual(out.keys, all);
      for (let i = 1; i < out.keys.length; i += 1) assert.equal(out.keys[i], nextBucket(out.keys[i - 1], bucket));
    } else {
      // 5.5: past the cap nothing is added
      assert.deepEqual(out.keys, present);
    }
    assert.ok(out.keys.length <= Math.max(max, present.length), 'filling went past the cap');

    // 5.6: a missing bucket is null (never 0), a present one keeps its value, all series are as long as the axis
    assert.equal(out.datasets.length, series.length);
    out.datasets.forEach((data, n) => {
      assert.equal(data.length, out.keys.length);
      const byKey = new Map(series[n].keys.map((k, j) => [k, series[n].values[j]]));
      data.forEach((v, i) => {
        if (byKey.has(out.keys[i])) assert.equal(v, byKey.get(out.keys[i]));
        else assert.equal(v, null, `bucket ${i} should be a gap`);
      });
    });
  }), { numRuns: 1000 });
});

test('Property 4: with fill off the axis holds only the real buckets', () => {
  fc.assert(fc.property(scenario, ({ bucket, series }) => {
    const out = mergeTimeSeries(series, bucket, { fill: false });
    assert.deepEqual(out.keys, [...new Set(series.flatMap((s) => s.keys))].sort((a, b) => a - b));
  }));
});

test('Property 4: the default cap fills 500 buckets and refuses 501', () => {
  fc.assert(fc.property(fc.constantFrom(MAX_FILLED_BUCKETS - 1, MAX_FILLED_BUCKETS, MAX_FILLED_BUCKETS + 1, MAX_FILLED_BUCKETS + 2),
    fc.constantFrom(...BASES), fc.constantFrom('hour', 'day', 'minute'), (span, base, bucket) => {
      const all = chain(base, bucket, span);
      const out = mergeTimeSeries([{ keys: [all[0], all[span - 1]], values: [1, 2] }], bucket);
      if (span <= MAX_FILLED_BUCKETS) assert.deepEqual(out.keys, all);
      else assert.deepEqual(out.keys, [all[0], all[span - 1]]);
    }), { numRuns: 60 });
});
