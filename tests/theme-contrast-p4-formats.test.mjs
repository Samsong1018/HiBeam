// Feature: theme-contrast, Property 4: Colour formats agree
// **Validates: Requirements 1.3, 1.4**
// Property 4: the same colour written as hex, rgb() (commas, spaces, percentages) or hsl()
// parses to the same r, g, b; oklch() of known colours matches sRGB; oklch greys have equal channels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseColor, over, oklchToRgb } from './theme-contrast-helpers.mjs';

const channel = fc.oneof(fc.constantFrom(0, 1, 15, 16, 127, 128, 254, 255), fc.integer({ min: 0, max: 255 }));
const rgb = fc.tuple(channel, channel, channel);
const hex2 = (n) => n.toString(16).padStart(2, '0');
const same = (c, [r, g, b]) => assert.deepEqual([c.r, c.g, c.b], [r, g, b]);

function rgbToHsl(r, g, b) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return [((h * 60) + 360) % 360, s * 100, l * 100];
}

test('hex, rgb() and hsl() of one colour parse the same', () => {
  fc.assert(fc.property(rgb, ([r, g, b]) => {
    same(parseColor(`#${hex2(r)}${hex2(g)}${hex2(b)}`), [r, g, b]);
    same(parseColor(`#${hex2(r)}${hex2(g)}${hex2(b)}ff`), [r, g, b]);
    same(parseColor(`rgb(${r}, ${g}, ${b})`), [r, g, b]);
    same(parseColor(`rgb(${r} ${g} ${b})`), [r, g, b]);
    same(parseColor(`rgba(${r}, ${g}, ${b}, 0.5)`), [r, g, b]);
    same(parseColor(`RGB( ${r}  ${g}  ${b} )`), [r, g, b]);
    const [h, s, l] = rgbToHsl(r, g, b);
    same(parseColor(`hsl(${h.toFixed(6)} ${s.toFixed(6)}% ${l.toFixed(6)}%)`), [r, g, b]);
    same(parseColor(`hsl(${h.toFixed(6)}, ${s.toFixed(6)}%, ${l.toFixed(6)}%)`), [r, g, b]);
  }));
});

test('short hex doubles each digit', () => {
  fc.assert(fc.property(fc.tuple(fc.integer({ min: 0, max: 15 }), fc.integer({ min: 0, max: 15 }), fc.integer({ min: 0, max: 15 })), ([a, b, c]) => {
    const d = (n) => n.toString(16);
    same(parseColor(`#${d(a)}${d(b)}${d(c)}`), [a * 17, b * 17, c * 17]);
    same(parseColor(`#${d(a)}${d(b)}${d(c)}f`), [a * 17, b * 17, c * 17]);
  }));
});

test('rgb percentages and alpha', () => {
  same(parseColor('rgb(100% 0% 50%)'), [255, 0, 128]);
  assert.equal(parseColor('rgb(0 0 0 / 25%)').a, 0.25);
  assert.equal(parseColor('hsl(10 20% 30% / 0.4)').a, 0.4);
  assert.equal(parseColor('#00000080').a, 128 / 255);
  assert.deepEqual(over({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 }), { r: 128, g: 128, b: 128, a: 1 });
});

test('hsl corner cases: hue wraps, grey has equal channels', () => {
  same(parseColor('hsl(0 100% 50%)'), [255, 0, 0]);
  same(parseColor('hsl(360 100% 50%)'), [255, 0, 0]);
  same(parseColor('hsl(120 100% 50%)'), [0, 255, 0]);
  same(parseColor('hsl(240 100% 50%)'), [0, 0, 255]);
  same(parseColor('hsl(-120 100% 50%)'), [0, 0, 255]);
  same(parseColor('hsl(0.5turn 100% 50%)'), [0, 255, 255]);
  fc.assert(fc.property(fc.double({ min: 0, max: 360, noNaN: true }), fc.integer({ min: 0, max: 100 }), (h, l) => {
    const c = parseColor(`hsl(${h} 0% ${l}%)`);
    assert.equal(c.r, c.g);
    assert.equal(c.g, c.b);
    assert.equal(c.r, Math.round((l / 100) * 255));
  }));
  same(parseColor('hsl(210 100% 100%)'), [255, 255, 255]);
  same(parseColor('hsl(210 100% 0%)'), [0, 0, 0]);
});

const near = (c, [r, g, b], tol = 1) => {
  for (const [got, want] of [[c.r, r], [c.g, g], [c.b, b]]) assert.ok(Math.abs(got - want) <= tol, `${JSON.stringify(c)} vs ${[r, g, b]}`);
};

test('oklch of known colours matches sRGB', () => {
  near(parseColor('oklch(1 0 0)'), [255, 255, 255], 0);
  near(parseColor('oklch(0 0 0)'), [0, 0, 0], 0);
  near(parseColor('oklch(100% 0 0)'), [255, 255, 255], 0);
  near(parseColor('oklch(0.62796 0.25768 29.23)'), [255, 0, 0]);
  near(parseColor('oklch(0.86644 0.29483 142.495)'), [0, 255, 0]);
  near(parseColor('oklch(0.45201 0.31321 264.052)'), [0, 0, 255]);
});

// sRGB to OKLCH, the forward direction (the helper only has the inverse)
function rgbToOklch(r, g, b) {
  const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(A, Bb), ((Math.atan2(Bb, A) * 180) / Math.PI + 360) % 360];
}

test('oklch of any sRGB colour comes back to that colour', () => {
  fc.assert(fc.property(rgb, ([r, g, b]) => {
    const [L, C, h] = rgbToOklch(r, g, b);
    near(parseColor(`oklch(${L.toFixed(8)} ${C.toFixed(8)} ${h.toFixed(6)})`), [r, g, b]);
    near(parseColor(`oklch(${(L * 100).toFixed(6)}% ${C.toFixed(8)} ${h.toFixed(6)} / 0.5)`), [r, g, b]);
  }), { numRuns: 300 });
});

test('oklch greys are grey and get lighter with L', () => {
  fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 360, noNaN: true }), (a, b, h) => {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    const [r1, g1, b1] = oklchToRgb(lo, 0, h);
    const [r2] = oklchToRgb(hi, 0, h);
    assert.ok(Math.abs(r1 - g1) < 1e-6 && Math.abs(g1 - b1) < 1e-6);
    assert.ok(r2 >= r1 - 1e-9);
  }));
});

test('unsupported colours throw', () => {
  for (const bad of ['', 'red', '#12', '#12345', 'rgb(1 2)', 'hsl(1)', 'oklch(1 2)', 'color(display-p3 1 0 0)']) {
    assert.throws(() => parseColor(bad), bad);
  }
});
