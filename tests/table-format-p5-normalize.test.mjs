// Feature: table-number-formats, Property 5: Normalization is total, idempotent and bounded
// **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { normalizeColumnFormats } from '../Web/frontend/scripts/editor/table-format.js';

const KINDS = ['number', 'currency', 'percent', 'fixed'];

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    Object.values(v).forEach(deepFreeze);
  }
  return v;
}

const column = fc.oneof(
  fc.constantFrom('__proto__', 'constructor', 'toString', 'hasOwnProperty', 'a', 'b', 'Balance ($)'),
  fc.nat(500).map(String),
  fc.string(),
  fc.string({ minLength: 119, maxLength: 125 }),
  fc.string({ minLength: 121, maxLength: 300 }),
  fc.constantFrom('', null, undefined, 5, true, ['a'], {}),
);
const kind = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...KINDS) },
  fc.constantFrom('Currency', 'date', '', null, 3, '__proto__'),
  fc.jsonValue(),
);
const decimals = fc.oneof(
  fc.integer({ min: -5, max: 12 }),
  fc.double(),
  fc.constantFrom(null, '2', NaN, Infinity, 2.5, 6, 7, -1, 0),
  fc.jsonValue(),
);
const symbol = fc.oneof(fc.string({ maxLength: 20 }), fc.constantFrom('', '$', '123456789', null, 5, {}), fc.jsonValue());

const entry = fc.oneof(
  { weight: 8, arbitrary: fc.record({ column, kind, symbol, decimals }, { requiredKeys: [] }) },
  fc.jsonValue(),
  fc.constantFrom(null, undefined, 0, 'x', [], [1], {}),
);

const raw = fc.oneof(
  { weight: 8, arbitrary: fc.array(entry, { maxLength: 160 }) },
  fc.array(fc.record({ column: fc.nat(500).map(String), kind: fc.constantFrom(...KINDS) }), { minLength: 55, maxLength: 160 }),
  fc.jsonValue(),
  fc.constantFrom(undefined, null, 0, 'text', {}, { length: 3 }),
);

test('Property 5: normalizeColumnFormats is total, pure, idempotent and bounded', () => {
  fc.assert(fc.property(raw, (input) => {
    const before = structuredClone(input);
    deepFreeze(input); // a write to the input throws in strict (module) code
    const out = normalizeColumnFormats(input);
    assert.deepEqual(structuredClone(input), before); // clone: fast-check records have a null prototype
    assert.ok(Array.isArray(out));
    assert.ok(out.length <= 50);
    assert.equal(new Set(out.map((f) => f.column)).size, out.length, 'columns are unique');
    for (const f of out) {
      assert.equal(typeof f.column, 'string');
      assert.ok(f.column.length >= 1 && f.column.length <= 120);
      assert.ok(KINDS.includes(f.kind), String(f.kind));
      if ('decimals' in f) assert.ok(Number.isInteger(f.decimals) && f.decimals >= 0 && f.decimals <= 6, String(f.decimals));
      if ('symbol' in f) {
        assert.equal(f.kind, 'currency');
        assert.equal(typeof f.symbol, 'string');
        assert.ok(f.symbol.length <= 8);
      }
    }
    assert.deepEqual(normalizeColumnFormats(out), out);
  }));
});
