// Feature: chart-options, Property 7: The gauge tone matches the thresholds
// **Validates: Requirements 6.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { gaugeTone, normalizeGaugeConfig } from '../Web/frontend/scripts/editor/gauge.js';

// Small integers so the value lands on, just under and just over a threshold often.
const level = fc.oneof(
  { weight: 5, arbitrary: fc.integer({ min: -3, max: 8 }) },
  { weight: 2, arbitrary: fc.integer({ min: -3, max: 8 }).map(String) },
  { weight: 2, arbitrary: fc.constantFrom(null, undefined, '', 'abc') },
);
const value = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: -5, max: 10 }) },
  { weight: 1, arbitrary: fc.double({ noNaN: true, min: -5, max: 10 }) },
  { weight: 1, arbitrary: fc.constantFrom(null, undefined, '', 'abc', NaN, Infinity) },
);
const higherIs = fc.constantFrom('bad', 'good', undefined, 'sideways');

// A threshold the way a person sets it: a number, a numeric string, or nothing.
const limitOf = (x) => {
  if (typeof x === 'number') return x;
  if (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x))) return Number(x);
  return null;
};

function expectedTone(v, warnAt, alertAt, mode) {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : null;
  const warn = limitOf(warnAt);
  const alert = limitOf(alertAt);
  if (n === null || (warn === null && alert === null)) return null;
  const good = mode === 'good';
  const past = (limit) => limit !== null && (good ? n <= limit : n >= limit);
  if (past(alert)) return 'danger';
  if (past(warn)) return 'warn';
  return 'ok';
}

test('Property 7: the tone follows warnAt, alertAt and higherIs on the real value', () => {
  fc.assert(fc.property(value, level, level, higherIs, (v, warnAt, alertAt, mode) => {
    const config = { warnAt, alertAt, higherIs: mode };
    const expected = expectedTone(v, warnAt, alertAt, mode);
    assert.equal(gaugeTone(v, config), expected);
    // the renderer passes the normalized config: same answer
    assert.equal(gaugeTone(v, normalizeGaugeConfig(config)), expected);
  }), { numRuns: 2000 });
});

test('Property 7: the range does not matter, a value outside it keeps its real tone', () => {
  fc.assert(fc.property(value, fc.integer({ min: 0, max: 6 }), fc.integer({ min: 0, max: 6 }), fc.integer({ min: 1, max: 20 }), (v, warnAt, alertAt, width) => {
    const base = { warnAt, alertAt, higherIs: 'bad' };
    const narrow = { ...base, min: 0, max: width };
    const wide = { ...base, min: -1000, max: 1000 };
    assert.equal(gaugeTone(v, narrow), gaugeTone(v, wide));
    assert.equal(gaugeTone(v, narrow), expectedTone(v, warnAt, alertAt, 'bad'));
  }));
});
