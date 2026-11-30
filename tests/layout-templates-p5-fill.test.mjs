// Feature: layout-templates, Property 5: Filling a template changes only source ids, and unmapped means empty
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { fillTemplate } from '../Web/frontend/scripts/editor/template.js';

const keyArb = fc.constantFrom('{{a}}', '{{b}}', 'src_1', 'mine', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '');
const valueArb = fc.oneof(fc.string({ maxLength: 8 }), fc.constantFrom('', 'src_9'), fc.integer(), fc.constant(null), fc.constant(undefined), fc.constant({}), fc.constant(['x']));
const mappingArb = fc.array(fc.tuple(keyArb, valueArb), { maxLength: 6 }).map((e) => Object.fromEntries(e)); // fromEntries keeps a '__proto__' key as an own key

const stripIds = (def) => JSON.parse(JSON.stringify(def, (k, v) => (k === 'sourceId' ? undefined : v)));

test('Property 5a: each binding gets its mapped string, or empty, and known ids stay', () => {
  fc.assert(fc.property(
    fc.array(fc.array(keyArb, { maxLength: 4 }), { maxLength: 5 }), mappingArb, fc.array(keyArb, { maxLength: 3 }),
    (ids, mapping, known) => {
      const def = { name: 'n', widgets: ids.map((list, i) => ({ id: `w${i}`, type: 'line', x: i, config: { title: 't', bindings: list.map((sourceId) => ({ sourceId, yField: 'v' })) } })) };
      const before = JSON.stringify(def);
      const out = fillTemplate(def, mapping, known);
      assert.equal(JSON.stringify(def), before, '5.6');
      out.widgets.forEach((w, i) => w.config.bindings.forEach((b, j) => {
        const id = ids[i][j];
        let want;
        if (id === '' || known.includes(id)) want = id; // 5.3
        else if (Object.hasOwn(mapping, id) && typeof mapping[id] === 'string') want = mapping[id]; // 5.1, 5.4, 5.5
        else want = ''; // 5.2
        assert.equal(b.sourceId, want, `id ${JSON.stringify(id)}`);
      }));
      assert.deepEqual(stripIds(out), stripIds(def), '5.8');
    },
  ), { numRuns: 400 });
});

test('Property 5b: malformed widgets and bindings are left as they were and never throw', () => {
  const junk = fc.oneof(fc.constant(null), fc.integer(), fc.string({ maxLength: 5 }), fc.constant([]), fc.constant({}), fc.jsonValue());
  fc.assert(fc.property(fc.array(junk, { maxLength: 4 }), junk, junk, (bindings, config, widget) => {
    const def = { name: 'n', widgets: [widget, { id: 'a', config: { bindings } }, { id: 'b', config }, { id: 'c', config: { bindings: [{ sourceId: '{{a}}' }, ...bindings] } }] };
    const before = JSON.stringify(def);
    const out = fillTemplate(def, { '{{a}}': 'src_1' });
    assert.equal(JSON.stringify(def), before);
    assert.equal(out.widgets.length, def.widgets.length);
    assert.deepEqual(out.widgets[0], def.widgets[0], 'a non-widget is left alone (5.7)');
    assert.deepEqual(out.widgets[1].config.bindings.filter((b) => !b || typeof b !== 'object'), bindings.filter((b) => !b || typeof b !== 'object'), 'non-object bindings kept (5.7)');
    assert.equal(out.widgets[3].config.bindings[0].sourceId, 'src_1');
  }), { numRuns: 300 });
});

test('Property 5c: a definition with no widgets list fills to an empty list', () => {
  fc.assert(fc.property(fc.jsonValue(), (v) => {
    const out = fillTemplate({ name: 'x', widgets: v }, {});
    assert.ok(Array.isArray(out.widgets));
  }), { numRuns: 100 });
});
