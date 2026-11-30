// Feature: kpi-alerts-and-status-colours, Property 2: Severity never drops when the value gets worse
// **Validates: Requirements 1.9**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { kpiStatus } from '../Web/frontend/scripts/editor/kpi.js';

const RANK = { ok: 0, warn: 1, alert: 2 };
const threshold = fc.oneof(fc.integer({ min: -50, max: 50 }), fc.constant(null), fc.constantFrom(0, 10, -10));
const value = fc.oneof(fc.integer({ min: -60, max: 60 }), fc.double({ min: -60, max: 60, noNaN: true }));

test('Property 2: a worse value never has a lower severity, thresholds in any order', () => {
  fc.assert(fc.property(
    fc.constantFrom('good', 'bad'), threshold, threshold, value, value,
    (higherIs, warnAt, alertAt, a, b) => {
      const cfg = { higherIs, warnAt, alertAt };
      const [better, worse] = higherIs === 'bad' ? [Math.min(a, b), Math.max(a, b)] : [Math.max(a, b), Math.min(a, b)];
      const sBetter = kpiStatus(better, cfg);
      const sWorse = kpiStatus(worse, cfg);
      if (warnAt === null && alertAt === null) {
        assert.equal(sBetter, null);
        assert.equal(sWorse, null);
      } else {
        assert.ok(RANK[sWorse] >= RANK[sBetter], `${better} -> ${sBetter}, ${worse} -> ${sWorse}, ${JSON.stringify(cfg)}`);
      }
    },
  ), { numRuns: 500 });
});
