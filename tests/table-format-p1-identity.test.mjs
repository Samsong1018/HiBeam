// Feature: table-number-formats, Property 1: Unset is the identity
// **Validates: Requirements 3.1, 3.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { formatTableCell, formatLookup } from '../Web/frontend/scripts/editor/table-format.js';
import { formatCellValue } from '../Web/frontend/scripts/editor/data.js';

const NOW = new Date('2026-11-26T12:00:00Z');
const OPTS = { locale: 'en-US', now: NOW };

const value = fc.oneof(
  fc.anything(),
  fc.double(),
  fc.integer(),
  fc.string(),
  fc.constantFrom('', ' ', '$1,200', '5%', '12abc', '3241.88', ' 7 ', '-12', '2026-11-26T09:30:00Z', '2026-11-26T09:30:00.123+02:00', null, undefined, NaN, Infinity, true),
  fc.date({ min: new Date('2000-01-01'), max: new Date('2100-01-01'), noInvalidDate: true }).map((d) => d.toISOString()),
);

const otherFormat = fc.record({
  column: fc.string({ minLength: 1, maxLength: 10 }).filter((c) => c !== 'target'),
  kind: fc.constantFrom('number', 'currency', 'percent', 'fixed'),
  symbol: fc.string({ maxLength: 8 }),
  decimals: fc.integer({ min: 0, max: 6 }),
});

test('Property 1: unset columns render exactly like formatCellValue', () => {
  fc.assert(fc.property(value, fc.array(otherFormat, { maxLength: 10 }), (v, others) => {
    const expected = formatCellValue(v, NOW);
    assert.deepEqual(formatTableCell(v, null, OPTS), expected);
    assert.deepEqual(formatTableCell(v, undefined, OPTS), expected);
    // formats exist, but only for other columns
    const formatFor = formatLookup(others);
    assert.equal(formatFor('target'), null);
    assert.deepEqual(formatTableCell(v, formatFor('target'), OPTS), expected);
    // junk or missing settings behave like no setting
    assert.equal(formatLookup(undefined)('target'), null);
  }));
});
