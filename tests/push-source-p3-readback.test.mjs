// Feature: push-source, Property 3: Snapshot read-back
// **Validates: Requirements 5.2, 5.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fc from 'fast-check';

const require = createRequire(import.meta.url);
const { PushRows } = require('../Web/backend/lib/connectors/push.js');
const { validatePushBody } = require('../Web/backend/lib/validators.js');
const { previewSource, testSource, MAX_ROWS } = require('../Web/backend/lib/source-connector.js');

const noNegativeZero = (n) => (Object.is(n, -0) ? 0 : n);
const scalar = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 20 }),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map(noNegativeZero),
  fc.boolean(),
  fc.constant(null),
);
const row = fc.dictionary(
  fc.string({ unit: 'grapheme', minLength: 1, maxLength: 8 }).filter((s) => s !== 'received_at' && s !== '__proto__'),
  scalar,
  { maxKeys: 5 },
);
const received = fc.date({ min: new Date('2001-01-01'), max: new Date('2100-01-01'), noInvalidDate: true });

test('Property 3: the rows come back in order with their values plus received_at, up to the read cap', () => {
  fc.assert(
    fc.property(fc.array(row, { maxLength: 150 }), received, (rows, at) => {
      const out = PushRows({ rows, receivedAt: at }, MAX_ROWS);
      assert.equal(out.length, Math.min(rows.length, MAX_ROWS));
      out.forEach((r, i) => {
        assert.deepEqual(r, { ...rows[i], received_at: at.toISOString() });
      });
    }),
    { numRuns: 100 },
  );
});

test('Property 3: rows that passed the validator read back unchanged, through the real connector', async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(row, { maxLength: 40 }), received, async (rows, at) => {
      const checked = validatePushBody({ rows });
      fc.pre(checked.ok);
      const stored = JSON.parse(JSON.stringify(checked.value)); // what the JSON column hands back
      const src = { id: 's', owner_id: 1, type: 'push', key_enc: 'x' };
      const out = await previewSource(src, {
        decrypt: () => '{}',
        loadPush: async () => ({ rows: stored, receivedAt: at }),
        transport: () => { throw new Error('a push source must never fetch'); },
        resolve: () => { throw new Error('a push source must never resolve a host'); },
      });
      assert.deepEqual(out, rows.slice(0, MAX_ROWS).map((r) => ({ ...r, received_at: at.toISOString() })));
    }),
    { numRuns: 60 },
  );
});

test('Property 3: a source nobody has pushed to is an empty result, and its test passes', async () => {
  assert.deepEqual(PushRows(null, MAX_ROWS), []);
  assert.deepEqual(PushRows({ rows: null, receivedAt: null }, MAX_ROWS), []);
  const src = { id: 's', owner_id: 1, type: 'push', key_enc: 'x' };
  const opts = { decrypt: () => '{}', loadPush: async () => null };
  assert.deepEqual(await previewSource(src, opts), []);
  assert.deepEqual(await testSource(src, opts), { status: 'ok' });
});

test('Property 3: the input snapshot is not changed', () => {
  const rows = [{ a: 1 }];
  PushRows({ rows, receivedAt: new Date(0) }, MAX_ROWS);
  assert.deepEqual(rows, [{ a: 1 }]);
});
