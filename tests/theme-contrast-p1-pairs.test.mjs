// Feature: theme-contrast, Property 1: Every used pair meets its threshold
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 6.1**
// Property 1: for any theme and any text/surface pair the CSS uses, the contrast ratio is at
// least 4.5 (normal text) or 3 (large text, dots, chart lines, focus rings).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { readStyle, THEMES, PAIRS, pairRatios, failures, contrastRatio, parseColor, TEXT_MIN } from './theme-contrast-helpers.mjs';

const css = readStyle();

// The domain is small (3 themes by every pair), so check all of it, not a sample.
for (const theme of THEMES) {
  test(`${theme}: every pair meets its threshold`, () => {
    const rows = pairRatios(css, theme);
    assert.equal(rows.length, PAIRS.length);
    const bad = rows.filter((r) => r.ratio < r.min).map((r) => `${r.fg} on ${r.bg} (${r.use}): ${r.ratio.toFixed(2)} < ${r.min}`);
    assert.deepEqual(bad, []);
  });
}

test('the pair list names tokens that every theme defines', () => {
  for (const theme of THEMES) assert.doesNotThrow(() => pairRatios(css, theme), theme);
});

// The checker has teeth: swap light --color-text for a generated grey and it reports the
// --color-text pairs exactly when the ratio is below 4.5. Greys around the threshold are over-weighted.
const greyAtThreshold = (() => {
  // lowest grey that reaches 4.5 on the darkest surface used with --color-text in light
  let g = 0;
  while (g < 255 && contrastRatio({ r: g, g, b: g }, parseColor('hsl(40 18% 90%)')) >= TEXT_MIN) g += 1;
  return g;
})();
const grey = fc.oneof(
  fc.constantFrom(0, 255, greyAtThreshold - 1, greyAtThreshold, greyAtThreshold + 1),
  fc.integer({ min: 0, max: 255 }),
);

test('failures() reports --color-text exactly when a surface is under 4.5', () => {
  fc.assert(fc.property(grey, (g) => {
    const edited = css.replace('--color-text: hsl(265 18% 12%);', `--color-text: rgb(${g} ${g} ${g});`);
    assert.notEqual(edited, css);
    const reported = new Set(failures(edited, 'light').filter((f) => f.fg === '--color-text').map((f) => f.bg));
    const fg = { r: g, g, b: g };
    for (const bg of ['--color-bg', '--color-surface', '--color-bg-alt']) {
      const value = { '--color-bg': 'hsl(40 22% 95%)', '--color-surface': 'hsl(40 30% 99%)', '--color-bg-alt': 'hsl(40 18% 90%)' }[bg];
      assert.equal(reported.has(bg), contrastRatio(fg, parseColor(value)) < TEXT_MIN, `${g} on ${bg}`);
    }
  }), { numRuns: 200 });
});
