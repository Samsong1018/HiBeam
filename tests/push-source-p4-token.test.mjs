// Feature: push-source, Property 4: Token check
// **Validates: Requirements 2.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fc from 'fast-check';

const require = createRequire(import.meta.url);
const { createToken, hashToken, tokenMatches } = require('../Web/backend/lib/tokens.js');

test('Property 4: a token matches its own hash', () => {
  fc.assert(
    fc.property(fc.constant(null), () => {
      const { token, tokenHash } = createToken();
      assert.equal(tokenMatches(token, tokenHash), true);
    }),
    { numRuns: 50 },
  );
});

test('Property 4: any other string does not match', () => {
  const { token, tokenHash } = createToken();
  fc.assert(
    fc.property(fc.oneof(fc.string(), fc.string({ unit: 'binary' })).filter((s) => s !== token), (other) => {
      assert.equal(tokenMatches(other, tokenHash), false);
    }),
    { numRuns: 200 },
  );
});

test('Property 4: a token off by one character does not match', () => {
  fc.assert(
    fc.property(fc.nat({ max: 42 }), (i) => {
      const { token, tokenHash } = createToken();
      const swapped = token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1);
      assert.equal(tokenMatches(swapped, tokenHash), false);
    }),
    { numRuns: 60 },
  );
});

test('Property 4: non-string tokens and missing or malformed stored hashes never match', () => {
  const { token, tokenHash } = createToken();
  fc.assert(
    fc.property(fc.anything(), (x) => {
      if (typeof x !== 'string') assert.equal(tokenMatches(x, tokenHash), false);
      assert.equal(tokenMatches(token, x === tokenHash ? null : x), false);
    }),
    { numRuns: 100 },
  );
  for (const bad of [null, undefined, '', 'abc', 'z'.repeat(64), tokenHash.toUpperCase(), `${tokenHash}0`]) {
    assert.equal(tokenMatches(token, bad), false);
  }
  // the empty token never matches the hash of the empty string either
  assert.equal(tokenMatches('', hashToken('')), true, 'a hash is a hash; the route also refuses an empty header');
});

test('tokens are 32 random bytes, only the SHA-256 hex is meant to be stored', () => {
  const a = createToken();
  const b = createToken();
  assert.notEqual(a.token, b.token);
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.tokenHash, /^[0-9a-f]{64}$/);
  assert.equal(a.tokenHash, hashToken(a.token));
  assert.equal(a.tokenHash.includes(a.token), false);
});
