// Feature: app2-monthly-import, Property 20: Overspends are ordered by amount, and equal amounts keep their row order
// **Validates: Requirements 2.2, 2.12**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, OverBudget } from '../APP2/import/report.mjs';

const names = fc.uniqueArray(fc.stringMatching(/^[A-Z][a-z]{3,9}$/), { minLength: 2, maxLength: 8 })
  .filter((list) => !list.some((a) => /sav|inv|ret|ira|401/i.test(a)));

test('the list is sorted by overspend, largest first, ties by row order, and the caption names the first two', () => {
  fc.assert(fc.property(names, fc.array(fc.integer({ min: -1, max: 3 }), { minLength: 8, maxLength: 8 }), (list, overs) => {
    const rows = list.map((Category, i) => ({ Category, 'Budget ($)': 100, 'Actual ($)': 100 + overs[i] * 10 }));
    const want = rows.map((r, i) => ({ name: r.Category, over: overs[i] * 10 })).filter((c) => c.over > 0)
      .sort((a, b) => b.over - a.over || list.indexOf(a.name) - list.indexOf(b.name));
    assert.deepEqual(OverBudget(rows).map((c) => c.category), want.map((c) => c.name));
    const { caption } = BuildReport({ 'Budget vs Actual': rows }, { year: 2026 });
    if (want.length >= 2) assert.ok(caption.startsWith(`${want[0].name} (+$${want[0].over}) and ${want[1].name} (+$${want[1].over}) went furthest over budget.`));
    else if (want.length === 1) assert.ok(caption.startsWith(`${want[0].name} (+$${want[0].over}) went furthest over budget.`));
  }), { numRuns: 300 });
});
