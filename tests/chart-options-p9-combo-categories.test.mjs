// Feature: chart-options, Property 9: Combo lines share the bars' categories
// **Validates: Requirements 10.1, 10.2, 10.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { seriesKind, comboDatasetOptions, comboAllowed, normalizeSeriesKind, BAR_ORDER } from '../Web/frontend/scripts/editor/combo.js';
import { sortBars } from '../Web/frontend/scripts/editor/data.js';

const TYPES = ['bar', 'line', 'pie', 'kpi', 'table', 'gauge', 'status'];
const AS = ['line', 'bar', 'area', '', null, undefined, 5];

const widget = fc.record({
  type: fc.constantFrom(...TYPES),
  config: fc.record({
    horizontal: fc.constantFrom(true, false, undefined),
    bindings: fc.array(fc.record({ as: fc.constantFrom(...AS) }, { noNullPrototype: true }), { maxLength: 5 }),
    sort: fc.constantFrom('none', 'asc', 'desc'),
    topN: fc.constantFrom(0, 1, 2, 3, 9),
  }, { noNullPrototype: true }),
}, { noNullPrototype: true });

// the rule in 10.1, written out
const shouldBeLine = (w, i, count) => w.type === 'bar' && !w.config.horizontal && count >= 2 && w.config.bindings[i]?.as === 'line';

test('Property 9: a series is a line only on a vertical bar chart with 2+ series and as: line', () => {
  fc.assert(fc.property(widget, fc.integer({ min: 0, max: 6 }), (w, count) => {
    for (let i = 0; i < count; i += 1) {
      assert.equal(seriesKind(w, i, count), shouldBeLine(w, i, count) ? 'line' : 'bar', `series ${i} of ${count}`);
    }
    // a chart that can't be a combo has no line at all
    if (!comboAllowed(w)) {
      for (let i = 0; i < count; i += 1) if (w.config.bindings.length < 2) assert.equal(seriesKind(w, i, 1), 'bar');
    }
  }), { numRuns: 1000 });
});

test('Property 9: a line sits above the bars, is unfilled, and has a stack of its own', () => {
  fc.assert(fc.property(widget, fc.integer({ min: 0, max: 6 }), (w, count) => {
    const stacks = new Set();
    for (let i = 0; i < count; i += 1) {
      const opts = comboDatasetOptions(w, i, count);
      if (seriesKind(w, i, count) === 'bar') { assert.deepEqual(opts, {}); continue; }
      assert.equal(opts.type, 'line');
      assert.ok(opts.order < BAR_ORDER, 'a line must draw above the bars');
      assert.equal(opts.fill, false);
      assert.ok(!stacks.has(opts.stack), 'two lines share a stack');
      stacks.add(opts.stack);
    }
  }));
});

test('Property 9: only a bar binding keeps as: line when normalized', () => {
  fc.assert(fc.property(fc.constantFrom(...TYPES), fc.constantFrom(...AS), (type, as) => {
    assert.equal(normalizeSeriesKind(type, as), type === 'bar' && as === 'line' ? 'line' : undefined);
  }));
});

// 10.2: sort and top N reorder every series the same way, so a line stays on its bars' categories.
const cell = fc.oneof(fc.integer({ min: -3, max: 6 }), fc.constant(null));
const comboData = fc.integer({ min: 1, max: 9 }).chain((len) => fc.record({
  labels: fc.constant(Array.from({ length: len }, (_, i) => `C${i}`)),
  series: fc.array(fc.record({ label: fc.string({ maxLength: 4 }), values: fc.array(cell, { minLength: len, maxLength: len }) }, { noNullPrototype: true }), { minLength: 2, maxLength: 4 }),
}, { noNullPrototype: true }));

test('Property 9: after sort and top N every series, bar or line, has one value per kept category', () => {
  fc.assert(fc.property(comboData, fc.constantFrom('none', 'asc', 'desc'), fc.constantFrom(0, 1, 2, 3, 9), (data, sort, topN) => {
    const w = { type: 'bar', config: { horizontal: false, bindings: data.series.map((_, i) => ({ as: i % 2 ? 'line' : 'bar' })) } };
    const out = sortBars(data, { sort, topN });
    assert.equal(out.series.length, data.series.length);
    out.series.forEach((s, i) => {
      assert.equal(s.values.length, out.labels.length);
      // the same series draws the same way after the reorder
      assert.equal(seriesKind(w, i, out.series.length), i % 2 ? 'line' : 'bar');
      out.labels.forEach((label, j) => {
        assert.equal(s.values[j], data.series[i].values[data.labels.indexOf(label)]);
      });
    });
  }));
});
