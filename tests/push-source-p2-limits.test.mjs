// Feature: push-source, Property 2: Limits are exact
// **Validates: Requirements 4.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fc from 'fast-check';

const require = createRequire(import.meta.url);
const { validatePushBody } = require('../Web/backend/lib/validators.js');
const { INGEST_MAX_ROWS, INGEST_MAX_COLUMNS, INGEST_MAX_COLUMN_NAME, SOURCE_MAX_ROWS } = require('../Web/backend/lib/limits.js');
const { MAX_ROWS } = require('../Web/backend/lib/source-connector.js');

test('the limits are the numbers the spec names', () => {
  assert.equal(INGEST_MAX_ROWS, 100);
  assert.equal(INGEST_MAX_COLUMNS, 50);
  assert.equal(INGEST_MAX_COLUMN_NAME, 120);
});

test('the most a push may hold is exactly what the connector serves, so nothing is accepted and then dropped', async () => {
  assert.equal(INGEST_MAX_ROWS, SOURCE_MAX_ROWS);
  assert.equal(INGEST_MAX_ROWS, MAX_ROWS);
  const { MAX_PUSH_ROWS } = await import('../APP1/agent/push.mjs');
  assert.equal(MAX_PUSH_ROWS, INGEST_MAX_ROWS, 'the agent\'s copy of the cap must not drift');
});

test('Property 2: n rows are accepted exactly when n <= 100, and none are dropped', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: INGEST_MAX_ROWS + 25 }), (n) => {
      const rows = Array.from({ length: n }, (_, i) => ({ i }));
      const result = validatePushBody({ rows });
      assert.equal(result.ok, n <= INGEST_MAX_ROWS);
      if (result.ok) assert.equal(result.value.length, n);
    }),
    { numRuns: 100 },
  );
});

test('Property 2: n distinct columns are accepted exactly when n <= 50, however they are spread over rows', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: INGEST_MAX_COLUMNS + 10 }), fc.integer({ min: 1, max: 7 }), (n, perRow) => {
      const rows = [];
      for (let c = 0; c < n; c += perRow) {
        const row = {};
        for (let k = c; k < Math.min(n, c + perRow); k += 1) row[`col${k}`] = k;
        rows.push(row);
      }
      const result = validatePushBody({ rows });
      assert.equal(result.ok, n <= INGEST_MAX_COLUMNS);
      if (result.ok) assert.equal(result.value.length, rows.length);
    }),
    { numRuns: 100 },
  );
});

test('Property 2: repeating the same columns across rows does not add to the count', () => {
  const rows = Array.from({ length: INGEST_MAX_ROWS }, () => Object.fromEntries(Array.from({ length: 50 }, (_, k) => [`c${k}`, k])));
  assert.equal(validatePushBody({ rows }).ok, true);
});

test('Property 2: a column name of 120 characters is accepted and 121 is rejected', () => {
  fc.assert(
    // The two lengths at the limit are always tried (examples) and also drawn often (oneof),
    // because a plain integer range hits exactly 120 only some of the time.
    fc.property(
      fc.oneof(
        fc.constant(INGEST_MAX_COLUMN_NAME),
        fc.constant(INGEST_MAX_COLUMN_NAME + 1),
        fc.integer({ min: 1, max: INGEST_MAX_COLUMN_NAME + 5 }),
      ),
      (len) => {
        const result = validatePushBody({ rows: [{ [`n${'x'.repeat(len - 1)}`]: 1 }] });
        assert.equal(result.ok, len <= INGEST_MAX_COLUMN_NAME);
      },
    ),
    { numRuns: 60, examples: [[INGEST_MAX_COLUMN_NAME], [INGEST_MAX_COLUMN_NAME + 1]] },
  );
});

test('Property 2: the error names the problem and nothing is returned as accepted', () => {
  const tooMany = validatePushBody({ rows: Array.from({ length: INGEST_MAX_ROWS + 1 }, () => ({})) });
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.fields.rows, /100 rows/);
  assert.equal('value' in tooMany, false);
  const wide = validatePushBody({ rows: [Object.fromEntries(Array.from({ length: 51 }, (_, k) => [`c${k}`, 1]))] });
  assert.equal(wide.ok, false);
  assert.match(wide.fields.rows, /50 columns/);
});
