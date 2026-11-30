// Feature: app2-monthly-import, Property 10: Only a debt that is still owed can be first in line
// **Validates: Requirements 2.6, 2.11**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport } from '../APP2/import/report.mjs';
import { refAmount } from './app2-import-arbitraries.mjs';

const balance = fc.constantFrom(null, 0, -5, 0.4, 1, 100, '0', '$0', '$250', 'abc', '', -0);
const apr = fc.oneof(fc.integer({ min: 0, max: 30 }), fc.constantFrom(null, '', 'n/a', '19.9%', 24.9));
const names = fc.uniqueArray(fc.stringMatching(/^[A-Z][a-z]{4,9}$/), { minLength: 1, maxLength: 6 });

test('the named debt is the first row with the highest APR among debts still owed; none owed means no sentence', () => {
  fc.assert(fc.property(names, fc.array(fc.tuple(balance, apr), { minLength: 6, maxLength: 6 }), (debtNames, cells) => {
    const debts = debtNames.map((Debt, i) => ({ Debt, 'Balance ($)': cells[i][0], 'APR (%)': cells[i][1] }));
    const eligible = debts
      .map((d) => ({ name: d.Debt, apr: refAmount(d['APR (%)']), owed: refAmount(d['Balance ($)']) ?? 1 }))
      .filter((d) => d.apr !== null && d.owed > 0);
    const { caption } = BuildReport({ Debts: debts }, { year: 2026 });
    if (!eligible.length) return assert.equal(caption, '');
    const top = eligible.reduce((best, d) => (d.apr > best.apr ? d : best));
    assert.equal(caption, `The ${top.name} is the ${top.apr}% APR one, so it's first in line for extra payments.`);
  }), { numRuns: 500 });
});

test('a paid-off debt with the highest APR is skipped for the next one', () => {
  const { caption } = BuildReport({ Debts: [{ Debt: 'Old', 'Balance ($)': 0, 'APR (%)': 30 }, { Debt: 'Card', 'Balance ($)': 10, 'APR (%)': 20 }] }, { year: 2026 });
  assert.match(caption, /^The Card is the 20% APR one/);
});
