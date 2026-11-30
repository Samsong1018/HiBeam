// Feature: layout-templates, Property 1: Export removes every source id and changes nothing else
// **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { toTemplate, placeholderName } from '../Web/frontend/scripts/editor/template.js';

// Real ids are generated, mixed case with an underscore. A slug is lowercase with hyphens, so it can never contain one.
const idArb = fc.stringMatching(/^src_[A-Z][A-Za-z0-9]{3,20}$/);
const nameArb = fc.oneof(
  fc.string(),
  fc.constantFrom('', 'Metrics', 'metrics 2', 'x'.repeat(40), 'x'.repeat(41), 'ünï', '日本語'),
  fc.constant(null),
);
const bindingArb = (ids) => fc.record({
  sourceId: fc.oneof(fc.constantFrom(...ids), fc.constant(''), fc.constant('{{kept}}')),
  xField: fc.string({ maxLength: 8 }),
  yField: fc.string({ maxLength: 8 }),
  agg: fc.constantFrom('sum', 'count', 'avg'),
});

const caseArb = fc.uniqueArray(idArb, { minLength: 1, maxLength: 6 }).chain((ids) => fc.record({
  ids: fc.constant(ids),
  names: fc.array(nameArb, { minLength: ids.length, maxLength: ids.length }),
  widgets: fc.array(fc.record({
    type: fc.constantFrom('line', 'kpi', 'table', 'text'),
    x: fc.nat(48), y: fc.nat(100), w: fc.integer({ min: 1, max: 48 }), h: fc.integer({ min: 1, max: 20 }),
    title: fc.string({ maxLength: 12 }),
    bindings: fc.array(bindingArb(ids), { maxLength: 3 }),
  }), { maxLength: 8 }),
}));

const stripIds = (def) => JSON.parse(JSON.stringify(def, (k, v) => (k === 'sourceId' ? undefined : v)));

test('Property 1: export keeps the layout and leaves no source id behind', () => {
  fc.assert(fc.property(caseArb, ({ ids, names, widgets }) => {
    const def = {
      name: 'Board', grid: { columns: 48, showGrid: true },
      widgets: widgets.map((w, i) => ({ id: `w${i}`, type: w.type, x: w.x, y: w.y, w: w.w, h: w.h, config: { title: w.title, bindings: w.bindings } })),
    };
    const before = JSON.stringify(def);
    const nameOf = (id) => names[ids.indexOf(id)] ?? null;
    const { definition } = toTemplate(def, nameOf);
    assert.equal(JSON.stringify(def), before, 'input not mutated (1.6)');
    const text = JSON.stringify(definition);
    ids.forEach((id) => assert.ok(!text.includes(id), `id ${id} leaked (1.2)`));
    definition.widgets.forEach((w, i) => w.config.bindings.forEach((b, j) => {
      const orig = def.widgets[i].config.bindings[j].sourceId;
      if (orig === '') assert.equal(b.sourceId, '', '1.5');
      else if (placeholderName(orig)) assert.equal(b.sourceId, orig, '1.7');
      else assert.ok(placeholderName(b.sourceId) !== null && b.sourceId.startsWith('{{'), `1.1: ${b.sourceId}`);
    }));
    assert.deepEqual(stripIds(definition), stripIds(def), 'only sourceId values change (1.3, 1.4)');
  }), { numRuns: 300 });
});
