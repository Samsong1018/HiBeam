// Feature: kpi-alerts-and-status-colours, Property 3: Config cleaning is total, idempotent and strict
// **Validates: Requirements 1.1, 1.2, 1.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { normalizeKpiConfig } from '../Web/frontend/scripts/editor/kpi.js';

test('Property 3: any config cleans without throwing, to finite-or-null thresholds and strict flags', () => {
  fc.assert(fc.property(fc.anything(), fc.anything(), fc.anything(), fc.anything(), fc.anything(),
    (warnAt, alertAt, higherIs, showDelta, sparkline) => {
      const c = normalizeKpiConfig({ warnAt, alertAt, higherIs, showDelta, sparkline });
      assert.ok([c.warnAt, c.alertAt].every((v) => v === null || Number.isFinite(v)));
      assert.equal(c.higherIs, higherIs === 'good' ? 'good' : 'bad');
      assert.equal(c.showDelta, showDelta === true);
      assert.equal(c.sparkline, sparkline === true);
      assert.deepEqual(normalizeKpiConfig(c), c, 'cleaning twice equals cleaning once');
    }));
});

test('Property 3: a config that is not an object cleans to the defaults', () => {
  fc.assert(fc.property(fc.anything(), (config) => {
    const c = normalizeKpiConfig(config);
    assert.deepEqual(normalizeKpiConfig(c), c);
    assert.ok(c.higherIs === 'good' || c.higherIs === 'bad');
  }));
  assert.deepEqual(normalizeKpiConfig(undefined), { warnAt: null, alertAt: null, higherIs: 'bad', showDelta: false, sparkline: false });
  assert.deepEqual(normalizeKpiConfig(null), normalizeKpiConfig(undefined));
});

test('Property 3: numbers and numeric strings are kept, junk is dropped', () => {
  fc.assert(fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
    assert.equal(normalizeKpiConfig({ warnAt: n }).warnAt, n);
    assert.equal(normalizeKpiConfig({ alertAt: String(n) }).alertAt, n === 0 ? 0 : n, 'String(-0) is "0"');
  }));
  fc.assert(fc.property(fc.integer({ min: 0, max: 1e6 }), (n) => {
    assert.equal(normalizeKpiConfig({ warnAt: `$${n.toLocaleString('en-US')}` }).warnAt, n);
  }));
  for (const junk of [null, undefined, '', '   ', 'lots', NaN, Infinity, -Infinity, true, false, {}, [], [5]]) {
    assert.equal(normalizeKpiConfig({ warnAt: junk, alertAt: junk }).warnAt, null, String(junk));
    assert.equal(normalizeKpiConfig({ warnAt: junk, alertAt: junk }).alertAt, null, String(junk));
  }
});
