// Feature: kpi-alerts-and-status-colours, Property 7: Unknown stays uncoloured
// **Validates: Requirements 3.6, 3.7, 3.8, 3.9, 3.10, 3.11**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { toneOf, axisTones, isToneColumn, TONE_TOKENS } from '../Web/frontend/scripts/editor/semantic.js';

const WORDS = ('alive up ok okay active running healthy online success succeeded passed pass green yes true enabled '
  + 'warn warning degraded pending unknown restarting activating reloading slow amber yellow partial '
  + 'dead down failed failing fail error errored critical crit fatal offline inactive unhealthy stopped crashed red no false disabled').split(' ');
const isWord = (s) => WORDS.includes(String(s).trim().toLowerCase());
const isCodeShape = (s) => /^\s*\d{3}\s*$/.test(String(s));
const CODE_FIELD = /(status|code)$/i;
const TONE_FIELD = /(status|state|health|level|result|outcome|alive)$/i;
const TONES = ['ok', 'info', 'warn', 'danger'];

const nearMiss = fc.constantFrom('20x', '2.5', '-200', '+200', '1e2', '0200', '2000', '99', '600', '000', '1 000', 'deadx', 'xdead', 'dead end',
  'up!', 'o k', 'not ok', 'okk', 'Jan', 'minecraft', 'n/a', '—', '0', '1', 'null', 'undefined', 'NaN');
const unknown = fc.oneof(fc.string({ maxLength: 12 }), nearMiss).filter((s) => !isWord(s) && !isCodeShape(s));
const field = fc.string({ maxLength: 12 });
const codeValue = fc.oneof(fc.constantFrom(100, 599, 300, 400, 500), fc.integer({ min: 100, max: 599 }));

test('Property 7: a value that is neither a listed word nor a code has no tone', () => {
  fc.assert(fc.property(unknown, field, fc.constantFrom('status', 'code', 'bytes', ''), (value, f, f2) => {
    assert.equal(toneOf(value, f), null, JSON.stringify(value));
    assert.equal(toneOf(value, f2), null);
  }), { numRuns: 500 });
});

test('Property 7: numbers outside 100 to 599 and non-integers have no tone, even on a code field', () => {
  const outside = fc.oneof(fc.constantFrom(0, 1, 99, 600, 601, 999, 1000, 2000, -200, -0, 200.5, 99.99, NaN, Infinity), fc.integer({ min: -5000, max: 99 }), fc.integer({ min: 600, max: 99999 }));
  fc.assert(fc.property(outside, (n) => toneOf(n, 'status') === null && toneOf(String(n), 'statusCode') === null));
});

test('Property 7: a code on a field that is not a code field has no tone', () => {
  fc.assert(fc.property(codeValue, field.filter((f) => !CODE_FIELD.test(f)), (n, f) => {
    assert.equal(toneOf(n, f), null);
    assert.equal(toneOf(String(n), f), null);
  }));
  for (const f of ['bytes', 'status_text', 'statusText', 'codec', 'state', '']) assert.equal(toneOf(200, f), null, f);
  assert.equal(toneOf(200), null);
});

test('Property 7: empty, blank, null and undefined have no tone', () => {
  fc.assert(fc.property(fc.constantFrom('', ' ', '\t', '\n', '  \u00a0 ', null, undefined), field, (v, f) => toneOf(v, f) === null));
});

test('Property 7: toneOf never throws for JSON values and gives a known tone or null', () => {
  fc.assert(fc.property(fc.jsonValue(), fc.oneof(field, fc.constantFrom('status', 'code')), (v, f) => {
    const tone = toneOf(v, f);
    assert.ok(tone === null || TONES.includes(tone));
  }), { numRuns: 500 });
});

test('Property 7: axisTones is all or nothing and gives one tone per label', () => {
  const known = fc.constantFrom(...WORDS, 'ok', 'DEAD', ' Up ');
  fc.assert(fc.property(fc.array(known, { minLength: 1, maxLength: 12 }), fc.string({ maxLength: 6 }), (labels, f) => {
    const tones = axisTones(labels, f);
    assert.equal(tones.length, labels.length);
    labels.forEach((l, i) => assert.equal(tones[i], toneOf(l, f)));
  }));
  fc.assert(fc.property(fc.array(known, { maxLength: 8 }), unknown, fc.array(known, { maxLength: 8 }), fc.string({ maxLength: 6 }), (a, odd, b, f) => {
    assert.equal(axisTones([...a, odd, ...b], f), null, 'one unknown label spoils the axis');
  }));
  assert.equal(axisTones([], 'status'), null);
  fc.assert(fc.property(fc.anything().filter((v) => !Array.isArray(v)), (v) => axisTones(v, 'status') === null));
  assert.deepEqual(axisTones(['200', '404', '502', '301'], 'status'), ['ok', 'warn', 'danger', 'info']);
  assert.equal(axisTones(['200', '404'], 'month'), null, 'codes need a code field');
});

test('Property 7: isToneColumn is true exactly for names ending in a tone word', () => {
  const tail = fc.constantFrom('status', 'state', 'health', 'level', 'result', 'outcome', 'alive', 'Status', 'STATE', 'serviceHealth');
  fc.assert(fc.property(fc.string({ maxLength: 8 }), tail, (a, b) => isToneColumn(a + b) === true));
  fc.assert(fc.property(fc.string({ maxLength: 14 }), (name) => isToneColumn(name) === TONE_FIELD.test(name)));
  fc.assert(fc.property(fc.constantFrom('service', 'bytes', 'statusCode', 'status_text', 'states', 'alive?', '', null, undefined), (name) => isToneColumn(name) === false));
});

test('Property 7: every tone has a CSS token', () => {
  assert.deepEqual(Object.keys(TONE_TOKENS).sort(), [...TONES].sort());
  for (const token of Object.values(TONE_TOKENS)) assert.match(token, /^--[a-z0-9-]+$/);
});
