// Unit + property tests for layout templates (Web/frontend/scripts/editor/template.js):
// export a board as a template, import one onto another account.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

import { slugify, placeholderName, templateSlots, fillTemplate, suggestMapping, toTemplate, parseTemplate, TemplateError } from '../Web/frontend/scripts/editor/template.js';
import { normalizeDashboard } from '../Web/frontend/scripts/editor/model.js';

const APP1 = JSON.parse(readFileSync(new URL('../APP1/dashboard.template.json', import.meta.url), 'utf8'));
const APP2 = JSON.parse(readFileSync(new URL('../APP2/dashboard.template.json', import.meta.url), 'utf8'));

const sourceIdsOf = (def) => def.widgets.flatMap((w) => (w.config?.bindings || []).map((b) => b.sourceId));

test('slugify and placeholderName', () => {
  assert.equal(slugify('Nginx access log'), 'nginx-access-log');
  assert.equal(slugify('  ¡Budget 2026!  '), 'budget-2026');
  assert.equal(slugify(''), 'source');
  assert.equal(placeholderName('{{metrics}}'), 'metrics');
  assert.equal(placeholderName('{{ spending }}'), 'spending');
  assert.equal(placeholderName('src_abc123'), null);
  assert.equal(placeholderName('{{bad slot}}'), null);
});

test('templateSlots lists each APP1 placeholder once, in first-use order, with the fields it feeds', () => {
  const slots = templateSlots(APP1);
  assert.deepEqual(slots.map((s) => s.label), ['metrics', 'history', 'services', 'logs']);
  assert.ok(slots.every((s) => s.placeholder));
  const metrics = slots.find((s) => s.label === 'metrics');
  assert.ok(metrics.fields.includes('cpuPct'));
  assert.ok(metrics.fields.includes('sampledAt'), 'the quiet check column counts as a field the slot needs');
  assert.equal(metrics.widgets, 4);
});

test('templateSlots skips sources this account already has', () => {
  const def = { widgets: [{ id: 'a', type: 'kpi', config: { bindings: [{ sourceId: 'mine', yField: 'v' }] } },
    { id: 'b', type: 'kpi', config: { bindings: [{ sourceId: 'theirs', yField: 'v' }] } }] };
  const slots = templateSlots(def, ['mine']);
  assert.deepEqual(slots.map((s) => s.key), ['theirs']);
  assert.equal(slots[0].placeholder, false);
});

test('fillTemplate maps slots, empties unmapped ones, keeps known ids, and does not mutate', () => {
  const before = JSON.stringify(APP2);
  const filled = fillTemplate(APP2, { '{{budget}}': 'src_budget' }, []);
  assert.equal(JSON.stringify(APP2), before);
  const ids = new Set(sourceIdsOf(filled));
  assert.ok(ids.has('src_budget'));
  assert.ok(ids.has(''), 'unmapped placeholders become unbound');
  assert.ok(![...ids].some((id) => id.startsWith('{{')), 'no placeholder survives');
  const kept = fillTemplate({ widgets: [{ id: 'a', type: 'kpi', config: { bindings: [{ sourceId: 'mine' }] } }] }, {}, ['mine']);
  assert.equal(sourceIdsOf(kept)[0], 'mine');
});

test('suggestMapping matches by name and never reuses a source', () => {
  const slots = templateSlots(APP1);
  const mapping = suggestMapping(slots, [{ id: 's1', name: 'Metrics' }, { id: 's2', name: 'History' }, { id: 's3', name: 'Something else' }]);
  assert.deepEqual(mapping, { '{{metrics}}': 's1', '{{history}}': 's2' });
  const dupes = suggestMapping([{ key: 'a', label: 'x' }, { key: 'b', label: 'x' }], [{ id: 's', name: 'X' }]);
  assert.deepEqual(dupes, { a: 's' });
});

test('toTemplate swaps ids for name slugs and dedupes clashing names', () => {
  const def = { name: 'B', widgets: [
    { id: 'a', type: 'kpi', config: { bindings: [{ sourceId: 'id1', yField: 'v' }] } },
    { id: 'b', type: 'line', config: { bindings: [{ sourceId: 'id2', xField: 't', yField: 'v' }, { sourceId: 'id1', xField: 't', yField: 'w' }] } },
    { id: 'c', type: 'kpi', config: { bindings: [{ sourceId: 'id3', yField: 'v' }] } },
    { id: 'd', type: 'text', config: { body: 'hi' } },
  ] };
  const names = { id1: 'Metrics', id2: 'Metrics', id3: null };
  const { definition, sources } = toTemplate(def, (id) => names[id]);
  assert.deepEqual(sourceIdsOf(definition), ['{{metrics}}', '{{metrics-2}}', '{{metrics}}', '{{source-3}}']);
  assert.deepEqual(sources, { metrics: 'Metrics', 'metrics-2': 'Metrics', 'source-3': null });
  assert.equal(definition.widgets[3].config.body, 'hi');
});

test('property: export then import with the inverse mapping gives back the original bindings', () => {
  const idArb = fc.stringMatching(/^[A-Za-z0-9_-]{1,20}$/);
  fc.assert(fc.property(
    fc.array(fc.array(idArb, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 8 }),
    fc.dictionary(idArb, fc.string({ maxLength: 20 })),
    (bindingIds, names) => {
      const def = { name: 'x', widgets: bindingIds.map((ids, i) => ({ id: `w${i}`, type: 'line', config: { bindings: ids.map((sourceId) => ({ sourceId, xField: 't', yField: 'v' })) } })) };
      const { definition } = toTemplate(def, (id) => (Object.hasOwn(names, id) ? names[id] : null));
      // rebuild the inverse: placeholder -> original id, in first-use order
      const inverse = {};
      sourceIdsOf(def).forEach((id, i) => { inverse[sourceIdsOf(definition)[i]] = id; });
      const back = fillTemplate(definition, inverse);
      return JSON.stringify(sourceIdsOf(back)) === JSON.stringify(sourceIdsOf(def));
    },
  ));
});

test('round trip through normalizeDashboard keeps the APP templates intact', () => {
  [APP1, APP2].forEach((tpl) => {
    const dash = normalizeDashboard(tpl);
    assert.equal(dash.widgets.length, tpl.widgets.length, 'every widget type is known');
    const exported = toTemplate(dash, () => null).definition;
    assert.deepEqual(templateSlots(exported).map((s) => s.label), templateSlots(tpl).map((s) => s.label));
  });
});

test('parseTemplate: bare definitions, API envelopes, and friendly errors', () => {
  assert.equal(parseTemplate(JSON.stringify(APP1)).name, 'Homelab Ops');
  assert.equal(parseTemplate(JSON.stringify({ id: 'd', definition: APP2 })).name, APP2.name);
  const bad = ['', '   ', '{nope', '[]', '{"name":"x"}', 'null', '42'];
  bad.forEach((text) => assert.throws(() => parseTemplate(text), TemplateError, JSON.stringify(text)));
  assert.throws(() => parseTemplate(`{"widgets":[],"pad":"${'x'.repeat(1024 * 1024)}"}`), /over 1 MB/);
});

// ---- layout-templates spec: counterexamples found by the property tests, and Requirements 8 and 9 ----
import { readdirSync, statSync } from 'node:fs';
import { WIDGET_TYPES } from '../Web/frontend/scripts/editor/widget-types.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const oneKpi = (id) => ({ id: `w-${id}`, type: 'kpi', config: { bindings: [{ sourceId: id, xField: '', yField: 'v', agg: 'sum' }] } });
const placeholdersOf = (def) => def.widgets.map((w) => w.config.bindings[0].sourceId);

test('slugify never ends in a hyphen after the 40-character cut (layout-templates P2)', () => {
  assert.equal(slugify(`${'a'.repeat(39)}-b`), 'a'.repeat(39));
  assert.equal(slugify('x'.repeat(40)), 'x'.repeat(40));
});

test('toTemplate: a 40-character name plus a suffix stays a valid placeholder (layout-templates P2)', () => {
  const def = { widgets: [oneKpi('src_A1'), oneKpi('src_B2')] };
  const { definition } = toTemplate(def, () => 'x'.repeat(40));
  const [first, second] = placeholdersOf(definition);
  assert.equal(first, `{{${'x'.repeat(40)}}}`);
  assert.equal(second, `{{${'x'.repeat(38)}-2}}`);
  assert.equal(placeholderName(second), `${'x'.repeat(38)}-2`);
});

test('toTemplate: a suffix never lands on another source\'s own name (layout-templates P2)', () => {
  const names = { src_A1: 'Metrics', src_B2: 'Metrics', src_C3: 'Metrics 2', src_D4: null, src_E5: 'source 2' };
  const def = { widgets: Object.keys(names).map(oneKpi) };
  const { definition } = toTemplate(def, (id) => names[id]);
  const got = placeholdersOf(definition);
  assert.equal(new Set(got).size, 5, got.join(' '));
  assert.deepEqual(got.slice(0, 2), ['{{metrics}}', '{{metrics-2}}']);
});

test('toTemplate: an existing placeholder keeps its name and a named source does not take it (layout-templates P2)', () => {
  const def = { widgets: [oneKpi('{{metrics}}'), oneKpi('src_A1')] };
  const got = placeholdersOf(toTemplate(def, () => 'Metrics').definition);
  assert.equal(got[0], '{{metrics}}');
  assert.notEqual(got[1], '{{metrics}}');
});

test('fillTemplate leaves null, number and string bindings as they were (layout-templates P5)', () => {
  const def = { widgets: [{ id: 'a', type: 'kpi', config: { bindings: [null, 0, 'x', { sourceId: '{{a}}' }] } }] };
  const out = fillTemplate(def, { '{{a}}': 'src_1' });
  assert.deepEqual(out.widgets[0].config.bindings, [null, 0, 'x', { sourceId: 'src_1' }]);
});

test('suggestMapping matches a slot called __proto__ and skips junk entries (layout-templates P6)', () => {
  const mapping = suggestMapping([{ key: '__proto__', label: '__proto__' }, null], [null, { id: 's1', name: 'Proto' }]);
  assert.equal(Object.hasOwn(mapping, '__proto__'), true);
  assert.equal(Object.getOwnPropertyDescriptor(mapping, '__proto__').value, 's1');
});

test('parseTemplate drops keys that reach the prototype and widget types that name inherited properties (layout-templates P8)', () => {
  const def = parseTemplate('{"widgets":[{"type":"constructor","x":{"toString":{}},"__proto__":{"polluted":1}},{"type":"kpi","x":{"toString":{}}}]}');
  const dash = normalizeDashboard(def);
  assert.deepEqual(dash.widgets.map((w) => w.type), ['kpi']);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(def.widgets[0], '__proto__'), false);
});

test('both APP templates import: every widget survives and every slot is a placeholder (Requirement 8)', () => {
  [APP1, APP2].forEach((tpl) => {
    const parsed = parseTemplate(JSON.stringify(tpl));
    const dash = normalizeDashboard(parsed);
    assert.equal(dash.widgets.length, tpl.widgets.length);
    dash.widgets.forEach((w) => assert.ok(Object.hasOwn(WIDGET_TYPES, w.type)));
    const slots = templateSlots(dash, []);
    assert.ok(slots.length > 0 && slots.every((s) => s.placeholder));
    assert.deepEqual(templateSlots(toTemplate(dash, () => null).definition, []).map((s) => s.label), slots.map((s) => s.label));
    // importing with nothing mapped is allowed and leaves every binding empty
    const empty = fillTemplate(dash, {}, []);
    assert.ok(sourceIdsOf(empty).every((id) => id === ''));
  });
});

test('no script under Web/ names either app (Requirement 8.5; two HTML pages mention them in help text)', () => {
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(p).isDirectory() ? walk(p) : /\.m?js$/.test(f) ? [p] : [];
  });
  const root = new URL('../Web', import.meta.url).pathname;
  walk(root).filter((p) => !p.includes('/node_modules/')).forEach((p) => {
    assert.ok(!/APP1|APP2|Homelab Ops|Monthly Money Report/.test(readFileSync(p, 'utf8')), p);
  });
});

test('the import and export pages follow Requirement 9 (read from the source text)', () => {
  const imp = read('Web/frontend/scripts/home/import.js');
  assert.ok(imp.indexOf('file.size > MAX_TEMPLATE_BYTES') > -1 && imp.indexOf('file.size > MAX_TEMPLATE_BYTES') < imp.indexOf('file.text()'), '9.1');
  assert.match(imp, /aren't widgets HiBeam knows/, '9.2');
  assert.match(imp, /status === 401\) \{ window\.location\.assign\('\/login'\)/, '9.3');
  assert.match(imp, /Leave empty for now/, '9.4');
  assert.match(imp, /\.trim\(\)\.slice\(0, 80\) \|\| pending\.dash\.name/, '9.5 name');
  assert.match(imp, /normalizeDashboard\(\{ \.\.\.fillTemplate\(/, '9.5 normalize before POST');
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(imp), '9.6');
  assert.match(imp, /Object\.hasOwn\(mapping, slot\.key\)/, 'suggested mapping read by own key');
  const exp = read('Web/frontend/scripts/view/export.js');
  const layout = exp.slice(exp.indexOf('function DownloadLayout'), exp.indexOf('let _closeMenu'));
  assert.match(layout, /\.template\.json/, '9.7');
  assert.ok(!/fetch\(|XMLHttpRequest|api\./.test(layout), '9.8');
  assert.match(read('Web/frontend/scripts/view/main.js'), /toTemplate\(dash, \(sourceId\) => registry\.byId\(sourceId\)\?\.name \|\| null\)\.definition/, '9.7');
});

// String() or Number() throws on each of these. {"valueOf":{}} alone does not (toString still works), so it is added to the no-throw checks only.
const HOSTILE = [{ toString: {} }, { toString: false }, { toString: {}, valueOf: {} }];

test('slugify, placeholderName and templateSlots do not throw on values that cannot be read', () => {
  assert.doesNotThrow(() => { slugify({ valueOf: {} }); placeholderName({ valueOf: {} }); });
  HOSTILE.forEach((bad) => {
    assert.equal(slugify(bad), 'source');
    assert.equal(placeholderName(bad), null);
    const def = { widgets: [{ id: 'a', type: 'kpi', config: { quietAfter: bad, quietField: bad, bindings: [{ sourceId: bad, yField: bad, xField: bad }] } }] };
    assert.doesNotThrow(() => templateSlots(def));
  });
});
