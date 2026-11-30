// Feature: kpi-sparklines-and-reference-lines, Property 3: Sparkline totality
// Validates: Requirements 1.1, 2.4, 2.6, 3.1, 3.2
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { sparklinePoints } from '../Web/frontend/scripts/editor/kpi.js';
import { toNumber } from '../Web/frontend/scripts/editor/data.js';
import { rawValues, rawValue, finiteNumber, oddSize, padOption, maxPointsOption, notAList } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

const validBox = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

test('Property 3: never throws, never prints NaN or Infinity, null exactly when 1.1 says so', () => {
  fc.assert(fc.property(rawValues, oddSize, oddSize, padOption, maxPointsOption, (values, width, height, pad, maxPoints) => {
    const out = sparklinePoints(values, width, height, { pad, maxPoints });
    const numeric = values.map(toNumber).filter((n) => n !== null);
    const expectNull = !validBox(width) || !validBox(height) || numeric.length < 2;
    if (expectNull) return assert.equal(out, null);
    assert.equal(typeof out, 'string');
    assert.doesNotMatch(out, /NaN|Infinity/);
    out.split(/[ ,]/).forEach((t) => assert.ok(Number.isFinite(Number(t)) && t !== '', `bad token "${t}"`));
  }), { numRuns: 500 });
});

test('Property 3: a range that overflows when subtracted still draws', () => {
  const extreme = fc.constantFrom(Number.MAX_VALUE, -Number.MAX_VALUE, 1e308, -1e308, 5e-324, -5e-324, 0, -0, 1, -1, 1e300);
  fc.assert(fc.property(fc.array(extreme, { minLength: 2, maxLength: 8 }), (values) => {
    const out = sparklinePoints(values, 100, 24);
    assert.doesNotMatch(out, /NaN|Infinity/);
    const ys = out.split(' ').map((p) => Number(p.split(',')[1]));
    for (let i = 0; i < values.length; i += 1) {
      for (let j = 0; j < values.length; j += 1) if (values[i] < values[j]) assert.ok(ys[i] >= ys[j]);
    }
  }), { numRuns: 300 });
});

test('Property 3: a flat series sits at half the height', () => {
  fc.assert(fc.property(finiteNumber, fc.integer({ min: 2, max: 150 }), fc.oneof(fc.constantFrom(1, 2, 24, 25), fc.integer({ min: 1, max: 500 })), padOption, (v, n, height, pad) => {
    const out = sparklinePoints(Array(n).fill(v), 100, height, { pad });
    out.split(' ').forEach((p) => assert.ok(Math.abs(Number(p.split(',')[1]) - height / 2) <= 0.005 + 1e-9));
  }));
});

test('Property 3: what is not an array draws nothing', () => {
  fc.assert(fc.property(notAList, rawValue, (v) => {
    assert.equal(sparklinePoints(v, 100, 24), null);
  }));
});
