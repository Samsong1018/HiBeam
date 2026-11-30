// Feature: table-number-formats, Property 2: Totality, and non-numeric values pass through
// **Validates: Requirements 4.1, 4.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { formatTableCell, parseNumeric, normalizeColumnFormats } from '../Web/frontend/scripts/editor/table-format.js';
import { formatCellValue } from '../Web/frontend/scripts/editor/data.js';

const NOW = new Date('2026-11-26T12:00:00Z');
const OPTS = { locale: 'en-US', now: NOW };

const value = fc.oneof(
  fc.constantFrom(NaN, Infinity, -Infinity, null, undefined, true, false, '', ' ', '   ', '\t\n', '$1,200', '5%', '12abc', '1e3', '.5', '5.', '+5', '12,34', '0x10', '3241.88', ' 7 ', '-12'),
  fc.constantFrom({}, [], [1, 2], { a: 1 }, [[]]),
  fc.anything(),
  fc.double(),
  fc.integer(),
  fc.string(),
  fc.string({ unit: 'binary' }),
  fc.date({ noInvalidDate: true }).map((d) => d.toISOString()),
  fc.date({ noInvalidDate: true }).map((d) => d.toISOString().replace('Z', '+02:00')),
);

const format = fc.record({
  column: fc.constant('c'),
  kind: fc.constantFrom('number', 'currency', 'percent', 'fixed'),
  symbol: fc.string({ maxLength: 8 }),
  decimals: fc.option(fc.integer({ min: 0, max: 6 }), { nil: undefined }),
}).map((f) => normalizeColumnFormats([f])[0]);

test('Property 2: never throws, returns text, non-numeric values equal the unformatted result', () => {
  fc.assert(fc.property(value, format, (v, f) => {
    assert.ok(f, 'generated format should survive normalization');
    const out = formatTableCell(v, f, OPTS);
    assert.ok(out && typeof out === 'object' && 'text' in out && 'raw' in out);
    assert.ok(out.raw === null || typeof out.raw === 'string');
    if (parseNumeric(v) === null) {
      // the as-is path: formatCellValue passes non-strings through untouched,
      // so text is not always a string here (same as today's tables)
      assert.deepEqual(out, formatCellValue(v, NOW));
    } else {
      assert.equal(typeof out.text, 'string');
    }
  }));
});
