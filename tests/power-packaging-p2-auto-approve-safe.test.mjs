// Feature: power-packaging, Property 2: Auto-approve never contains a write tool
// **Validates: Requirements 4.1, 4.4, 4.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, READ_ONLY, WRITE_TOOLS, isSafeAutoApprove, autoApproveOf, readMcpJson } from './power-packaging-helpers.mjs';

const registered = registeredTools();

const subset = fc.oneof(
  fc.constant([]),
  fc.constant(registered),
  fc.constantFrom(...WRITE_TOOLS).map((w) => [w]),
  fc.constantFrom(...WRITE_TOOLS).chain((w) => fc.subarray(READ_ONLY).map((r) => [...r, w])),
  fc.subarray(READ_ONLY),
  fc.subarray(registered),
);

test('a list is safe exactly when it has no write tool', () => {
  fc.assert(fc.property(subset, (list) => {
    const hasWrite = list.some((n) => WRITE_TOOLS.includes(n));
    assert.equal(isSafeAutoApprove(list), !hasWrite);
    if (hasWrite) assert.equal(isSafeAutoApprove(list), false);
  }), { numRuns: 300 });
});

test('every registered tool is decided on purpose: read-only or write, never both, never neither', () => {
  assert.deepEqual([...READ_ONLY, ...WRITE_TOOLS].sort(), registered);
  assert.deepEqual(READ_ONLY.filter((n) => WRITE_TOOLS.includes(n)), []);
});

test('the real mcp.json auto-approves the 11 read-only tools and nothing else', () => {
  const list = autoApproveOf(JSON.parse(readMcpJson()));
  assert.equal(isSafeAutoApprove(list), true);
  assert.deepEqual([...list].sort(), [...READ_ONLY].sort());
  for (const w of ['delete_dashboard', 'delete_source', 'set_dashboard_visibility', 'create_dashboard', 'update_dashboard', 'create_source', 'upload_source_file', 'generate_dashboard']) {
    assert.ok(!list.includes(w), w);
  }
});
