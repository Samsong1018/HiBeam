// Feature: chart-options, Property 5: Bucketing neither loses nor invents rows
// **Validates: Requirements 5.1, 5.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { bucketSeries, bucketStart, nextBucket } from '../Web/frontend/scripts/editor/data.js';

const BUCKETS = ['minute', 'hour', 'day', 'week', 'month'];

// Times at random, and times on boundaries: month ends, year ends, the 2026 daylight saving changes.
const EDGE_TIMES = [
  new Date(2026, 11, 31, 23, 59, 59, 999), new Date(2027, 0, 1, 0, 0, 0, 0), new Date(2026, 2, 8, 1, 59, 59), new Date(2026, 2, 8, 3, 0, 0),
  new Date(2026, 10, 1, 0, 59, 59), new Date(2026, 10, 1, 2, 0, 0), new Date(2026, 1, 28, 23, 59, 59), new Date(2024, 1, 29, 12, 0, 0),
  new Date(2026, 10, 30, 0, 0, 0), new Date(2026, 11, 6, 23, 59, 59), new Date(2026, 11, 7, 0, 0, 0),
].map((d) => d.getTime());
const time = fc.oneof(
  fc.constantFrom(...EDGE_TIMES),
  fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2030, 0, 1) }),
  fc.integer({ min: 0, max: 60 * 60 * 1000 * 30 }).map((o) => EDGE_TIMES[0] + o), // dense, so buckets repeat
);
const y = fc.oneof(
  { weight: 5, arbitrary: fc.integer({ min: -20, max: 50 }) },
  { weight: 2, arbitrary: fc.integer({ min: -20, max: 50 }).map(String) },
  { weight: 1, arbitrary: fc.constantFrom(null, undefined, 'n/a', '') },
);
// a row whose x parses, or one that can't be placed
const row = fc.oneof(
  { weight: 6, arbitrary: fc.record({ at: time, v: y }, { noNullPrototype: true }).map(({ at, v }) => ({ t: at, x: new Date(at).toISOString(), v })) },
  { weight: 1, arbitrary: fc.record({ x: fc.constantFrom(null, undefined, '', 'soon', 'n/a', 'xx-yy'), v: y }, { noNullPrototype: true }).map((r) => ({ t: null, ...r })) },
);

const numeric = (v) => (typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null));

test('Property 5: buckets are ordered bucket starts and add up to the rows that parse', () => {
  fc.assert(fc.property(fc.array(row, { maxLength: 40 }), fc.constantFrom(...BUCKETS), (rows, bucket) => {
    const input = rows.map((r) => ({ ts: r.x, val: r.v }));
    const snapshot = structuredClone(input);
    const placed = rows.map((r, i) => ({ ...r, i })).filter((r) => r.t !== null);
    const opts = (agg) => ({ xField: 'ts', yField: 'val', agg });
    const sum = bucketSeries(input, opts('sum'), bucket);
    assert.deepEqual(input, snapshot, 'rows were mutated');

    // 5.1: unique, ascending, each a bucket start, exactly the buckets the placed rows fall in
    for (let i = 1; i < sum.keys.length; i += 1) assert.ok(sum.keys[i - 1] < sum.keys[i]);
    sum.keys.forEach((k) => assert.equal(bucketStart(k, bucket), k));
    // each key is the start of its period in local time, read off the calendar and not from bucketStart
    sum.keys.forEach((k) => {
      const d = new Date(k);
      if (bucket === 'week') assert.equal(d.getDay(), 1, 'a week starts on Monday');
      if (bucket === 'month') assert.equal(d.getDate(), 1);
      if (['week', 'month', 'day'].includes(bucket)) assert.deepEqual([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()], [0, 0, 0, 0]);
      if (bucket === 'hour') assert.deepEqual([d.getMinutes(), d.getSeconds(), d.getMilliseconds()], [0, 0, 0]);
      if (bucket === 'minute') assert.deepEqual([d.getSeconds(), d.getMilliseconds()], [0, 0]);
    });
    // a row is in the week that starts on the Monday on or before its own date
    if (bucket === 'week') {
      placed.forEach((r) => {
        const d = new Date(r.t);
        const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
        assert.ok(sum.keys.includes(monday), 'row is not in its Monday week');
      });
    }
    assert.deepEqual(sum.keys, [...new Set(placed.map((r) => bucketStart(r.t, bucket)))].sort((a, b) => a - b));
    assert.equal(sum.values.length, sum.keys.length);
    // every placed row sits inside its bucket
    placed.forEach((r) => {
      const k = bucketStart(r.t, bucket);
      assert.ok(k <= r.t && r.t < nextBucket(k, bucket), 'row outside its bucket');
    });

    // 5.2: sum adds up to the numeric y of the placed rows, bucket by bucket
    sum.keys.forEach((k, j) => {
      const inBucket = placed.filter((r) => bucketStart(r.t, bucket) === k);
      assert.equal(sum.values[j], inBucket.reduce((a, r) => a + (numeric(r.v) ?? 0), 0));
    });
    // 5.2: count adds up to the number of placed rows
    const count = bucketSeries(input, opts('count'), bucket);
    assert.equal(count.values.reduce((a, b) => a + b, 0), placed.length);
    assert.deepEqual(count.keys, sum.keys);
    // 5.2: last is the y of the newest numeric row (later row wins a tie in time)
    const last = bucketSeries(input, opts('last'), bucket);
    last.keys.forEach((k, j) => {
      const newest = placed.filter((r) => bucketStart(r.t, bucket) === k && numeric(r.v) !== null)
        .sort((a, b) => a.t - b.t || a.i - b.i).pop();
      assert.equal(last.values[j], newest ? numeric(newest.v) : 0);
    });
  }), { numRuns: 800 });
});

test('Property 5: row order does not change the buckets', () => {
  fc.assert(fc.property(fc.array(row, { maxLength: 30 }), fc.constantFrom(...BUCKETS), fc.integer(), (rows, bucket, shift) => {
    const input = rows.map((r) => ({ ts: r.x, val: r.v }));
    const n = input.length || 1;
    const rotated = [...input.slice(Math.abs(shift) % n), ...input.slice(0, Math.abs(shift) % n)];
    const a = bucketSeries(input, { xField: 'ts', yField: 'val', agg: 'sum' }, bucket);
    const b = bucketSeries(rotated, { xField: 'ts', yField: 'val', agg: 'sum' }, bucket);
    assert.deepEqual(a, b);
  }));
});

// Seed 57609663 found [{"x":"2020-11-01T09:00:00.000Z"}], "minute": in a zone with a DST fall-back
// that night (America/Los_Angeles, 01:00 PST), setSeconds put the minute in the earlier 01:00 PDT,
// an hour before the row. These hold in every zone; they fail in Los Angeles on the old code.
test('Property 5: a row in the repeated hour of a DST fall-back stays in its own minute and hour', () => {
  [1604221200000, 1604221200000 + 37123, 1604221200000 + 1800000].forEach((t) => {
    ['minute', 'hour'].forEach((bucket) => {
      const k = bucketStart(t, bucket);
      assert.ok(k <= t && t < nextBucket(k, bucket), `${bucket} bucket of ${new Date(t).toISOString()}`);
    });
  });
});
