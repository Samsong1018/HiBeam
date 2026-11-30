// Feature: layout-templates, Property 6: Name matching never reuses a source and picks the first match
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { suggestMapping, slugify } from '../Web/frontend/scripts/editor/template.js';

const wordArb = fc.constantFrom('metrics', 'history', 'logs', 'proto', 'constructor', 'a b', 'x'.repeat(40), 'x'.repeat(45), '', 'ü');
const casing = fc.constantFrom((s) => s, (s) => s.toUpperCase(), (s) => ` ${s}! `);
const slotKeyArb = fc.constantFrom('{{metrics}}', '{{history}}', '{{logs}}', '__proto__', 'constructor', 'toString', '{{proto}}', '{{xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx}}');
const slotsArb = fc.uniqueArray(slotKeyArb, { maxLength: 6 }).map((keys) => keys.map((key) => ({ key, label: key.replace(/^\{\{|\}\}$/g, '') })));
const sourcesArb = fc.array(fc.tuple(wordArb, casing), { maxLength: 8 }).map((l) => l.map(([w, f], i) => ({ id: `s${i}`, name: f(w) })));

test('Property 6a: a match has the same slug, no source is used twice, the first unused source wins', () => {
  fc.assert(fc.property(slotsArb, sourcesArb, (slots, sources) => {
    const mapping = suggestMapping(slots, sources);
    const keys = new Set(slots.map((s) => s.key));
    Object.keys(mapping).forEach((k) => { assert.ok(keys.has(k), '6.5'); assert.equal(typeof mapping[k], 'string'); });
    const values = Object.values(mapping);
    assert.equal(new Set(values).size, values.length, '6.2');
    const used = new Set();
    slots.forEach((slot) => {
      const same = sources.filter((s) => slugify(s.name) === slugify(slot.label));
      const firstFree = same.find((s) => !used.has(s.id));
      if (firstFree) {
        assert.ok(Object.hasOwn(mapping, slot.key), `slot ${slot.key} has a free source called ${firstFree.name} (6.1)`);
        assert.equal(mapping[slot.key], firstFree.id, '6.4');
        used.add(firstFree.id);
      } else {
        assert.ok(!Object.hasOwn(mapping, slot.key), '6.3');
      }
    });
  }), { numRuns: 400 });
});

test('Property 6b: empty inputs give {} and malformed entries do not throw', () => {
  assert.deepEqual(suggestMapping([], [{ id: 'a', name: 'x' }]), {});
  assert.deepEqual(suggestMapping([{ key: 'k', label: 'x' }], []), {});
  const junk = fc.oneof(fc.constant(null), fc.integer(), fc.string({ maxLength: 4 }), fc.constant({}), fc.jsonValue());
  fc.assert(fc.property(fc.array(junk, { maxLength: 4 }), fc.array(junk, { maxLength: 4 }), (slots, sources) => {
    const out = suggestMapping(slots, sources);
    assert.equal(typeof out, 'object');
  }), { numRuns: 300 });
});
