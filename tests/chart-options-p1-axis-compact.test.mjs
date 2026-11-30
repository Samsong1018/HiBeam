// Feature: chart-options, Property 1: Compact axis values keep their magnitude
// **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { formatAxisValue } from '../Web/frontend/scripts/editor/data.js';

const STEP = { '': 1, k: 1e3, M: 1e6, B: 1e9, T: 1e12 };

// Numbers with the edges on purpose: every step edge, the values just under a
// step that round up to it, tiny values that print as zero, and both signs.
const EDGES = [0, -0, 1, 999, 999.04, 999.05, 999.94, 999.95, 999.96, 1000, 1000.04, 1049, 1050, 999949, 999950, 999999, 999999.95,
  1e6, 1e9 - 1, 1e9, 1e12 - 1, 1e12, 1e15, 0.001, 0.004, 0.005, 0.0049, 0.5, 12.345];
const finite = fc.oneof(
  fc.constantFrom(...EDGES, ...EDGES.map((n) => -n)),
  fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e18, max: 1e18 }),
  fc.integer({ min: -2e9, max: 2e9 }),
  fc.double({ noNaN: true, noDefaultInfinity: true, min: -2, max: 2 }),
);
const prefix = fc.constantFrom('', '$', '€', 'USD ', '£');
const suffix = fc.constantFrom('', '%', ' ms', '°C');

// Split "-$1,234.5k%" into its parts. null when it doesn't have the shape.
function parts(text, pre, suf) {
  const minus = text.startsWith('-');
  const rest = minus ? text.slice(1) : text;
  if (!rest.startsWith(pre) || !rest.endsWith(suf)) return null;
  const body = rest.slice(pre.length, rest.length - suf.length);
  const m = /^([\d,]+(?:\.\d+)?)([kMBT]?)$/.exec(body);
  if (!m) return null;
  return { minus, digits: m[1], letter: m[2], value: Number(m[1].replace(/,/g, '')) };
}

test('Property 1: compact numbers keep magnitude, sign and shape', () => {
  fc.assert(fc.property(finite, prefix, suffix, (n, pre, suf) => {
    const abs = Math.abs(n);
    const text = formatAxisValue(n, { prefix: pre, suffix: suf, compact: true });
    const p = parts(text, pre, suf);
    assert.ok(p, `unexpected shape ${JSON.stringify(text)} for ${n}`);
    const unit = STEP[p.letter];
    // 1.3: the number read back is within half a decimal of one step unit
    assert.ok(Math.abs(p.value * unit - abs) <= 0.05 * unit * (1 + 1e-9) + abs * 1e-12 + 0.005 * (unit === 1 ? 1 : 0),
      `${n} printed as ${text}`);
    // 1.2: no step letter below 1000; below T a step never shows 1000 or more; a letter means at least 1
    if (p.letter === '') assert.ok(abs < 1000, `${n} should have a step: ${text}`);
    else assert.ok(p.value >= 1, `${n} printed as ${text}`);
    if (p.letter !== 'T') assert.ok(p.value < 1000, `${n} printed as ${text}`);
    // at most one decimal with a step letter
    if (p.letter) assert.ok(!/\.\d{2,}/.test(p.digits), text);
    // 1.1 / 1.5: the minus is only there for a negative value that doesn't print as zero
    if (p.minus) assert.ok(n < 0 && p.value > 0, `${n} printed as ${text}`);
    if (n < 0 && p.value > 0) assert.ok(p.minus, `${n} lost its sign: ${text}`);
  }), { numRuns: 1500 });
});

test('Property 1: without compact there is no step letter and at most 2 decimals', () => {
  fc.assert(fc.property(finite, prefix, suffix, (n, pre, suf) => {
    const abs = Math.abs(n);
    const text = formatAxisValue(n, { prefix: pre, suffix: suf });
    const p = parts(text, pre, suf);
    assert.ok(p, `unexpected shape ${JSON.stringify(text)} for ${n}`);
    assert.equal(p.letter, '');
    assert.ok(!/\.\d{3,}/.test(p.digits), text);
    assert.ok(Math.abs(p.value - abs) <= 0.005 * (1 + 1e-9) + abs * 1e-12, `${n} printed as ${text}`);
    if (p.minus) assert.ok(n < 0 && p.value > 0, `${n} printed as ${text}`);
    if (n < 0 && p.value > 0) assert.ok(p.minus, `${n} lost its sign: ${text}`);
  }), { numRuns: 1000 });
});

test('Property 1: a value that is not numeric prints a dash', () => {
  const junk = fc.constantFrom(null, undefined, '', '  ', 'abc', '12abc', NaN, Infinity, -Infinity, {}, [], true);
  fc.assert(fc.property(junk, fc.boolean(), prefix, (v, compact, pre) => {
    assert.equal(formatAxisValue(v, { compact, prefix: pre, suffix: '%' }), '—');
  }));
});
