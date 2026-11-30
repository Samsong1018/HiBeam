// Feature: app2-monthly-import, Property 8: An amount cell is a number or a plain decimal, nothing else
// **Validates: Requirements 2.9**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport } from '../APP2/import/report.mjs';
import { oddAmount, refAmount } from './app2-import-arbitraries.mjs';

const budgetRows = (cells, field) => cells.map((c) => ({ Category: 'Dining Out', 'Budget ($)': field === 'Budget ($)' ? c : null, 'Actual ($)': field === 'Actual ($)' ? c : null }));

test('totals add up exactly the cells the amount rule accepts, and count the rest as nothing', () => {
  fc.assert(fc.property(fc.array(oddAmount, { maxLength: 8 }), (cells) => {
    const want = cells.reduce((sum, c) => sum + (refAmount(c) ?? 0), 0);
    assert.equal(BuildReport({ 'Budget vs Actual': budgetRows(cells, 'Budget ($)') }, { year: 2026 }).budgetTotal, Math.round(want) + 0);
    assert.equal(BuildReport({ 'Budget vs Actual': budgetRows(cells, 'Actual ($)') }, { year: 2026 }).spentTotal, Math.round(want) + 0);
  }), { numRuns: 500 });
});

test('look-alike numbers in text cells are not amounts', () => {
  for (const text of ['0x10', '0b11', '0o7', 'Infinity', 'NaN', '(5)', '--4', '1e999']) {
    assert.equal(BuildReport({ 'Budget vs Actual': budgetRows([text], 'Budget ($)') }, { year: 2026 }).budgetTotal, 0, text);
  }
  assert.equal(BuildReport({ 'Budget vs Actual': budgetRows(['$1,234', '-300', '12%'], 'Budget ($)') }, { year: 2026 }).budgetTotal, 946);
});
