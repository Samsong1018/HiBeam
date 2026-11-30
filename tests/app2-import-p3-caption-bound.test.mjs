// Feature: app2-monthly-import, Property 3: Caption bound
// **Validates: Requirements 2.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, MAX_CAPTION } from '../APP2/import/report.mjs';
import { oddAmount } from './app2-import-arbitraries.mjs';

const longName = fc.oneof(fc.string({ minLength: 1, maxLength: 300 }), fc.string({ unit: 'binary', minLength: 1, maxLength: 300 }));
const bigSheets = fc.record({
  'Budget vs Actual': fc.array(fc.record({ Category: longName, 'Budget ($)': oddAmount, 'Actual ($)': oddAmount }), { maxLength: 60 }),
  'Monthly Spending': fc.array(fc.record({ Month: longName, 'Spending ($)': oddAmount }), { maxLength: 6 }),
  'Net Worth': fc.array(fc.record({ Month: longName, 'Net Worth ($)': oddAmount }), { maxLength: 6 }),
  Debts: fc.array(fc.record({ Debt: longName, 'Balance ($)': oddAmount, 'APR (%)': oddAmount }), { maxLength: 30 }),
  Profile: fc.array(fc.record({ Field: fc.constant('Name'), Value: longName }), { maxLength: 2 }),
});

test('the caption is a string of at most 4000 characters for any rows, even with huge names and odd amounts', () => {
  assert.equal(MAX_CAPTION, 4000);
  fc.assert(fc.property(bigSheets, (sheets) => {
    const { caption } = BuildReport(sheets, { year: 2026 });
    assert.equal(typeof caption, 'string');
    assert.ok(caption.length <= MAX_CAPTION);
  }), { numRuns: 300 });
});

test('a 500-character category name reaches the caption cut to 60 characters', () => {
  const name = 'A'.repeat(500);
  const { caption } = BuildReport({ 'Budget vs Actual': [{ Category: name, 'Budget ($)': 1, 'Actual ($)': 9 }] }, { year: 2026 });
  assert.ok(caption.includes(`${'A'.repeat(60)} (+$8)`));
  assert.ok(!caption.includes('A'.repeat(61)));
});
