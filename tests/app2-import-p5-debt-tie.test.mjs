// Feature: app2-monthly-import, Property 5: Debts with the same top APR keep input order
// **Validates: Requirements 2.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport } from '../APP2/import/report.mjs';

const debtsCaption = (debts) => BuildReport({ Debts: debts }, { year: 2026 }).caption;

const names = fc.uniqueArray(fc.stringMatching(/^[A-Z][a-z]{3,10}$/), { minLength: 2, maxLength: 6 });
const apr = fc.integer({ min: 0, max: 40 });

test('Property 5: when several debts share the highest APR, the first one is named', () => {
  fc.assert(fc.property(names, apr, fc.array(apr, { maxLength: 6 }), (debtNames, top, lower) => {
    // rows: every debt at `top`, or below it, with at least the first two at `top`
    const debts = debtNames.map((name, i) => ({
      Debt: name,
      'Balance ($)': 1000,
      'APR (%)': i < 2 ? top : Math.min(top, lower[i] ?? top),
    }));
    assert.ok(debtsCaption(debts).startsWith(`The ${debtNames[0]} is the ${top}% APR one`));
  }));
});

test('Property 5: the named debt is the first row among those with the maximum APR', () => {
  fc.assert(fc.property(names, fc.array(apr, { minLength: 6, maxLength: 6 }), (debtNames, aprs) => {
    const debts = debtNames.map((name, i) => ({ Debt: name, 'Balance ($)': 500, 'APR (%)': aprs[i] }));
    const max = Math.max(...debts.map((d) => d['APR (%)']));
    const first = debts.find((d) => d['APR (%)'] === max);
    assert.equal(debtsCaption(debts), `The ${first.Debt} is the ${max}% APR one, so it's first in line for extra payments.`);
  }));
});

test('two debts at 24.9% APR: the earlier row wins', () => {
  const caption = debtsCaption([
    { Debt: 'Visa', 'Balance ($)': 900, 'APR (%)': 24.9 },
    { Debt: 'Amex', 'Balance ($)': 700, 'APR (%)': 24.9 },
  ]);
  assert.match(caption, /^The Visa is the 24\.9% APR one/);
});
