// Feature: kpi-alerts-and-status-colours, Property 6: Words and codes map to their tone
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { toneOf } from '../Web/frontend/scripts/editor/semantic.js';

// The word lists from the requirements (3.2 to 3.4), written out here on purpose.
const WORDS = {
  ok: 'alive up ok okay active running healthy online success succeeded passed pass green yes true enabled'.split(' '),
  warn: 'warn warning degraded pending unknown restarting activating reloading slow amber yellow partial'.split(' '),
  danger: 'dead down failed failing fail error errored critical crit fatal offline inactive unhealthy stopped crashed red no false disabled'.split(' '),
};
const ALL = Object.entries(WORDS).flatMap(([tone, list]) => list.map((word) => ({ tone, word })));

const space = fc.constantFrom('', ' ', '  ', '\t', '\n', '\u00a0');
const mixedCase = (word) => fc.array(fc.boolean(), { minLength: word.length, maxLength: word.length })
  .map((flips) => [...word].map((ch, i) => (flips[i] ? ch.toUpperCase() : ch)).join(''));

test('Property 6: every listed word gives its tone, in any case, padded, on any field', () => {
  fc.assert(fc.property(
    fc.constantFrom(...ALL).chain(({ tone, word }) => fc.tuple(fc.constant(tone), mixedCase(word), space, space)),
    fc.string({ maxLength: 12 }),
    ([tone, text, before, after], field) => {
      assert.equal(toneOf(`${before}${text}${after}`, field), tone, JSON.stringify(text));
    },
  ), { numRuns: 500 });
});

test('Property 6: every word in the lists is covered once', () => {
  const seen = ALL.map((w) => w.word);
  assert.equal(new Set(seen).size, seen.length, 'no word in two lists');
  for (const { tone, word } of ALL) assert.equal(toneOf(word), tone, word);
});

const BOUNDARIES = [100, 101, 299, 300, 301, 399, 400, 401, 499, 500, 501, 599];
const code = fc.oneof(fc.constantFrom(...BOUNDARIES), fc.integer({ min: 100, max: 599 }));
const codeField = fc.tuple(fc.string({ maxLength: 8 }), fc.constantFrom('status', 'code', 'Status', 'CODE', 'http_status', 'statusCode', 'ResponseCode'))
  .map(([a, b]) => a + b);
const expectedTone = (n) => (n < 300 ? 'ok' : n < 400 ? 'info' : n < 500 ? 'warn' : 'danger');

test('Property 6: an HTTP code on a code field is ok, info, warn or danger by hundreds', () => {
  fc.assert(fc.property(code, codeField, space, space, fc.boolean(), (n, field, before, after, asNumber) => {
    const value = asNumber ? n : `${before}${n}${after}`;
    assert.equal(toneOf(value, field), expectedTone(n), `${JSON.stringify(value)} on ${field}`);
  }), { numRuns: 500 });
});

test('Property 6: the words still work on a code field', () => {
  fc.assert(fc.property(fc.constantFrom(...ALL), codeField, ({ tone, word }, field) => toneOf(word, field) === tone));
});
