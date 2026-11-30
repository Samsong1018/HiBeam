// Feature: table-number-formats, Property 6: Every decimals value from 0 to 6 is accepted
// **Validates: Requirements 1.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { normalizeColumnFormats, MAX_DECIMALS } from '../Web/frontend/scripts/editor/table-format.js';

const kind = fc.constantFrom('number', 'currency', 'percent', 'fixed');

test('Property 6: an integer decimals from 0 to 6 survives normalization', () => {
  fc.assert(fc.property(kind, fc.integer({ min: 0, max: 6 }), (k, decimals) => {
    const [out] = normalizeColumnFormats([{ column: 'c', kind: k, decimals }]);
    assert.equal(out.decimals, decimals);
  }));
});

test('Property 6: decimals outside 0 to 6, or not an integer, is dropped', () => {
  const bad = fc.oneof(
    fc.integer({ min: 7, max: 1000 }),
    fc.integer({ min: -1000, max: -1 }),
    fc.double({ noInteger: true, noNaN: true }),
    fc.constantFrom('2', null, NaN, Infinity),
  );
  fc.assert(fc.property(kind, bad, (k, decimals) => {
    const [out] = normalizeColumnFormats([{ column: 'c', kind: k, decimals }]);
    assert.equal('decimals' in out, false);
  }));
});

test('6 decimals is the largest accepted value', () => {
  assert.equal(MAX_DECIMALS, 6);
  assert.equal(normalizeColumnFormats([{ column: 'c', kind: 'fixed', decimals: 6 }])[0].decimals, 6);
  assert.equal(normalizeColumnFormats([{ column: 'c', kind: 'fixed', decimals: 7 }])[0].decimals, undefined);
});
