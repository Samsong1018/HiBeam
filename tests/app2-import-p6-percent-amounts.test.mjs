// Feature: app2-monthly-import, Property 6: A percent sign in an amount cell does not change the number
// **Validates: Requirements 2.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { OverBudget, BuildReport } from '../APP2/import/report.mjs';

const amount = fc.integer({ min: 0, max: 100000 });
// the same number written with and without a percent sign, a dollar sign, thousands commas and spaces
const decorate = (n, style) => {
  const body = style === 0 ? String(n) : n.toLocaleString('en-US');
  return [`${body}%`, `$${body}%`, ` ${body} % `, `${body}`][style % 4];
};

const row = (budget, actual) => [{ Category: 'Dining Out', 'Budget ($)': budget, 'Actual ($)': actual }];

test('Property 6: an amount with a % sign parses to the same number as without', () => {
  fc.assert(fc.property(amount, amount, fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 3 }), (budget, actual, sa, sb) => {
    const plain = OverBudget(row(budget, actual));
    const decorated = OverBudget(row(decorate(budget, sb), decorate(actual, sa)));
    assert.deepEqual(decorated, plain);
    if (actual > budget) assert.equal(decorated[0].over, actual - budget);
    else assert.equal(decorated.length, 0);
  }));
});

test('"150%" actual against a 100 budget is 50 over, and it is named in the caption', () => {
  assert.equal(OverBudget(row(100, '150%'))[0].over, 50);
  const { caption } = BuildReport({ 'Budget vs Actual': row('100%', '150%') }, { year: 2026 });
  assert.match(caption, /Dining Out \(\+\$50\) went furthest over budget\./);
});
