// Feature: layout-templates, Property 7: parseTemplate returns a definition or throws a TemplateError, nothing else
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseTemplate, TemplateError, MAX_TEMPLATE_BYTES } from '../Web/frontend/scripts/editor/template.js';

const pad = (n) => `{"widgets":[],"pad":"${'x'.repeat(n)}"}`;
const FIXED = '{"widgets":[],"pad":""}'.length;

const textArb = fc.oneof(
  fc.string(),
  fc.string({ unit: 'binary' }),
  fc.constantFrom('', ' ', '\n\t', '{', '[]', 'null', '42', '"x"', 'true', '{"widgets":5}', '{"widgets":[]}', '{"definition":{"widgets":[]}}', '{"definition":null}', '{"definition":[]}', '{"definition":{"x":1},"widgets":[]}'),
  fc.jsonValue().map((v) => JSON.stringify(v)),
  fc.jsonValue().map((v) => JSON.stringify({ widgets: [v] })),
  fc.jsonValue().map((v) => JSON.stringify({ definition: v })),
);

const ok = (text) => {
  try { return { def: parseTemplate(text) }; } catch (err) { return { err }; }
};

test('Property 7a: any string gives a definition with a widgets list or a readable TemplateError', () => {
  fc.assert(fc.property(textArb, (text) => {
    const r = ok(text);
    if (r.err) {
      assert.ok(r.err instanceof TemplateError, `${r.err?.name}: ${r.err?.message}`); // 7.6
      assert.match(r.err.message, /^[A-Z].*[.]$/, '7.7');
      assert.ok(!/Unexpected|position|JSON\.parse|at \S+:\d+/.test(r.err.message), '7.7 no parser text');
    } else {
      assert.ok(r.def && typeof r.def === 'object' && !Array.isArray(r.def) && Array.isArray(r.def.widgets));
    }
  }), { numRuns: 600 });
});

test('Property 7b: anything that is not a string is rejected with a TemplateError', () => {
  fc.assert(fc.property(fc.anything().filter((v) => typeof v !== 'string'), (v) => {
    assert.throws(() => parseTemplate(v), TemplateError);
  }), { numRuns: 200 });
});

test('Property 7c: the limit is MAX_TEMPLATE_BYTES, exactly', () => {
  assert.equal(MAX_TEMPLATE_BYTES, 1024 * 1024);
  const atLimit = pad(MAX_TEMPLATE_BYTES - FIXED);
  assert.equal(atLimit.length, MAX_TEMPLATE_BYTES);
  assert.deepEqual(parseTemplate(atLimit).widgets, [], 'exactly 1 MiB is accepted');
  assert.throws(() => parseTemplate(pad(MAX_TEMPLATE_BYTES - FIXED + 1)), (e) => e instanceof TemplateError && /over 1 MB/.test(e.message));
  fc.assert(fc.property(fc.integer({ min: 1, max: 1000 }), (extra) => {
    assert.throws(() => parseTemplate(pad(MAX_TEMPLATE_BYTES + extra)), TemplateError);
  }), { numRuns: 20 });
});

// the keys parseTemplate drops on purpose (Requirement 7.9)
const sanitized = (v) => JSON.parse(JSON.stringify(v), (k, x) => (['__proto__', 'constructor', 'toString', 'valueOf'].includes(k) ? undefined : x));

test('Property 7d: a bare definition and a { definition } wrapper both parse to the definition', () => {
  fc.assert(fc.property(fc.jsonValue(), fc.string({ maxLength: 10 }), (extra, name) => {
    const def = { name, widgets: [extra], extra };
    assert.deepEqual(parseTemplate(JSON.stringify(def)), sanitized(def));
    assert.deepEqual(parseTemplate(JSON.stringify({ id: 'd1', definition: def })), sanitized(def));
  }), { numRuns: 200 });
});

test('Property 7e: __proto__, constructor, toString and valueOf keys are dropped at any depth and do not touch the prototype', () => {
  const def = parseTemplate('{"widgets":[{"__proto__":{"polluted":1},"constructor":{"x":1},"config":{"__proto__":{"y":1}}}],"__proto__":{"z":1}}');
  assert.equal(Object.hasOwn(def, '__proto__'), false);
  assert.equal(Object.hasOwn(def.widgets[0], 'constructor'), false);
  assert.equal(Object.hasOwn(def.widgets[0].config, '__proto__'), false);
  assert.equal({}.polluted, undefined);
  assert.equal({}.y, undefined);
});
