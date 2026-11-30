// Example tests for the Chart.js adapter (Web/frontend/scripts/editor/charts.js) through a stub.
// charts.js reads document and window when it loads and builds charts with the global Chart,
// so the stub records the config it is given. Nothing is drawn.
// Covers requirements 2.1, 2.2, 10.3 and 10.4 of .kiro/specs/chart-options.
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

const widget = (type, config = {}) => ({ type, config: { color: 'c1', legend: true, bindings: [{ xField: 'x', yField: 'y' }, { xField: 'x', yField: 'z' }], ...config } });
const data = (extra = {}) => ({ labels: ['a', 'b', 'c'], series: [{ label: 'one', values: [1, 2, 3] }, { label: 'two', values: [3, 2, 1] }], ...extra });

test('the value axis starts at zero unless zeroBased is false (2.1)', () => {
  assert.equal(createChart({}, widget('line'), data()).config.options.scales.y.beginAtZero, true);
  assert.equal(createChart({}, widget('line', { zeroBased: true }), data()).config.options.scales.y.beginAtZero, true);
  assert.equal(createChart({}, widget('line', { zeroBased: false }), data()).config.options.scales.y.beginAtZero, false);
  assert.equal(createChart({}, widget('bar', { zeroBased: false }), data()).config.options.scales.y.beginAtZero, false);
});

test('a horizontal bar chart puts the zero baseline and the units on the x axis (2.1)', () => {
  const chart = createChart({}, widget('bar', { horizontal: true, prefix: '$' }), data());
  assert.equal(chart.config.options.scales.x.beginAtZero, true);
  assert.equal(chart.config.options.scales.x.ticks.callback(1500), '$1,500');
});

test('without units the default ticks and tooltips stay (2.2)', () => {
  const o = createChart({}, widget('line'), data()).config.options;
  assert.equal(o.scales.y.ticks.callback, undefined);
  assert.equal(o.plugins.tooltip.callbacks, undefined);
});

test('units format ticks and tooltips, the sign before the prefix (2.2)', () => {
  const o = createChart({}, widget('line', { prefix: '$', suffix: 'k', compact: false }), data()).config.options;
  assert.equal(o.scales.y.ticks.callback(-5), '-$5k');
  assert.equal(o.plugins.tooltip.callbacks.label({ parsed: { y: 12 }, dataset: { label: 'one' } }), 'one: $12k');
  const compact = createChart({}, widget('line', { compact: true }), data()).config.options;
  assert.equal(compact.scales.y.ticks.callback(60000), '60k');
});

test('a combo line draws above the bars, unfilled, in its own stack (10.3)', () => {
  const w = widget('bar', { bindings: [{ xField: 'x', yField: 'y' }, { xField: 'x', yField: 'z', as: 'line' }] });
  const sets = createChart({}, w, data()).config.data.datasets;
  assert.equal(sets[0].type, undefined);
  assert.equal(sets[1].type, 'line');
  assert.ok(sets[1].order < sets[0].order);
  assert.equal(sets[1].fill, false);
  assert.ok(sets[1].stack);
  assert.deepEqual(sets[1].data, [3, 2, 1]);
});

test('a horizontal bar chart ignores as: line (10.1)', () => {
  const w = widget('bar', { horizontal: true, bindings: [{ xField: 'x', yField: 'y' }, { xField: 'x', yField: 'z', as: 'line' }] });
  assert.ok(createChart({}, w, data()).config.data.datasets.every((s) => s.type === undefined));
});

test('on a bucketed axis a null stays a gap in lines and combo lines, otherwise gaps are spanned (10.4)', () => {
  const combo = widget('bar', { bindings: [{ xField: 'x', yField: 'y' }, { xField: 'x', yField: 'z', as: 'line' }] });
  assert.equal(createChart({}, combo, data({ bucketed: true })).config.data.datasets[1].spanGaps, false);
  assert.equal(createChart({}, combo, data()).config.data.datasets[1].spanGaps, true);
  assert.equal(createChart({}, widget('line'), data({ bucketed: true })).config.data.datasets[0].spanGaps, false);
  assert.equal(createChart({}, widget('line'), data()).config.data.datasets[0].spanGaps, true);
});

test('line reference lines widen the axis and add the plugin; other types ignore them', () => {
  const t = [{ value: 90, label: 'hot', tone: 'danger' }];
  const line = createChart({}, widget('line', { thresholds: t }), data()).config;
  assert.equal(line.plugins.length, 1);
  assert.ok(line.options.scales.y.suggestedMax > 90);
  const bar = createChart({}, widget('bar', { thresholds: t }), data()).config;
  assert.equal(bar.plugins.length, 0);
  assert.equal(bar.options.scales.y.suggestedMax, undefined);
});

test('the pie folded slice gets its own muted colour and the others keep the palette', () => {
  const w = widget('pie', { bindings: [{ xField: 'x', yField: 'y' }] });
  const set = createChart({}, w, { labels: ['a', 'b', 'Other'], series: [{ label: 's', values: [3, 2, 1] }], otherIndex: 2 }).config.data.datasets[0];
  assert.notEqual(set.backgroundColor[2], set.backgroundColor[0]);
  assert.equal(set.backgroundColor.length, 3);
});
