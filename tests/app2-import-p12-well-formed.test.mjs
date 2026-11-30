// Feature: app2-monthly-import, Property 12: Every text the pipeline writes is well-formed
// **Validates: Requirements 2.14**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, ApplyReport } from '../APP2/import/report.mjs';
import { astralText } from './app2-import-arbitraries.mjs';

const text = fc.oneof(astralText, fc.string({ unit: 'binary', maxLength: 90 }).filter((s) => s.isWellFormed()));
const WIDGETS = ['w_title', 'w_where', 'w_note', 'w_spent'].map((id) => ({ id, type: 'label', config: {} }));

test('names cut at their limit, the month and the profile name never leave half an emoji in the report or the board', () => {
  fc.assert(fc.property(text, text, text, text, text, (cat, month, debt, name, prev) => {
    const sheets = {
      'Budget vs Actual': [{ Category: cat, 'Budget ($)': 1, 'Actual ($)': 5 }, { Category: cat + 'b', 'Budget ($)': 1, 'Actual ($)': 4 }],
      'Monthly Spending': [{ Month: prev, 'Spending ($)': 1 }, { Month: month, 'Spending ($)': 2 }],
      'Net Worth': [{ Month: prev, 'Net Worth ($)': 1 }, { Month: month, 'Net Worth ($)': 2 }],
      Debts: [{ Debt: debt, 'Balance ($)': 1, 'APR (%)': 3 }],
      Profile: [{ Field: 'Name', Value: name }],
    };
    const report = BuildReport(sheets, { year: 2026 });
    const { definition } = ApplyReport({ widgets: WIDGETS }, report);
    const strings = [report.name, report.month, report.caption, ...definition.widgets.flatMap((w) => Object.values(w.config).filter((v) => typeof v === 'string'))];
    strings.forEach((s) => assert.ok(s.isWellFormed(), JSON.stringify(s)));
  }), { numRuns: 500 });
});
