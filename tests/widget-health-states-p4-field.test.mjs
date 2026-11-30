// Feature: widget-health-states, Property 4: Which column is used
// **Validates: Requirements 2.5, 2.6, 2.7, 2.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { staleState, findTimeField, normalizeQuietConfig, QUIET_OPTIONS } from '../Web/frontend/scripts/editor/quiet.js';

const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);
const MIN = 60000;
const iso = (age) => new Date(NOW - age).toISOString();
const WINDOW = 60;

test('Property 4: no usable time in the quiet field means not quiet, with no lastSeen', () => {
  const unusable = fc.oneof(fc.constantFrom('', 'x', '14:05', 42, null, undefined, true, 'N/A', '2026-02-31'), fc.string());
  fc.assert(fc.property(fc.array(unusable, { maxLength: 15 }), fc.integer({ min: 2 * WINDOW * MIN, max: 1e10 }), (values, oldAge) => {
    // 'when' is a perfectly good old time column, but it is not the one chosen
    const rows = values.map((v) => ({ chosen: v, when: iso(oldAge) }));
    const st = staleState(rows, { quietAfter: WINDOW, quietField: 'chosen' }, NOW);
    assert.equal(st.quiet, false);
    assert.equal(st.lastSeen, null);
    assert.equal(st.field, 'chosen');
    // a chosen column that is in no row at all
    assert.equal(staleState(rows, { quietAfter: WINDOW, quietField: 'nope' }, NOW).quiet, false);
    assert.equal(staleState([], { quietAfter: WINDOW }, NOW).quiet, false);
  }));
});

test('Property 4: a set quietField is used, even when another column looks more like a time', () => {
  const age = fc.oneof(fc.integer({ min: 0, max: 5 * 86400000 }), fc.constantFrom(WINDOW * MIN - 1, WINDOW * MIN, WINDOW * MIN + 1));
  fc.assert(fc.property(age, age, fc.boolean(), (ageA, ageB, aFirst) => {
    const cols = aFirst ? ['a', 'b'] : ['b', 'a'];
    const rows = [Object.fromEntries(cols.map((c) => [c, iso(c === 'a' ? ageA : ageB)]))];
    assert.equal(staleState(rows, { quietAfter: WINDOW, quietField: 'a' }, NOW).quiet, ageA > WINDOW * MIN);
    assert.equal(staleState(rows, { quietAfter: WINDOW, quietField: 'b' }, NOW).quiet, ageB > WINDOW * MIN);
  }));
});

// k of n present values in 'ts' are full times, the rest are not
function rowsWith(n, k, tail = 0) {
  const rows = [];
  for (let i = 0; i < n; i += 1) rows.push({ label: `r${i}`, ts: i < k ? iso(i * MIN) : 'soon' });
  for (let i = 0; i < tail; i += 1) rows.push({ label: 'tail', ts: 'soon' });
  return rows;
}

test('Property 4: the auto-detected column needs 80% of its values to parse', () => {
  const count = fc.integer({ min: 1, max: 25 });
  const shape = count.chain((n) => fc.tuple(fc.constant(n), fc.oneof(
    fc.integer({ min: 0, max: n }),
    fc.constantFrom(Math.ceil(n * 0.8), Math.ceil(n * 0.8) - 1, Math.floor(n * 0.8), n, 0).map((k) => Math.min(n, Math.max(0, k))),
  )));
  fc.assert(fc.property(shape, ([n, k]) => {
    const rows = rowsWith(n, k);
    const found = findTimeField(rows);
    assert.equal(found, k * 5 >= n * 4 ? 'ts' : '', `n=${n} k=${k}`);
    const st = staleState(rows, { quietAfter: WINDOW }, NOW);
    assert.equal(st.field, found);
    if (!found) { assert.equal(st.quiet, false); assert.equal(st.lastSeen, null); }
  }));
});

test('Property 4: only the first 25 rows are sampled', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 60 }), (tail) => {
    assert.equal(findTimeField(rowsWith(25, 25, tail)), 'ts');
    const bad = [...rowsWith(25, 0), ...rowsWith(tail, tail)];
    assert.equal(findTimeField(bad), '');
  }));
});

test('Property 4: with several candidates the first one seen wins, blanks do not count against a column', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 10 }), (n, blanks) => {
    const rows = [];
    for (let i = 0; i < n; i += 1) rows.push({ first: iso(i * MIN), second: iso(i * MIN) });
    for (let i = 0; i < blanks; i += 1) rows.push({ first: i % 2 ? '' : null, second: iso(0) });
    assert.equal(findTimeField(rows), 'first');
    assert.equal(findTimeField(rows.map(({ first, second }) => ({ second, first }))), 'second');
  }));
});

test('Property 4: normalizeQuietConfig keeps an offered window and a short string, and is idempotent', () => {
  const offered = QUIET_OPTIONS.map((o) => o.value);
  const config = fc.oneof(fc.anything(), fc.record({
    quietAfter: fc.oneof(fc.constantFrom(...offered, ...offered.map(String), 7, -1, NaN, null), fc.anything()),
    quietField: fc.oneof(fc.string({ maxLength: 300 }), fc.constantFrom('x'.repeat(120), 'x'.repeat(121)), fc.anything()),
  }, { requiredKeys: [] }));
  const prop = fc.property(config, (c) => {
    const once = normalizeQuietConfig(c);
    assert.ok(offered.includes(once.quietAfter));
    assert.equal(typeof once.quietField, 'string');
    assert.ok(once.quietField.length <= 120);
    assert.deepEqual(normalizeQuietConfig(once), once);
    if (c && typeof c.quietField === 'string') assert.equal(once.quietField, c.quietField.slice(0, 120));
    if (c && offered.includes(c.quietAfter)) assert.equal(once.quietAfter, c.quietAfter);
  });
  fc.assert(prop); // a random run
  // seed -1423498428 found {"quietAfter":{"toString":false}}, which made Number() throw; run it every time
  fc.assert(prop, { seed: -1423498428 });
  assert.deepEqual(normalizeQuietConfig({ quietAfter: { toString: false } }), { quietAfter: 0, quietField: '' });
});
