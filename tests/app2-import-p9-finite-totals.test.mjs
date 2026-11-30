// Feature: app2-monthly-import, Property 9: Totals are finite whole numbers
// **Validates: Requirements 2.10**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, ApplyReport } from '../APP2/import/report.mjs';
import { oddAmount } from './app2-import-arbitraries.mjs';

const rows = fc.array(fc.record({ Category: fc.constant('Rent'), 'Budget ($)': oddAmount, 'Actual ($)': oddAmount }), { maxLength: 10 });

test('budgetTotal and spentTotal are finite integers, and so are the thresholds on the board', () => {
  fc.assert(fc.property(rows, (budget) => {
    const r = BuildReport({ 'Budget vs Actual': budget }, { year: 2026 });
    assert.ok(Number.isInteger(r.budgetTotal) && Number.isInteger(r.spentTotal));
    const def = { widgets: [{ id: 'w_spent', type: 'kpi', config: {} }] };
    const { config } = ApplyReport(def, r).definition.widgets[0];
    assert.ok(Number.isInteger(config.alertAt) && Number.isInteger(config.warnAt));
    assert.equal(JSON.parse(JSON.stringify(config)).alertAt, config.alertAt, 'survives JSON');
  }), { numRuns: 500 });
});

test('two cells of 1e308 do not overflow the total', () => {
  const big = [{ Category: 'a', 'Budget ($)': 1e308, 'Actual ($)': 1 }, { Category: 'b', 'Budget ($)': 1e308, 'Actual ($)': 1 }];
  assert.ok(Number.isFinite(BuildReport({ 'Budget vs Actual': big }, { year: 2026 }).budgetTotal));
});
