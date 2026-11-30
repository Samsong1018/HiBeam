// Feature: theme-contrast, Property 3: Chart colours stay apart
// **Validates: Requirements 5.1**
// Property 3: in every theme any two different chart colours are at least MIN_DISTANCE apart
// (OKLab distance x 100; about 2 is a just-noticeable difference, see design.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { readStyle, THEMES, CHART_TOKENS, themeColors, colourDistance, parseColor } from './theme-contrast-helpers.mjs';

const MIN_DISTANCE = 8;
const css = readStyle();

const pickTwo = fc.tuple(fc.constantFrom(...THEMES), fc.constantFrom(...CHART_TOKENS), fc.constantFrom(...CHART_TOKENS)).filter(([, a, b]) => a !== b);

test('any two chart colours of a theme are at least 8 apart', () => {
  // all 3 x 15 pairs, then a random sample to show the property form
  for (const theme of THEMES) {
    const c = themeColors(css, theme);
    for (let i = 0; i < 6; i += 1) {
      for (let j = i + 1; j < 6; j += 1) {
        const d = colourDistance(c[CHART_TOKENS[i]], c[CHART_TOKENS[j]]);
        assert.ok(d >= MIN_DISTANCE, `${theme} c${i + 1} vs c${j + 1}: ${d.toFixed(1)}`);
      }
    }
  }
  fc.assert(fc.property(pickTwo, ([theme, a, b]) => {
    const c = themeColors(css, theme);
    assert.ok(colourDistance(c[a], c[b]) >= MIN_DISTANCE);
  }), { numRuns: 100 });
});

const channel = fc.oneof(fc.constantFrom(0, 255), fc.integer({ min: 0, max: 255 }));
const colour = fc.record({ r: channel, g: channel, b: channel, a: fc.constant(1) });

test('distance is symmetric, zero for equal colours, and positive for different ones', () => {
  fc.assert(fc.property(colour, colour, (a, b) => {
    assert.equal(colourDistance(a, b), colourDistance(b, a));
    assert.ok(Math.abs(colourDistance(a, a)) < 1e-9);
    if (a.r !== b.r || a.g !== b.g || a.b !== b.b) assert.ok(colourDistance(a, b) > 0);
  }));
});

test('distance is scaled so black to white is about 100', () => {
  const d = colourDistance(parseColor('#000'), parseColor('#fff'));
  assert.ok(Math.abs(d - 100) < 0.1, String(d));
});

test('the check can fail: two near colours are under the minimum', () => {
  assert.ok(colourDistance(parseColor('hsl(24 100% 56%)'), parseColor('hsl(30 100% 56%)')) < MIN_DISTANCE);
});
