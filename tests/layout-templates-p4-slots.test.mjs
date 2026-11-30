// Feature: layout-templates, Property 4: Slots are distinct, in first-use order, and never throw
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { templateSlots, placeholderName } from '../Web/frontend/scripts/editor/template.js';

const keyArb = fc.oneof(
  fc.constantFrom('{{a}}', '{{b}}', '{{ c }}', 'src_1', 'src_2', '__proto__', 'constructor', '', 'x'.repeat(65)),
  fc.string({ maxLength: 6 }).map((s) => `{{${s}}}`),
  fc.constant(undefined), fc.constant(null), fc.integer(),
);

const widgetArb = fc.record({
  type: fc.constantFrom('line', 'kpi', 'table', 'status', 'text'),
  config: fc.record({
    bindings: fc.array(fc.record({
      sourceId: keyArb, xField: fc.constantFrom('t', 'name', ''), yField: fc.constantFrom('v', 'w', ''), agg: fc.constantFrom('sum', 'count'),
    }), { maxLength: 4 }),
    columns: fc.array(fc.constantFrom('colA', 'colB', ''), { maxLength: 3 }),
    timeField: fc.constantFrom('', 'ts'),
    quietAfter: fc.constantFrom(0, 5, -1, 'x'),
    quietField: fc.constantFrom('', 'seen'),
  }),
});

test('Property 4a: slots are distinct, ordered by first use, skip known and empty ids, and count widgets', () => {
  fc.assert(fc.property(fc.array(widgetArb, { maxLength: 8 }), fc.array(keyArb, { maxLength: 3 }), (ws, knownRaw) => {
    const widgets = ws.map((w, i) => ({ id: `w${i}`, ...w }));
    const known = knownRaw.filter((k) => typeof k === 'string');
    const slots = templateSlots({ widgets }, known);
    const expected = [];
    widgets.forEach((w) => w.config.bindings.forEach((b) => {
      if (typeof b.sourceId === 'string' && b.sourceId && !known.includes(b.sourceId) && !expected.includes(b.sourceId)) expected.push(b.sourceId);
    }));
    assert.deepEqual(slots.map((s) => s.key), expected, '4.1, 4.3, 4.4');
    slots.forEach((s) => {
      const users = widgets.filter((w) => w.config.bindings.some((b) => b.sourceId === s.key));
      assert.equal(s.widgets, users.length);
      assert.equal(s.placeholder, placeholderName(s.key) !== null);
      assert.equal(s.label, placeholderName(s.key) || s.key);
      assert.equal(new Set(s.fields).size, s.fields.length);
    });
  }), { numRuns: 300 });
});

test('Property 4b: fields include columns, timeField of status and quietField, and leave yField out for count', () => {
  const def = { widgets: [
    { id: 'a', type: 'table', config: { columns: ['c1'], bindings: [{ sourceId: '{{s}}', xField: 'x', yField: 'y', agg: 'count' }] } },
    { id: 'b', type: 'status', config: { timeField: 'ts', quietAfter: 5, quietField: 'seen', bindings: [{ sourceId: '{{s}}', xField: '', yField: 'up', agg: 'sum' }] } },
    { id: 'c', type: 'kpi', config: { quietAfter: 0, quietField: 'ignored', bindings: [{ sourceId: '{{s}}', yField: 'k', agg: 'sum' }] } },
  ] };
  const [slot] = templateSlots(def);
  assert.deepEqual([...slot.fields].sort(), ['c1', 'k', 'seen', 'ts', 'up', 'x']);
});

test('Property 4c: never throws on arbitrary JSON', () => {
  fc.assert(fc.property(fc.jsonValue(), fc.jsonValue(), (v, known) => {
    assert.ok(Array.isArray(templateSlots(v)));
    assert.ok(Array.isArray(templateSlots({ widgets: [v, { config: v }, { config: { bindings: [v, null, 3, 'x'] } }] })));
    assert.ok(Array.isArray(templateSlots({ widgets: [v] }, Array.isArray(known) ? known : [])));
  }), { numRuns: 300 });
});
