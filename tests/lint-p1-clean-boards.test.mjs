// Feature: board lint, Property 1: generator boards are clean, and lint never throws
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { generateDashboard } from '../Web/frontend/scripts/editor/generator.js';
import { lintDashboard } from '../Web/frontend/scripts/editor/lint.js';
import * as arb from './generator-arbitraries.mjs';

test('Property 1: a board built by the generator has no error findings', () => {
  // two sources sharing an id would share one row set in rowsBySourceId, which is not a board lint can judge
  const distinctIds = arb.inputs.filter((inputs) => new Set(inputs.map((i) => i.source.id)).size === inputs.length);
  fc.assert(fc.property(distinctIds, arb.columns, (inputs, columns) => {
    const current = { name: 'B', grid: { columns, showGrid: true }, widgets: [] };
    const { dashboard } = generateDashboard(current, inputs, { mode: 'replace', makeId: arb.counter() });
    const rowsBySourceId = Object.fromEntries(inputs.map(({ source, rows }) => [source.id, rows]));
    const errors = lintDashboard(dashboard, rowsBySourceId).filter((f) => f.severity === 'error');
    assert.deepEqual(errors, []);
  }), { numRuns: 300 });
});

test('Property 2: lint never throws on arbitrary JSON input and returns well-formed findings', () => {
  fc.assert(fc.property(fc.jsonValue(), fc.jsonValue(), (definition, rowsBySourceId) => {
    const found = lintDashboard(definition, rowsBySourceId);
    assert.ok(Array.isArray(found));
    for (const f of found) {
      assert.ok(f.severity === 'error' || f.severity === 'warn');
      assert.equal(typeof f.rule, 'string');
      assert.equal(typeof f.message, 'string');
    }
  }), { numRuns: 500 });
});

test('Property 2b: lint never throws on dashboard-shaped junk', () => {
  const junk = fc.oneof(fc.jsonValue(), fc.constantFrom('s', 'kpi', 'line', 'pie', 'id', 'status', 'x', ''), fc.integer(), fc.constant(null));
  const config = fc.record({ bindings: fc.array(fc.record({ sourceId: junk, xField: junk, yField: junk, agg: junk }), { maxLength: 3 }), quietAfter: junk, quietField: junk, topN: junk, reverseData: junk, bucket: junk, title: junk }, { requiredKeys: [] });
  const widget = fc.record({ id: junk, type: fc.constantFrom('kpi', 'line', 'bar', 'pie', 'gauge', 'status', 'table', 'text', 'label', 'nope', '__proto__'), x: junk, y: junk, w: junk, h: junk, config: fc.oneof(config, junk) }, { requiredKeys: [] });
  fc.assert(fc.property(fc.array(fc.oneof(widget, junk), { maxLength: 8 }), arb.rows, arb.rows, (widgets, a, b) => {
    lintDashboard({ widgets }, { s: a, id: b, status: a, x: b, __proto__: a });
  }), { numRuns: 500 });
});
