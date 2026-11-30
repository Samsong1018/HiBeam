// Feature: app2-monthly-import, Property 21: The savings sentence matches the savings line
// **Validates: Requirements 2.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport } from '../APP2/import/report.mjs';

const target = fc.oneof(fc.integer({ min: 0, max: 5000 }), fc.constantFrom(0, 1, 600));

test('over, exactly on and under the target each read their own way, and the first savings row is the one used', () => {
  fc.assert(fc.property(target, fc.integer({ min: -3, max: 3 }), fc.constantFrom('Savings', 'Roth IRA', '401(k)', 'Retirement', 'Investing'), (budget, diff, name) => {
    const actual = diff === 0 ? budget : budget + diff * 37;
    const rows = [{ Category: name, 'Budget ($)': budget, 'Actual ($)': actual }, { Category: 'Savings 2', 'Budget ($)': 9, 'Actual ($)': 1 }];
    const { caption } = BuildReport({ 'Budget vs Actual': rows }, { year: 2026 });
    const money = (n) => `$${Math.abs(n).toLocaleString('en-US')}`;
    const want = actual > budget ? `${name} hit the ${money(budget)} target with ${money(actual - budget)} to spare.`
      : actual === budget ? `${name} hit the ${money(budget)} target.`
        : `${name} came in ${money(budget - actual)} under the ${money(budget)} target.`;
    assert.ok(caption.includes(want), `${want} in ${caption}`);
    assert.ok(!caption.includes('Savings 2'));
  }));
});
