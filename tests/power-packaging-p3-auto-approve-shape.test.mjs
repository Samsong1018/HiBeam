// Feature: power-packaging, Property 3: Auto-approve lists are well formed
// **Validates: Requirements 4.1, 4.2, 4.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, READ_ONLY, checkAutoApproveShape, autoApproveOf, readMcpJson } from './power-packaging-helpers.mjs';

const registered = registeredTools();
// near-miss names: one letter dropped from a real name, or a suffix added
const nearMiss = fc.tuple(fc.constantFrom(...registered), fc.nat(40)).map(([n, i]) => (i % 2 ? n.slice(0, i % n.length) + n.slice((i % n.length) + 1) : `${n}s`)).filter((n) => !registered.includes(n));
const entry = fc.oneof({ weight: 4, arbitrary: fc.constantFrom(...registered) }, { weight: 1, arbitrary: nearMiss });
const list = fc.oneof(fc.constant([]), fc.array(entry, { maxLength: 30 }));

test('unknown and duplicate names are reported exactly when present', () => {
  fc.assert(fc.property(list, (l) => {
    const r = checkAutoApproveShape(l, registered);
    assert.equal(r.unknown.length > 0, l.some((n) => !registered.includes(n)));
    assert.equal(r.duplicates.length > 0, new Set(l).size < l.length);
    assert.deepEqual(r.unknown.filter((n) => registered.includes(n)), []);
  }), { numRuns: 300 });
});

test('the real list has 11 distinct registered names and equals the read-only set', () => {
  const l = autoApproveOf(JSON.parse(readMcpJson()));
  assert.equal(l.length, 11);
  assert.deepEqual(checkAutoApproveShape(l, registered), { unknown: [], duplicates: [] });
  assert.deepEqual([...l].sort(), [...READ_ONLY].sort());
});
