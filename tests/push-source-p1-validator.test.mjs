// Feature: push-source, Property 1: Validator totality and round trip
// **Validates: Requirements 4.2, 4.3, 4.4, 8.1**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fc from 'fast-check';

const require = createRequire(import.meta.url);
const { validatePushBody } = require('../Web/backend/lib/validators.js');

const noNegativeZero = (n) => (Object.is(n, -0) ? 0 : n);
const scalar = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 30 }),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map(noNegativeZero),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
);
const columnName = fc.oneof(
  fc.string({ unit: 'grapheme', minLength: 1, maxLength: 12 }),
  fc.constantFrom('', 'received_at', '__proto__', 'cpuPct', 'host'),
);
const row = fc.dictionary(columnName, scalar, { maxKeys: 8 });
const body = fc.record({ rows: fc.array(row, { maxLength: 30 }) });

// Everything JSON can carry, and the shapes JSON can't (maps, sets, bigints, sparse arrays...).
const anything = fc.anything({
  withBigInt: true, withBoxedValues: true, withDate: true, withMap: true, withSet: true,
  withNullPrototype: true, withObjectString: true, withSparseArray: true, withTypedArray: true,
});

test('Property 1: arbitrary input is accepted and round-trips, or rejected, and never throws', () => {
  fc.assert(
    fc.property(fc.oneof(anything, fc.jsonValue(), body, fc.record({ rows: anything })), (input) => {
      const result = validatePushBody(input);
      assert.equal(typeof result.ok, 'boolean');
      if (result.ok) {
        assert.ok(Array.isArray(result.value));
        assert.deepEqual(JSON.parse(JSON.stringify(result.value)), result.value);
      } else {
        assert.equal(typeof result.fields, 'object');
        assert.ok(Object.keys(result.fields).length >= 1);
      }
    }),
    { numRuns: 200 },
  );
});

test('Property 1: rows that are flat, in range and not reserved are accepted unchanged', () => {
  const clean = fc.record({
    rows: fc.array(
      fc.dictionary(
        fc.string({ unit: 'grapheme', minLength: 1, maxLength: 12 }).filter((s) => s !== 'received_at' && s !== '__proto__'),
        scalar,
        { maxKeys: 5 },
      ),
      { maxLength: 30 },
    ),
  }).filter(({ rows }) => new Set(rows.flatMap((r) => Object.keys(r))).size <= 50);
  fc.assert(
    fc.property(clean, (input) => {
      const result = validatePushBody(input);
      assert.equal(result.ok, true);
      assert.equal(JSON.stringify(result.value), JSON.stringify(input.rows));
    }),
    { numRuns: 100 },
  );
});

test('Property 1: the accepted rows are a copy, not the caller\'s objects', () => {
  fc.assert(
    fc.property(body.filter((b) => validatePushBody(b).ok && b.rows.length > 0), (input) => {
      const result = validatePushBody(input);
      assert.notEqual(result.value[0], input.rows[0]);
    }),
    { numRuns: 50 },
  );
});

test('Property 1: nested values, non-finite numbers and reserved or empty column names are rejected', () => {
  const rejected = [
    { rows: [{ a: { b: 1 } }] },
    { rows: [{ a: [1] }] },
    { rows: [{ a: undefined }] },
    { rows: [{ a: Number.NaN }] },
    { rows: [{ a: Number.POSITIVE_INFINITY }] },
    { rows: [{ a: 10n }] },
    { rows: [{ received_at: 'x' }] },
    { rows: [{ '': 1 }] },
    { rows: [{ ['x'.repeat(121)]: 1 }] },
    { rows: [{ a: '\ud800' }] },
    { rows: [1] },
    { rows: [null] },
    { rows: [[]] },
    { rows: 'nope' },
    { rows: {} },
    {},
    [],
    null,
    'rows',
  ];
  for (const input of rejected) assert.equal(validatePushBody(input).ok, false, JSON.stringify(input, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
  // a column literally named __proto__, as JSON.parse produces it
  assert.equal(validatePushBody(JSON.parse('{"rows":[{"__proto__":1}]}')).ok, false);
});

test('Property 1: exactly 100 rows are accepted whole, 101 are rejected and none are dropped', () => {
  fc.assert(
    fc.property(fc.integer({ min: 95, max: 106 }), (n) => {
      const rows = Array.from({ length: n }, (_, i) => ({ i }));
      const result = validatePushBody({ rows });
      assert.equal(result.ok, n <= 100);
      if (result.ok) assert.equal(result.value.length, n);
    }),
    { numRuns: 30 },
  );
});
