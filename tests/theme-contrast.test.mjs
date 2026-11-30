// Feature: theme-contrast, task 4.1: the two light-theme tokens that failed Property 1
// **Validates: Requirements 4.2, 4.3, 6.1**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStyle, themeColors, contrastRatio, parseColor, rawTokens } from './theme-contrast-helpers.mjs';

const css = readStyle();
const light = themeColors(css, 'light');

test('the old focus-ring colour was under 3:1 on the page, the new one is not', () => {
  assert.ok(contrastRatio(parseColor('hsl(24 92% 50%)'), light['--color-bg']) < 3);
  assert.ok(contrastRatio(light['--color-accent'], light['--color-bg']) >= 3);
  assert.ok(contrastRatio(light['--color-accent'], light['--color-surface']) >= 3);
});

test('the old light gold was under 3:1 on the card, the new one is not', () => {
  assert.ok(contrastRatio(parseColor('hsl(42 88% 46%)'), light['--color-surface']) < 3);
  assert.ok(contrastRatio(light['--chart-c4'], light['--color-surface']) >= 3);
});

test('the fix moved lightness only: hue and saturation are kept', () => {
  const raw = rawTokens(css, 'light');
  assert.match(raw['--color-accent'], /^hsl\(24 92% 47%\)$/);
  assert.match(raw['--chart-c4'], /^hsl\(42 88% 39%\)$/);
});

test('button text on the darker accent still passes 4.5:1', () => {
  assert.ok(contrastRatio(light['--color-on-accent'], light['--color-accent']) >= 4.5);
});
