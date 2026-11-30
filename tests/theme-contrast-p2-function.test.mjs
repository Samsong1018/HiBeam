// Feature: theme-contrast, Property 2: The contrast function is a contrast function
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
// Property 2: for any two colours the ratio is symmetric and within 1..21; 1 for equal colours,
// 21 for black on white; published WCAG values hold; thresholds are 4.5 and 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { contrastRatio, relativeLuminance, parseColor, TEXT_MIN, LARGE_MIN } from './theme-contrast-helpers.mjs';

const channel = fc.oneof(fc.constantFrom(0, 1, 10, 11, 127, 128, 254, 255), fc.integer({ min: 0, max: 255 }));
const colour = fc.record({ r: channel, g: channel, b: channel, a: fc.constant(1) });
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const WHITE = { r: 255, g: 255, b: 255, a: 1 };

test('symmetric', () => {
  fc.assert(fc.property(colour, colour, (a, b) => {
    assert.equal(contrastRatio(a, b), contrastRatio(b, a));
  }));
});

test('between 1 and 21', () => {
  fc.assert(fc.property(colour, colour, (a, b) => {
    const r = contrastRatio(a, b);
    assert.ok(r >= 1 && r <= 21 + 1e-9, String(r));
  }));
});

test('1 for equal colours, 21 for black on white', () => {
  fc.assert(fc.property(colour, (c) => {
    assert.equal(contrastRatio(c, c), 1);
    // black is the darkest and white the lightest, so nothing beats them
    assert.ok(contrastRatio(c, BLACK) <= 21 + 1e-9 && contrastRatio(c, WHITE) <= 21 + 1e-9);
  }));
  assert.equal(contrastRatio(BLACK, WHITE), 21);
  assert.equal(relativeLuminance(WHITE), 1);
  assert.equal(relativeLuminance(BLACK), 0);
});

test('a lighter grey on black never lowers the ratio', () => {
  fc.assert(fc.property(channel, channel, (x, y) => {
    const [lo, hi] = x <= y ? [x, y] : [y, x];
    assert.ok(contrastRatio({ r: hi, g: hi, b: hi, a: 1 }, BLACK) >= contrastRatio({ r: lo, g: lo, b: lo, a: 1 }, BLACK));
  }));
});

test('each primary contributes its published weight', () => {
  assert.ok(Math.abs(relativeLuminance({ r: 255, g: 0, b: 0 }) - 0.2126) < 1e-9);
  assert.ok(Math.abs(relativeLuminance({ r: 0, g: 255, b: 0 }) - 0.7152) < 1e-9);
  assert.ok(Math.abs(relativeLuminance({ r: 0, g: 0, b: 255 }) - 0.0722) < 1e-9);
});

test('published WCAG values', () => {
  assert.equal(contrastRatio(parseColor('#777777'), WHITE).toFixed(2), '4.48');
  assert.equal(contrastRatio(parseColor('#767676'), WHITE).toFixed(2), '4.54');
  assert.equal(contrastRatio(parseColor('#595959'), WHITE).toFixed(2), '7.00');
  assert.equal(contrastRatio(parseColor('#808080'), BLACK).toFixed(2), '5.32');
});

test('thresholds', () => {
  assert.equal(TEXT_MIN, 4.5);
  assert.equal(LARGE_MIN, 3);
});
