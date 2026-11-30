// Feature: layout-templates, Property 2: Placeholder names are unique, valid and deterministic
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { toTemplate, slugify, placeholderName } from '../Web/frontend/scripts/editor/template.js';

const nameArb = fc.oneof(
  fc.string(),
  fc.constantFrom('Metrics', 'Metrics 2', 'metrics-2', 'source', 'source 2', 'source-3', '', '   ', '日本語', 'a'),
  fc.integer({ min: 38, max: 44 }).map((n) => 'x'.repeat(n)),
  fc.integer({ min: 36, max: 41 }).map((n) => `${'a'.repeat(n)}-b`),
  fc.constant(null),
);

test('Property 2a: slugify output is a trimmed slug of at most 40 characters', () => {
  fc.assert(fc.property(fc.oneof(nameArb, fc.string({ minLength: 35, maxLength: 60 })), (name) => {
    const s = slugify(name);
    assert.match(s, /^[a-z0-9]+(-[a-z0-9]+)*$/, JSON.stringify(s));
    assert.ok(s.length <= 40);
    if (!/[a-z0-9]/i.test(String(name ?? ''))) assert.equal(s, 'source');
  }), { numRuns: 500 });
});

test('Property 2b: every distinct source gets its own valid placeholder, the same way each time', () => {
  fc.assert(fc.property(fc.array(nameArb, { minLength: 1, maxLength: 8 }), (names) => {
    const ids = names.map((_, i) => `src_Id${i}`);
    const def = { name: 'b', widgets: ids.map((id, i) => ({ id: `w${i}`, type: 'kpi', config: { bindings: [{ sourceId: id, xField: '', yField: 'v', agg: 'sum' }] } })) };
    const nameOf = (id) => names[ids.indexOf(id)];
    const out = toTemplate(def, nameOf);
    const placeholders = out.definition.widgets.map((w) => w.config.bindings[0].sourceId);
    placeholders.forEach((p) => {
      assert.ok(placeholderName(p) !== null, `${p} is not recognised as a placeholder (2.6)`);
      assert.ok(placeholderName(p).length <= 40);
    });
    assert.equal(new Set(placeholders).size, ids.length, `placeholders collide: ${JSON.stringify(placeholders)} (2.4, 2.5)`);
    assert.deepEqual(toTemplate(def, nameOf), out, 'deterministic (2.7)');
    assert.deepEqual(Object.keys(out.sources).sort(), placeholders.map(placeholderName).sort());
  }), { numRuns: 500 });
});

test('Property 2c: sources with no name are numbered in order of first use', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 8 }), (k) => {
    const ids = Array.from({ length: k }, (_, i) => `src_Id${i}`);
    const def = { name: 'b', widgets: ids.map((id, i) => ({ id: `w${i}`, type: 'kpi', config: { bindings: [{ sourceId: id, yField: 'v' }] } })) };
    const out = toTemplate(def, () => null);
    assert.deepEqual(out.definition.widgets.map((w) => w.config.bindings[0].sourceId), ids.map((_, i) => `{{source-${i + 1}}}`));
    assert.deepEqual(out.sources, Object.fromEntries(ids.map((_, i) => [`source-${i + 1}`, null])));
  }));
});
