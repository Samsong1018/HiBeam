// Feature: app2-monthly-import, Property 18: --year is exactly four digits, 1900 to 2999
// **Validates: Requirements 4.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ParseCli } from '../APP2/import/monthly-import.mjs';

const yearText = fc.oneof(
  fc.integer({ min: 1890, max: 3010 }).map(String),
  fc.constantFrom('1899', '1900', '2999', '3000', '0x7EA', '0X7ea', '2e3', '2.5e3', '0b11111101010', '0o3752', ' 2026', '2026 ', '+2026', '-2026', '2026.0', '02026', '', 'abc', 'Infinity', '٢٠٢٦'),
  fc.string({ maxLength: 8 }),
);

test('ParseCli accepts a --year iff it is four decimal digits in range, and says "four-digit year" otherwise', () => {
  fc.assert(fc.property(yearText, (text) => {
    const ok = /^\d{4}$/.test(text) && Number(text) >= 1900 && Number(text) <= 2999;
    if (ok) assert.equal(ParseCli(['book.xlsx', `--year=${text}`]).year, Number(text));
    else assert.throws(() => ParseCli(['book.xlsx', `--year=${text}`]), /four-digit year/);
  }), { numRuns: 1000 });
  assert.equal(ParseCli(['book.xlsx']).year, undefined);
});
