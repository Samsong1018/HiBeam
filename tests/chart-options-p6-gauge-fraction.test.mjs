// Feature: chart-options, Property 6: The gauge fraction is the clamped ratio
// **Validates: Requirements 6.1, 6.2, 6.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { gaugeFraction, normalizeGaugeConfig } from '../Web/frontend/scripts/editor/gauge.js';

const BIG = 1e15; // requirement 6.1: values and ends are within ±1e15
const num = fc.oneof(
  fc.integer({ min: -200, max: 200 }),
  fc.double({ noNaN: true, noDefaultInfinity: true, min: -BIG, max: BIG }),
  fc.double({ noNaN: true, noDefaultInfinity: true, min: -1, max: 1 }),
);
// a range, and values at the ends, just outside them and inside
const scenario = fc.record({ lo: num, hi: num, pick: fc.constantFrom('lo', 'hi', 'below', 'above', 'mid', 'free'), free: num, t: fc.double({ min: 0, max: 1, noNaN: true }) }, { noNullPrototype: true })
  .map(({ lo, hi, pick, free, t }) => {
    const value = { lo, hi, below: lo - 1, above: hi + 1, mid: lo + (hi - lo) * t, free }[pick];
    return { lo, hi, value };
  });
const junk = fc.constantFrom(null, undefined, '', ' ', 'abc', NaN, Infinity, -Infinity, {}, [], true);

test('Property 6: the fraction is the ratio, clamped to 0..1', () => {
  fc.assert(fc.property(scenario, ({ lo, hi, value }) => {
    const f = gaugeFraction(value, lo, hi);
    if (!(hi > lo)) { assert.equal(f, null); return; }
    assert.ok(f !== null && f >= 0 && f <= 1, `got ${f}`);
    if (value <= lo) assert.equal(f, 0);
    if (value >= hi) assert.equal(f, 1);
    if (value > lo && value < hi) assert.ok(Math.abs(f - (value - lo) / (hi - lo)) < 1e-9);
    // numeric strings read the same as numbers
    assert.equal(gaugeFraction(String(value), String(lo), String(hi)), gaugeFraction(value, lo, hi));
  }), { numRuns: 1500 });
});

test('Property 6: the fraction never decreases when the value grows', () => {
  fc.assert(fc.property(scenario, num, ({ lo, hi }, other) => {
    fc.pre(hi > lo);
    const [a, b] = other < lo ? [other, lo] : [lo, other];
    assert.ok(gaugeFraction(a, lo, hi) <= gaugeFraction(b, lo, hi));
  }));
});

test('Property 6: a value or an end that is not a number gives null', () => {
  fc.assert(fc.property(junk, num, num, (bad, lo, hi) => {
    fc.pre(hi > lo);
    assert.equal(gaugeFraction(bad, lo, hi), null);
    assert.equal(gaugeFraction(lo, bad, hi), null);
    assert.equal(gaugeFraction(lo, lo, bad), null);
  }));
});

test('Property 6: a normalized range always has max above min, and normalizing twice changes nothing', () => {
  const field = fc.oneof(num, num.map(String), junk);
  fc.assert(fc.property(fc.record({ min: field, max: field, prefix: fc.oneof(fc.string(), junk), suffix: fc.oneof(fc.string(), junk),
    decimals: fc.oneof(fc.integer({ min: -2, max: 5 }), junk), warnAt: field, alertAt: field, higherIs: fc.constantFrom('bad', 'good', 'x', undefined) },
  { requiredKeys: [], noNullPrototype: true }), (config) => {
    const once = normalizeGaugeConfig(config);
    assert.ok(once.max > once.min);
    assert.ok(once.prefix.length <= 8 && once.suffix.length <= 8);
    assert.ok(Number.isInteger(once.decimals) && once.decimals >= 0 && once.decimals <= 3);
    assert.deepEqual(normalizeGaugeConfig(once), once);
  }));
});

test('Property 6: a missing or broken config falls back to 0..100', () => {
  fc.assert(fc.property(fc.oneof(junk, fc.constant({}), fc.constant({ min: 5, max: 5 }), fc.constant({ min: 9, max: 2 })), (config) => {
    const g = normalizeGaugeConfig(config);
    assert.equal(g.min, 0);
    assert.equal(g.max, 100);
  }));
});
