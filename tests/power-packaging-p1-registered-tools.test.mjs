// Feature: power-packaging, Property 1: Registered tools are found and match the running bundle
// **Validates: Requirements 2.2, 2.3, 2.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, readSourceServer } from './power-packaging-helpers.mjs';

const word = fc.oneof(fc.constant('a'), fc.constant('abcdefgh'), fc.stringMatching(/^[a-z]{1,8}$/));
const toolName = fc.array(word, { minLength: 1, maxLength: 3 }).map((p) => p.join('_'));
// empty list, one name, and many names with repeats
const names = fc.oneof(fc.constant([]), toolName.map((n) => [n]), fc.array(toolName, { maxLength: 25 }));

const registrationText = (list, noise) => [
  '// header',
  ...list.map((n, i) => `_server.tool(\n    '${n}',\n    'Describes ${noise[i % Math.max(1, noise.length)] ?? 'it'}.',\n    {},\n    async () => {}\n);`),
  "const other = _server.toolCount + 'not_a_tool';",
].join('\n');

test('registeredTools returns the registered names, sorted and without repeats', () => {
  fc.assert(fc.property(names.filter((l) => l.length > 0), fc.array(word, { maxLength: 3 }), (list, noise) => {
    const got = registeredTools(registrationText(list, noise));
    assert.deepEqual(got, [...new Set(list)].sort());
  }), { numRuns: 200 });
});

test('registeredTools throws when nothing is registered, so a changed style cannot pass on an empty list', () => {
  fc.assert(fc.property(fc.array(word, { maxLength: 3 }), (noise) => {
    assert.throws(() => registeredTools(registrationText([], noise)), /No _server\.tool/);
  }));
});

test('the real server registers 19 distinct tools', () => {
  const got = registeredTools(readSourceServer());
  assert.equal(got.length, 19);
  assert.equal(new Set(got).size, 19);
});
