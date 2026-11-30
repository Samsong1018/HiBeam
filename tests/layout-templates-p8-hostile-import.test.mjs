// Feature: layout-templates, Property 8: A hostile file never throws, never pollutes, and comes out clean
// **Validates: Requirements 7.8, 7.9**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseTemplate, templateSlots, fillTemplate } from '../Web/frontend/scripts/editor/template.js';
import { normalizeDashboard } from '../Web/frontend/scripts/editor/model.js';
import { WIDGET_TYPES } from '../Web/frontend/scripts/editor/widget-types.js';

// the limits normalizeDashboard documents in model.js (not exported there)
const MAX_NAME = 80;
const MAX_WIDGETS = 200;
const MAX_SOURCE_ID = 64;

const KEYS = ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'polluted', 'bindings', 'title', 'type', 'config', 'x', 'columnFormats'];
const HUGE = ['y'.repeat(100), 'y'.repeat(5000), 'y'.repeat(70000)];
// text with the keys as real own keys, which JSON.parse keeps (an object literal would not)
const objText = (entries) => `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',')}}`;

const { text: scalar } = fc.letrec((tie) => ({
  text: fc.oneof({ depthSize: 'small' },
    fc.constantFrom('null', 'true', '0', '-1e999', '1e308', '"a"', '[]', '{}', ...HUGE.map((s) => JSON.stringify(s))),
    fc.jsonValue().map((v) => JSON.stringify(v)),
    fc.array(tie('text'), { maxLength: 3 }).map((l) => `[${l.join(',')}]`),
    fc.array(fc.tuple(fc.constantFrom(...KEYS), tie('text')), { maxLength: 4 }).map(objText)),
}));

const typeArb = fc.oneof(fc.constantFrom(...Object.keys(WIDGET_TYPES)), fc.constantFrom('hax', '__proto__', 'constructor', '', 'LINE'), fc.constant(null));
const widgetText = fc.tuple(typeArb, scalar, scalar, scalar).map(([type, config, extra, bindings]) => objText([
  ['id', JSON.stringify('w')], ['type', JSON.stringify(type)], ['x', extra], ['w', extra], ['config', config],
  ['__proto__', extra], ['constructor', bindings],
]));
const configText = fc.tuple(scalar, scalar, fc.constantFrom(...HUGE.map((s) => JSON.stringify(s)))).map(([a, b, big]) => objText([
  ['bindings', `[${objText([['sourceId', big], ['__proto__', a], ['xField', big], ['yField', b]])}, null, 3, "s"]`],
  ['title', big], ['__proto__', a], ['columnFormats', b], ['polluted', a],
]));
const kinds = fc.constantFrom('kpi', 'line', 'bar', 'pie', 'gauge', 'status', 'table', 'text', 'label');
const realisticWidget = fc.tuple(kinds, configText).map(([t, c]) => objText([['id', '"w"'], ['type', JSON.stringify(t)], ['config', c]]));

const fileArb = fc.tuple(
  fc.array(fc.oneof(widgetText, realisticWidget, scalar), { maxLength: 6 }),
  fc.constantFrom(0, 0, 1, 250),
  scalar,
  fc.constantFrom('"ok"', JSON.stringify('n'.repeat(500)), '5', 'null', '{"__proto__":{"polluted":1}}'),
).map(([ws, many, extra, name]) => {
  const list = [...ws];
  for (let i = 0; i < many; i += 1) list.push('{"type":"label","config":{"text":"t"}}');
  return objText([['name', name], ['widgets', `[${list.join(',')}]`], ['__proto__', extra], ['theme', extra], ['grid', extra], ['branding', extra]]);
});

const hasOwnProtoKey = (v, seen = new Set()) => {
  if (!v || typeof v !== 'object' || seen.has(v)) return false;
  seen.add(v);
  return Object.hasOwn(v, '__proto__') || Object.hasOwn(v, 'constructor') || Object.values(v).some((x) => hasOwnProtoKey(x, seen));
};

test('Property 8: parse, normalize, slots and fill survive hostile files and leave the prototype alone', () => {
  const protoNames = Object.getOwnPropertyNames(Object.prototype).sort();
  fc.assert(fc.property(fileArb, (text) => {
    let def;
    try { def = parseTemplate(text); } catch (err) { assert.ok(err?.name === 'Error' || err?.constructor?.name === 'TemplateError', String(err)); return; }
    const dash = normalizeDashboard(def);
    assert.ok(dash.widgets.length <= MAX_WIDGETS, '7.8 widget cap');
    assert.ok(dash.name.length <= MAX_NAME, '7.8 name cap');
    dash.widgets.forEach((w) => {
      assert.ok(Object.hasOwn(WIDGET_TYPES, w.type), `7.8 unknown type ${w.type} kept`);
      (w.config.bindings || []).forEach((b) => assert.ok(b.sourceId.length <= MAX_SOURCE_ID, '7.8 sourceId cap'));
    });
    const slots = templateSlots(dash, []);
    const filled = fillTemplate(dash, Object.fromEntries(slots.map((s) => [s.key, 'src_1'])), []);
    assert.equal(filled.widgets.length, dash.widgets.length);
    assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), protoNames, '7.9 prototype changed');
    assert.equal({}.polluted, undefined, '7.9');
    assert.ok(!hasOwnProtoKey(dash.widgets), '7.9 a __proto__ key was copied into a widget');
    assert.ok(!hasOwnProtoKey(filled.widgets), '7.9 after fill');
  }), { numRuns: 400 });
});
