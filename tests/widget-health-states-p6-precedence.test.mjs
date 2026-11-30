// Feature: widget-health-states, Property 6: One state, worst first
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { widgetHealth, staleState, findMissingField } from '../Web/frontend/scripts/editor/quiet.js';

const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);
const MIN = 60000;
const iso = (age) => new Date(NOW - age).toISOString();

const FIELDS = ['a', 'b', 'ts'];
const value = fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 9 }), fc.constant('x'));
const age = fc.oneof(fc.integer({ min: -MIN, max: 3 * 86400000 }), fc.constantFrom(5 * MIN - 1, 5 * MIN, 5 * MIN + 1, 60 * MIN, 60 * MIN + 1));

const row = fc.oneof(
  { weight: 12, arbitrary: fc.record({ a: value, b: value, ts: age.map(iso) }, { requiredKeys: [] }) },
  { weight: 1, arbitrary: fc.constantFrom(null, 5, 'str', undefined) },
);
const rowSet = fc.array(row, { maxLength: 6 });
const needed = fc.array(fc.subarray(['a', 'b', 'c'], { maxLength: 3 }), { minLength: 1, maxLength: 3 });

const scenario = fc.record({
  error: fc.oneof(fc.constant(undefined), fc.constant(new Error('down'))),
  sets: fc.array(rowSet, { minLength: 1, maxLength: 3 }),
  needed,
  unreachable: fc.oneof(fc.constant(undefined), age.map((a) => NOW - a)),
  config: fc.record({ quietAfter: fc.constantFrom(0, 5, 60), quietField: fc.constantFrom('ts', '', 'a') }),
});

const input = (s) => ({ error: s.error, rowSets: s.sets, needed: s.needed, unreachable: s.unreachable, config: s.config });
const isRow = (r) => r && typeof r === 'object';
const has = (rows, f) => rows.some((r) => isRow(r) && Object.hasOwn(r, f));

// the spec's order, written out plainly
function expected(s) {
  if (s.error) return { state: 'error', quiet: null, missing: null };
  if (s.sets.every((rows) => !rows.length)) return { state: 'empty', quiet: null, missing: null };
  for (let i = 0; i < s.sets.length; i += 1) {
    if (!s.sets[i].length) continue;
    const field = (s.needed[i] || []).find((f) => !has(s.sets[i], f));
    if (field) return { state: 'missing', quiet: null, missing: { index: i, field } };
  }
  if (s.unreachable) return { state: 'ready', missing: null, quiet: { reason: 'unreachable', seenAt: s.unreachable } };
  const stale = s.sets.map((rows) => staleState(rows, s.config, NOW)).filter((st) => st.quiet);
  if (!stale.length) return { state: 'ready', missing: null, quiet: null };
  return { state: 'ready', missing: null, quiet: { reason: 'stale', seenAt: Math.max(...stale.map((st) => st.lastSeen)) } };
}

test('Property 6: the state follows the order error, empty, missing, ready', () => {
  fc.assert(fc.property(scenario, (s) => {
    assert.deepEqual(widgetHealth(input(s), NOW), expected(s));
  }), { numRuns: 500 });
});

test('Property 6: only a ready widget is ever quiet, and unreachable beats stale', () => {
  fc.assert(fc.property(scenario, (s) => {
    const out = widgetHealth(input(s), NOW);
    if (out.state !== 'ready') assert.equal(out.quiet, null);
    if (out.state === 'ready' && s.unreachable) assert.deepEqual(out.quiet, { reason: 'unreachable', seenAt: s.unreachable });
    if (out.state === 'missing') assert.ok(out.missing.field && Number.isInteger(out.missing.index));
    else assert.equal(out.missing, null);
  }), { numRuns: 300 });
});

test('Property 6: an error wins over everything else', () => {
  fc.assert(fc.property(scenario, (s) => {
    assert.equal(widgetHealth({ ...input(s), error: new Error('x') }, NOW).state, 'error');
  }));
});

test('Property 6: empty beats missing, and missing beats quiet', () => {
  fc.assert(fc.property(scenario, (s) => {
    const emptied = { ...input(s), error: undefined, rowSets: s.sets.map(() => []), needed: [['zzz']] };
    assert.equal(widgetHealth(emptied, NOW).state, 'empty');
    const old = [{ ts: iso(1e10) }];
    const withGone = widgetHealth({ rowSets: [old], needed: [['gone']], config: { quietAfter: 5, quietField: 'ts' } }, NOW);
    assert.equal(withGone.state, 'missing');
    assert.equal(withGone.quiet, null);
    assert.equal(widgetHealth({ rowSets: [old], needed: [['ts']], config: { quietAfter: 5, quietField: 'ts' } }, NOW).quiet.reason, 'stale');
  }));
});

test('Property 6: a binding with no rows is skipped, the first missing field is named, null values count as present', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 3 }), (emptyBefore) => {
    const sets = [...Array(emptyBefore).fill([]), [{ a: null }], [{ a: 1 }]];
    const need = [...Array(emptyBefore).fill(['a', 'b']), ['a'], ['a', 'q']];
    assert.deepEqual(findMissingField(need, sets), { index: emptyBefore + 1, field: 'q' });
    assert.equal(findMissingField(need.map(() => ['a']), sets), null);
  }));
});

test('Property 6: reversing the rows changes nothing', () => {
  fc.assert(fc.property(scenario, (s) => {
    const flipped = { ...input(s), rowSets: s.sets.map((rows) => [...rows].reverse()) };
    assert.deepEqual(widgetHealth(flipped, NOW), widgetHealth(input(s), NOW));
  }), { numRuns: 300 });
});

test('Property 6: odd input never throws', () => {
  fc.assert(fc.property(fc.anything(), fc.anything(), fc.anything(), fc.anything(), (rowSets, need, unreachable, config) => {
    const out = widgetHealth({ rowSets, needed: need, unreachable, config }, NOW);
    assert.ok(['error', 'empty', 'missing', 'ready'].includes(out.state));
  }));
});
