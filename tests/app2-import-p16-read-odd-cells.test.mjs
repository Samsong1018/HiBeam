// Feature: app2-monthly-import, Property 16: Reading a workbook gives back its rows, odd cells included
// **Validates: Requirements 1.1, 1.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import fc from 'fast-check';
import { ReadWorkbook } from '../APP2/import/workbook.mjs';

const libExcel = createRequire(import.meta.url)('exceljs');

const category = fc.oneof(fc.constantFrom('__proto__', 'toString', 'constructor', 'hasOwnProperty', 'valueOf', 'Dining', 'Rent'), fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,12}$/));
const amount = fc.oneof(
  fc.integer({ min: -100000, max: 100000 }), fc.double({ min: -1e6, max: 1e6, noNaN: true }).map((x) => x + 0),
  fc.constantFrom(1e15, -1e15, 1e300, 0, 0.5),
  fc.constantFrom('$1,234', '12%', '-300', 'n/a', '0x10', 'abc', '1e3'), fc.constant(null),
);
// a row of three cells, or an all-empty row
const row = fc.oneof(fc.tuple(category, amount, amount), fc.constant([null, null, null]));

test('rows come back keyed by the header, empty rows are skipped, text and magic names stay data', async () => {
  await fc.assert(fc.asyncProperty(fc.array(row, { maxLength: 8 }), async (rows) => {
    const book = new libExcel.Workbook();
    book.addWorksheet('Budget vs Actual').addRows([['Category', 'Budget ($)', 'Actual ($)'], ...rows]);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'app2-p16-'));
    const file = path.join(dir, 'book.xlsx');
    try {
      await book.xlsx.writeFile(file);
      const got = (await ReadWorkbook(file))['Budget vs Actual'];
      const want = rows.filter((r) => r.some((c) => c !== null)).map(([c, b, a]) => ({ Category: c, 'Budget ($)': b, 'Actual ($)': a }));
      assert.deepEqual(got, want);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }), { numRuns: 25 });
});
