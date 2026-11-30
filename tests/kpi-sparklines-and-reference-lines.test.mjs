// Example tests for requirements 5.5 and 5.6 of .kiro/specs/kpi-sparklines-and-reference-lines.
// charts.js builds charts with the global Chart, so a stub records the config. Nothing is drawn.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

class FakeChart {
  constructor(canvas, config) { this.canvas = canvas; this.config = config; }
  destroy() {}
}
let createChart;
before(async () => {
  globalThis.document = { documentElement: {} };
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#112233' });
  globalThis.Chart = FakeChart;
  ({ createChart } = await import('../Web/frontend/scripts/editor/charts.js'));
});

const widget = (type, config = {}) => ({ type, config: { color: 'c1', legend: true, bindings: [{ xField: 'x', yField: 'y' }], ...config } });
const data = () => ({ labels: ['a', 'b', 'c'], series: [{ label: 'one', values: [1, 2, 3] }] });
const LINES = [{ value: 90, label: 'limit', tone: 'danger' }];

test('a line chart with no reference lines keeps its axis and has no plugin (5.5)', () => {
  for (const thresholds of [undefined, [], [{ value: 'lots' }], 'junk']) {
    const { options, plugins } = createChart({}, widget('line', { thresholds }), data()).config;
    assert.equal('suggestedMin' in options.scales.y, false);
    assert.equal('suggestedMax' in options.scales.y, false);
    assert.deepEqual(plugins, []);
  }
});

test('a line chart with a reference line gets suggested bounds only, and the plugin (5.1, 5.5)', () => {
  const { options, plugins } = createChart({}, widget('line', { thresholds: LINES }), data()).config;
  assert.ok(options.scales.y.suggestedMax > 90);
  assert.equal(options.scales.y.max, undefined, 'no hard max');
  assert.equal(options.scales.y.min, undefined, 'no hard min');
  assert.deepEqual(plugins.map((p) => p.id), ['hibeamThresholds']);
});

test('other chart types ignore reference lines (5.6)', () => {
  for (const type of ['bar', 'pie']) {
    const { options, plugins } = createChart({}, widget(type, { thresholds: LINES }), data()).config;
    assert.ok(!plugins || plugins.length === 0, type);
    assert.equal(options.scales?.y?.suggestedMax, undefined, type);
  }
});
