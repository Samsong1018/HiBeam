// Feature: kpi-sparklines-and-reference-lines, Property 2: Sparkline order
// Validates: Requirements 1.2, 2.2, 2.5
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { sparklinePoints, SPARK_MAX_POINTS } from '../Web/frontend/scripts/editor/kpi.js';
import { toNumber } from '../Web/frontend/scripts/editor/data.js';
import { rawValues } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

const ys = (s) => s.split(' ').map((p) => Number(p.split(',')[1]));
const moderate = fc.oneof(fc.integer({ min: -1e6, max: 1e6 }), fc.constantFrom(0, -0, 1, -1));

test('Property 2: without thinning every numeric value is drawn, a higher value never lower on screen', () => {
  fc.assert(fc.property(fc.array(fc.oneof(moderate, moderate.map(String), fc.constantFrom('x', null, NaN, '')), { maxLength: SPARK_MAX_POINTS }), (values) => {
    const nums = values.map(toNumber).filter((n) => n !== null);
    const out = sparklinePoints(values, 100, 24);
    if (nums.length < 2) return out === null;
    const y = ys(out);
    assert.equal(y.length, nums.length, 'dropped exactly the non-numeric values');
    for (let i = 0; i < nums.length; i += 1) {
      for (let j = 0; j < nums.length; j += 1) {
        if (nums[i] < nums[j]) assert.ok(y[i] >= y[j], 'higher value is higher on screen');
        if (nums[i] === nums[j]) assert.equal(y[i], y[j]);
      }
    }
  }), { numRuns: 300 });
});

test('Property 2: numeric strings draw the same line as the numbers they hold', () => {
  fc.assert(fc.property(fc.array(moderate, { maxLength: 40 }), (nums) => {
    assert.equal(sparklinePoints(nums.map(String), 100, 24), sparklinePoints(nums, 100, 24));
  }));
});

test('Property 2: junk between numbers changes nothing', () => {
  fc.assert(fc.property(rawValues, (values) => {
    const numeric = values.map(toNumber).filter((n) => n !== null);
    assert.equal(sparklinePoints(values, 100, 24), sparklinePoints(numeric, 100, 24));
  }), { numRuns: 300 });
});

test('Property 2: a thinned rising series still rises, a falling one still falls', () => {
  const len = fc.oneof(fc.constantFrom(SPARK_MAX_POINTS + 1, SPARK_MAX_POINTS + 2, 2 * SPARK_MAX_POINTS, 999), fc.integer({ min: 2, max: 400 }));
  fc.assert(fc.property(len, fc.integer({ min: 1, max: 1000 }), fc.integer({ min: -1000, max: 1000 }), (n, step, start) => {
    const rising = Array.from({ length: n }, (_, i) => start + i * step);
    const up = ys(sparklinePoints(rising, 100, 24));
    up.forEach((y, i) => { if (i > 0) assert.ok(y <= up[i - 1], 'rising value goes up the screen'); });
    const down = ys(sparklinePoints([...rising].reverse(), 100, 24));
    down.forEach((y, i) => { if (i > 0) assert.ok(y >= down[i - 1], 'falling value goes down the screen'); });
  }));
});
