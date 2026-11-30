// Feature: kpi-alerts-and-status-colours, Property 5: Delta tone mirrors higherIs
// **Validates: Requirements 2.5, 2.6, 2.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { deltaTone } from '../Web/frontend/scripts/editor/kpi.js';

const finiteDelta = fc.oneof(
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer({ min: -100, max: 100 }),
  fc.constantFrom(Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE, 1, -1),
);
const notFinite = fc.constantFrom(null, undefined, NaN, Infinity, -Infinity, 0, -0);

test('Property 5: no move, or no number, is flat', () => {
  fc.assert(fc.property(notFinite, fc.constantFrom('good', 'bad', undefined), (delta, higherIs) => {
    assert.equal(deltaTone(delta, { higherIs }), 'flat', String(delta));
  }));
});

test('Property 5: a finite move is good when it goes the better way, and higherIs swaps it', () => {
  fc.assert(fc.property(finiteDelta.filter((d) => d !== 0), (delta) => {
    const whenGood = deltaTone(delta, { higherIs: 'good' });
    const whenBad = deltaTone(delta, { higherIs: 'bad' });
    assert.equal(whenGood, delta > 0 ? 'good' : 'bad');
    assert.equal(whenBad, delta > 0 ? 'bad' : 'good');
    assert.notEqual(whenGood, whenBad);
    assert.equal(deltaTone(delta, {}), whenBad, 'higher is bad by default');
    assert.equal(deltaTone(delta, undefined), whenBad);
    assert.equal(deltaTone(delta, { higherIs: 'sideways' }), whenBad);
  }));
});
