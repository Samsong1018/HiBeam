// Feature: widget-health-states, Property 7: A failed refresh keeps the last rows
// **Validates: Requirements 5.1, 5.2, 5.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { keepLastRows } from '../Web/frontend/scripts/editor/quiet.js';

const rows = fc.array(fc.record({ id: fc.integer(), v: fc.oneof(fc.integer(), fc.string(), fc.constant(null)) }), { maxLength: 6 });
const at = fc.oneof(fc.integer({ min: 1e12, max: 2e12 }), fc.constantFrom(1, 1e12, 1e12 + 1));
const entry = fc.record({ rows, at });

test('Property 7: every binding has last rows, so they are kept as they are', () => {
  fc.assert(fc.property(fc.array(entry, { minLength: 1, maxLength: 5 }), (kept) => {
    const before = JSON.stringify(kept);
    const out = keepLastRows(new Error('down'), kept);
    assert.equal(out.error, undefined);
    assert.equal(out.rowSets.length, kept.length);
    out.rowSets.forEach((set, i) => assert.equal(set, kept[i].rows, 'the same array, not a copy'));
    assert.equal(out.unreachable, Math.min(...kept.map((k) => k.at)));
    assert.equal(JSON.stringify(kept), before, 'input untouched');
  }));
});

test('Property 7: one binding with nothing kept means the error stands and no rows are kept', () => {
  const missing = fc.constantFrom(null, undefined, 0, false);
  fc.assert(fc.property(fc.array(entry, { maxLength: 4 }), missing, fc.array(entry, { maxLength: 4 }), fc.anything(), (before, none, after, err) => {
    const out = keepLastRows(err, [...before, none, ...after]);
    assert.equal(out.error, err);
    assert.ok(!('rowSets' in out));
    assert.ok(!('unreachable' in out));
  }));
});

test('Property 7: nothing to look up gives the error', () => {
  fc.assert(fc.property(fc.anything(), fc.constantFrom([], undefined, null), (err, kept) => {
    assert.deepEqual(keepLastRows(err, kept), { error: err });
  }));
});
