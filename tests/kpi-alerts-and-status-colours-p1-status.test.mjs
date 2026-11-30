// Feature: kpi-alerts-and-status-colours, Property 1: Status follows the threshold rules
// **Validates: Requirements 1.4, 1.5, 1.6, 1.7, 1.8, 1.10**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { kpiStatus } from '../Web/frontend/scripts/editor/kpi.js';

// A threshold as a user could have saved it: a number, a numeric string, or not set.
const rawThreshold = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }),
  fc.integer({ min: -1000, max: 1000 }).map((n) => String(n)),
  fc.constantFrom('$1,000', '85%', ' 70 ', 0, '0', -0.5, 99.5),
  fc.constantFrom(null, undefined, '', 'lots', NaN),
);
const numeric = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/[,$%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Values that sit exactly on, just below and just above a threshold, plus anything else.
const valueNear = (warn, alert) => {
  const edges = [warn, alert].filter((t) => t !== null).flatMap((t) => [t, t - 1, t + 1, t - 0.5, t + 0.5]);
  return fc.oneof(
    fc.integer({ min: -1200, max: 1200 }),
    edges.length ? fc.constantFrom(...edges) : fc.constant(0),
    fc.constantFrom('85%', '$1,000', ' 5 '),
  );
};

test('Property 1: status follows the threshold rules, equality included', () => {
  const scenario = fc.tuple(fc.constantFrom('good', 'bad', undefined, 'sideways'), rawThreshold, rawThreshold)
    .chain(([higherIs, rawWarn, rawAlert]) => fc.tuple(
      fc.constant({ higherIs, rawWarn, rawAlert }),
      valueNear(numeric(rawWarn), numeric(rawAlert)),
    ));
  fc.assert(fc.property(scenario, ([{ higherIs, rawWarn, rawAlert }, value]) => {
    const warn = numeric(rawWarn);
    const alert = numeric(rawAlert);
    const v = numeric(value);
    const good = higherIs === 'good';
    const past = (limit) => limit !== null && (good ? v <= limit : v >= limit);
    const expected = (warn === null && alert === null) ? null : past(alert) ? 'alert' : past(warn) ? 'warn' : 'ok';
    assert.equal(kpiStatus(value, { higherIs, warnAt: rawWarn, alertAt: rawAlert }), expected,
      `value ${value}, warn ${rawWarn}, alert ${rawAlert}, higherIs ${higherIs}`);
  }), { numRuns: 1000 });
});

test('Property 1: a value equal to a threshold trips it, in both directions', () => {
  fc.assert(fc.property(fc.integer({ min: -500, max: 500 }), fc.constantFrom('good', 'bad'), (t, higherIs) => {
    assert.equal(kpiStatus(t, { higherIs, alertAt: t }), 'alert');
    assert.equal(kpiStatus(t, { higherIs, warnAt: t }), 'warn');
    const safe = higherIs === 'good' ? t + 1 : t - 1;
    assert.equal(kpiStatus(safe, { higherIs, alertAt: t, warnAt: t }), 'ok');
  }));
});

test('Property 1: alert below warn still gives alert once past the alert line', () => {
  assert.equal(kpiStatus(60, { warnAt: 80, alertAt: 50 }), 'alert');
  assert.equal(kpiStatus(40, { warnAt: 80, alertAt: 50 }), 'ok');
  assert.equal(kpiStatus(60, { higherIs: 'good', warnAt: 20, alertAt: 50 }), 'ok');
  assert.equal(kpiStatus(40, { higherIs: 'good', warnAt: 20, alertAt: 50 }), 'alert');
});

test('Property 1: a value that is not a number, or no threshold, gives null', () => {
  fc.assert(fc.property(
    fc.constantFrom(null, undefined, '', '   ', 'n/a', NaN, Infinity, -Infinity, {}, [], true),
    fc.constantFrom('good', 'bad'),
    (value, higherIs) => kpiStatus(value, { higherIs, warnAt: 1, alertAt: 2 }) === null,
  ));
  fc.assert(fc.property(fc.double({ noNaN: true }), rawThreshold, (value, junk) => {
    const noneSet = { warnAt: numeric(junk) === null ? junk : null, alertAt: null };
    return kpiStatus(value, noneSet) === null && kpiStatus(value, undefined) === null;
  }));
});
