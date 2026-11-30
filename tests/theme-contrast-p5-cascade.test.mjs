// Feature: theme-contrast, Property 5: Token resolution follows the cascade
// **Validates: Requirements 1.1, 1.2, 1.5**
// Property 5: var() chains resolve to the end of the chain, a fallback is used only when the name
// is missing, a cycle throws, a theme block overrides :root for what it sets, and in style.css the
// dark @media block equals :root[data-theme="dark"].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { readStyle, resolveVars, rawTokens, mediaDarkTokens, parseRules, themeColors, parseColor } from './theme-contrast-helpers.mjs';

const chainLen = fc.oneof(fc.constantFrom(0, 1, 2, 10), fc.integer({ min: 0, max: 12 }));
const leaf = fc.constantFrom('#fff', 'rgb(1 2 3)', 'hsl(10 20% 30%)', 'oklch(0.5 0.1 30)');

test('a chain of var() references resolves to its end', () => {
  fc.assert(fc.property(chainLen, leaf, (n, end) => {
    const tokens = { '--t0': end };
    for (let i = 1; i <= n; i += 1) tokens[`--t${i}`] = `var(--t${i - 1})`;
    assert.equal(resolveVars(`var(--t${n})`, tokens), end);
  }));
});

test('a fallback is used only when the name is missing', () => {
  fc.assert(fc.property(leaf, leaf, (value, fallback) => {
    assert.equal(resolveVars('var(--a, ' + fallback + ')', { '--a': value }), value);
    assert.equal(resolveVars('var(--a, ' + fallback + ')', {}), fallback);
    assert.equal(resolveVars('var(--a, var(--b, ' + fallback + '))', {}), fallback);
    assert.equal(resolveVars('var(--a, var(--b))', { '--b': value }), value);
  }));
});

test('a cycle or an undefined name throws', () => {
  assert.throws(() => resolveVars('var(--a)', { '--a': 'var(--b)', '--b': 'var(--a)' }), /cycle/);
  assert.throws(() => resolveVars('var(--a)', { '--a': 'var(--a)' }), /cycle/);
  assert.throws(() => resolveVars('var(--nope)', {}), /undefined/);
});

test('a value with no var() is returned as it is', () => {
  fc.assert(fc.property(leaf, (v) => assert.equal(resolveVars(v, {}), v)));
});

const hue = fc.integer({ min: 0, max: 359 });
test('a theme block overrides :root for what it sets and inherits the rest', () => {
  fc.assert(fc.property(hue, hue, hue, (a, b, c) => {
    const css = `:root { --x: hsl(${a} 50% 50%); --y: hsl(${b} 50% 50%); }
      :root[data-theme="dark"] { --x: hsl(${c} 50% 50%); }
      @media (min-width: 1px) { :root[data-theme="kiroween"] { --y: red; } }`;
    const light = rawTokens(css, 'light');
    const dark = rawTokens(css, 'dark');
    const kiro = rawTokens(css, 'kiroween');
    assert.equal(light['--x'], `hsl(${a} 50% 50%)`);
    assert.equal(dark['--x'], `hsl(${c} 50% 50%)`);
    assert.equal(dark['--y'], `hsl(${b} 50% 50%)`);
    assert.equal(kiro['--x'], `hsl(${a} 50% 50%)`);
    assert.equal(kiro['--y'], `hsl(${b} 50% 50%)`, 'a rule inside an unrelated @media is not the theme block');
  }));
});

test('tokens are resolved through var() and non-colours are skipped', () => {
  const css = '/* c */ :root { --a: #102030; --b: var(--a); --font: "A, B"; --sp: 1rem; --c: var(--missing, #fff); }';
  const t = themeColors(css, 'light');
  assert.deepEqual(Object.keys(t).sort(), ['--a', '--b', '--c']);
  assert.deepEqual(t['--b'], parseColor('#102030'));
  assert.deepEqual(t['--c'], parseColor('#fff'));
});

test('comments, strings with braces and semicolons do not break the reader', () => {
  const css = ':root { --a: #111; /* --a: #999; */ --u: url("data:x;y{z}"); --b: #222; }';
  const t = rawTokens(css, 'light');
  assert.equal(t['--a'], '#111');
  assert.equal(t['--b'], '#222');
  assert.ok(parseRules(css).length === 1);
});

test('style.css: the dark @media block equals :root[data-theme="dark"]', () => {
  const css = readStyle();
  const media = mediaDarkTokens(css);
  const dark = Object.fromEntries(parseRules(css).filter((r) => r.selector === ':root[data-theme="dark"]').flatMap((r) => Object.entries(r.decls)));
  assert.ok(Object.keys(media).length > 10);
  assert.deepEqual(media, dark);
});

test('style.css: the three themes differ', () => {
  const css = readStyle();
  const [l, d, k] = ['light', 'dark', 'kiroween'].map((t) => rawTokens(css, t)['--color-bg']);
  assert.equal(new Set([l, d, k]).size, 3);
});
