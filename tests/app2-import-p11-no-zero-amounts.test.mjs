// Feature: app2-monthly-import, Property 11: A sentence never states an amount that rounds to $0
// **Validates: Requirements 2.13**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport } from '../APP2/import/report.mjs';

const cents = fc.oneof(fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 2000 }).map((n) => n + 0.4), fc.integer({ min: 0, max: 2000 }).map((n) => n + 0.5), fc.integer({ min: 0, max: 2000 }).map((n) => n + 0.49), fc.integer({ min: 0, max: 200000 }).map((n) => n / 100));
const ZERO_CLAIM = /\(\+\$0\)|with \$0 to spare|came in \$0 under|(rose|fell) \$0[ .]|was \$0 (higher|lower)/;

test('overspend, savings, net worth and spending sentences are never about $0', () => {
  fc.assert(fc.property(cents, cents, cents, cents, cents, cents, (b, a, s1, s2, n1, n2) => {
    const sheets = {
      'Budget vs Actual': [{ Category: 'Dining', 'Budget ($)': b, 'Actual ($)': a }, { Category: 'Savings', 'Budget ($)': b, 'Actual ($)': a }],
      'Monthly Spending': [{ Month: 'October', 'Spending ($)': s1 }, { Month: 'November', 'Spending ($)': s2 }],
      'Net Worth': [{ Month: 'October', 'Net Worth ($)': n1 }, { Month: 'November', 'Net Worth ($)': n2 }],
    };
    const { caption } = BuildReport(sheets, { year: 2026 });
    assert.doesNotMatch(caption, ZERO_CLAIM, caption);
  }), { numRuns: 1000 });
});

test('a $0.40 overspend is within budget, and a $0.30 net worth rise is "held"', () => {
  const r = BuildReport({
    'Budget vs Actual': [{ Category: 'Dining', 'Budget ($)': 100, 'Actual ($)': 100.4 }],
    'Net Worth': [{ Month: 'Oct', 'Net Worth ($)': 5000 }, { Month: 'Nov', 'Net Worth ($)': 5000.3 }],
  }, { year: 2026 });
  assert.match(r.caption, /^Every category stayed within budget\. Net worth held at \$5,000\.$/);
});
