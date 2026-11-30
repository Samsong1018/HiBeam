// Feature: app2-monthly-import, Property 13: Only the cells the report is built from can reach it
// **Validates: Requirements 2.15**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, ApplyReport } from '../APP2/import/report.mjs';

const secret = fc.stringMatching(/^ZZ[a-z0-9]{6}$/);

test('account names, other profile fields, extra columns and unknown sheets never appear in the report or the board update', () => {
  fc.assert(fc.property(secret, secret, secret, secret, secret, (s1, s2, s3, s4, s5) => {
    const sheets = {
      'Budget vs Actual': [{ Category: 'Dining', 'Budget ($)': 10, 'Actual ($)': 20, Notes: s1 }],
      'Monthly Spending': [{ Month: 'October', 'Spending ($)': 1, Notes: s1 }, { Month: 'November', 'Spending ($)': 2 }],
      'Net Worth': [{ Month: 'October', 'Net Worth ($)': 1 }, { Month: 'November', 'Net Worth ($)': 2 }],
      Accounts: [{ Account: s2, 'Balance ($)': 123 }],
      Debts: [{ Debt: 'Card', 'Balance ($)': 5, 'APR (%)': 9, 'Account No': s3 }],
      Profile: [{ Field: 'Name', Value: 'Jo' }, { Field: 'Email', Value: s4 }, { Field: 'Address', Value: s5 }],
      Secrets: [{ key: s5 }],
    };
    const report = BuildReport(sheets, { year: 2026 });
    assert.deepEqual(Object.keys(report).sort(), ['budgetTotal', 'caption', 'month', 'monthNumber', 'name', 'spentTotal', 'year']);
    const widgets = ['w_title', 'w_where', 'w_note', 'w_spent'].map((id) => ({ id, type: 'label', config: {} }));
    const out = JSON.stringify([report, ApplyReport({ widgets }, report)]);
    [s1, s2, s3, s4, s5].forEach((s) => assert.ok(!out.includes(s), `${s} leaked`));
  }));
});
