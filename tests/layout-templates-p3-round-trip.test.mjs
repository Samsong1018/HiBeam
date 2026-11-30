// Feature: layout-templates, Property 3: Export then import gives the board back
// **Validates: Requirements 3.1, 3.2, 3.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { toTemplate, fillTemplate, templateSlots } from '../Web/frontend/scripts/editor/template.js';
import { normalizeDashboard } from '../Web/frontend/scripts/editor/model.js';

const idArb = fc.stringMatching(/^src_[A-Za-z0-9]{4,20}$/);
const nameArb = fc.oneof(fc.string({ maxLength: 12 }), fc.constantFrom('Metrics', 'Metrics 2', 'Metrics', '', 'x'.repeat(40), 'x'.repeat(45)), fc.constant(null));

const boardArb = fc.uniqueArray(idArb, { minLength: 1, maxLength: 6 }).chain((ids) => fc.record({
  ids: fc.constant(ids),
  names: fc.array(nameArb, { minLength: ids.length, maxLength: ids.length }),
  widgets: fc.array(fc.record({
    type: fc.constantFrom('line', 'bar', 'kpi', 'table', 'text', 'label'),
    bindings: fc.array(fc.record({
      sourceId: fc.oneof(fc.constantFrom(...ids), fc.constantFrom(...ids), fc.constant('')),
      xField: fc.constantFrom('t', 'name', ''), yField: fc.constantFrom('v', 'w', ''), agg: fc.constantFrom('sum', 'count', 'last'),
    }), { maxLength: 4 }),
  }), { maxLength: 8 }),
}));

test('Property 3: exporting and mapping every placeholder back restores the board exactly', () => {
  fc.assert(fc.property(boardArb, ({ ids, names, widgets }) => {
    const raw = { name: 'Round trip', widgets: widgets.map((w, i) => ({ id: `w${i}`, type: w.type, x: 0, y: i * 4, w: 12, h: 4, config: { bindings: w.bindings } })) };
    const def = normalizeDashboard(raw); // boards are exported from normalized boards
    const nameOf = (id) => names[ids.indexOf(id)];
    const { definition } = toTemplate(def, nameOf);
    const inverse = {};
    const originals = def.widgets.flatMap((w) => w.config.bindings.map((b) => b.sourceId));
    const exported = definition.widgets.flatMap((w) => w.config.bindings.map((b) => b.sourceId));
    originals.forEach((id, i) => {
      if (id === '') return;
      assert.ok(!(exported[i] in inverse) || inverse[exported[i]] === id, `placeholder ${exported[i]} stands for two sources (3.1)`);
      inverse[exported[i]] = id;
    });
    assert.deepEqual(fillTemplate(definition, inverse), def);
    // 3.2: with the account's own ids nothing needs mapping
    assert.deepEqual(templateSlots(def, ids), []);
    assert.deepEqual(fillTemplate(def, {}, ids), def);
  }), { numRuns: 300 });
});
