// Pure helpers for the theme-contrast spec: read the colour tokens of each theme out of
// style.css and compute WCAG 2.1 contrast. No DOM, no dependencies.
import fs from 'node:fs';
import path from 'node:path';

export const STYLE_PATH = path.join(import.meta.dirname, '../Web/frontend/style/style.css');
export const THEMES = ['light', 'dark', 'kiroween'];

// WCAG 2.1 thresholds
export const TEXT_MIN = 4.5;   // normal text
export const LARGE_MIN = 3;    // large text, and non-text UI (dots, chart lines, focus rings)

export const readStyle = () => fs.readFileSync(STYLE_PATH, 'utf8');

// ---------- CSS reading ----------

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

// Split on a character that is not inside parentheses or quotes.
function splitTop(text, ch) {
  const out = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    if (c === ch && depth === 0 && !quote) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

// All rules as { selector, media, decls }. At-rules with a block (@media) are entered, others skipped.
export function parseRules(css, media = '') {
  const text = stripComments(css);
  const rules = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    let depth = 1;
    let j = open + 1;
    let quote = '';
    while (j < text.length && depth > 0) {
      const c = text[j];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      j += 1;
    }
    const head = text.slice(i, open).trim().replace(/^[\s;}]+/, '');
    const body = text.slice(open + 1, j - 1);
    if (head.startsWith('@media')) rules.push(...parseRules(body, head));
    else if (!head.startsWith('@')) rules.push({ selector: head, media, decls: parseDecls(body) });
    i = j;
  }
  return rules;
}

function parseDecls(body) {
  const decls = {};
  for (const part of splitTop(body, ';')) {
    const k = part.indexOf(':');
    if (k === -1) continue;
    const name = part.slice(0, k).trim();
    if (name.startsWith('--')) decls[name] = part.slice(k + 1).trim();
  }
  return decls;
}

// The rule that defines a theme's tokens. light = :root; dark = :root[data-theme="dark"];
// kiroween = :root[data-theme="kiroween"]. A theme block overrides :root for the tokens it names.
const THEME_SELECTOR = { light: null, dark: ':root[data-theme="dark"]', kiroween: ':root[data-theme="kiroween"]' };
export const DARK_MEDIA_SELECTOR = ':root:not([data-theme="light"])';

export function rawTokens(css, theme) {
  const rules = parseRules(css);
  const merged = {};
  for (const r of rules) if (r.selector === ':root' && !r.media) Object.assign(merged, r.decls);
  const sel = THEME_SELECTOR[theme];
  if (sel) for (const r of rules) if (r.selector === sel && !r.media) Object.assign(merged, r.decls);
  return merged;
}

// The tokens the dark @media block sets (used when the OS is dark and no theme is chosen).
export function mediaDarkTokens(css) {
  const out = {};
  for (const r of parseRules(css)) if (r.selector === DARK_MEDIA_SELECTOR && /prefers-color-scheme:\s*dark/.test(r.media)) Object.assign(out, r.decls);
  return out;
}

// Replace var(--x) and var(--x, fallback) until none is left. Throws on a cycle or a missing name.
export function resolveVars(value, tokens, seen = []) {
  let out = value;
  for (let guard = 0; guard < 50; guard += 1) {
    const at = out.indexOf('var(');
    if (at === -1) return out;
    let depth = 0;
    let end = at + 3;
    for (; end < out.length; end += 1) {
      if (out[end] === '(') depth += 1;
      else if (out[end] === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const inner = out.slice(at + 4, end);
    const parts = splitTop(inner, ',');
    const name = parts[0].trim();
    const fallback = parts.length > 1 ? parts.slice(1).join(',').trim() : null;
    let repl;
    if (name in tokens && !seen.includes(name)) repl = resolveVars(tokens[name], tokens, [...seen, name]);
    else if (fallback !== null) repl = resolveVars(fallback, tokens, seen);
    else throw new Error(seen.includes(name) ? `var() cycle at ${name}` : `undefined token ${name}`);
    out = out.slice(0, at) + repl + out.slice(end + 1);
  }
  throw new Error('too many var() levels');
}

export function themeColors(css, theme) {
  const raw = rawTokens(css, theme);
  const out = {};
  for (const name of Object.keys(raw)) {
    let v;
    try { v = resolveVars(raw[name], raw); } catch { continue; }
    try { out[name] = parseColor(v); } catch { /* not a colour (font, space, shadow) */ }
  }
  return out;
}

// ---------- colour parsing ----------

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function num(tok, scale = 1) {
  const t = tok.trim();
  if (t === 'none') return 0;
  if (t.endsWith('%')) return (parseFloat(t) / 100) * scale;
  return parseFloat(t);
}

function hueDeg(tok) {
  const t = tok.trim();
  let v = parseFloat(t);
  if (t.endsWith('turn')) v *= 360;
  else if (t.endsWith('rad')) v = (v * 180) / Math.PI;
  else if (t.endsWith('grad')) v *= 0.9;
  return ((v % 360) + 360) % 360;
}

function args(text) {
  const inner = text.slice(text.indexOf('(') + 1, text.lastIndexOf(')'));
  const [main, alpha] = inner.split('/');
  const list = main.includes(',') ? main.split(',') : main.trim().split(/\s+/);
  const a = alpha !== undefined ? num(alpha) : list.length === 4 ? num(list[3]) : 1;
  return { list: list.map((s) => s.trim()), a: clamp(a, 0, 1) };
}

export function hslToRgb(h, s, l) {
  // h in degrees, s and l in 0..1
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function oklabToLinear(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

export function oklchToRgb(L, C, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  return oklabToLinear(L, C * Math.cos(h), C * Math.sin(h)).map((c) => fromLinear(clamp(c, 0, 1)) * 255);
}

// Returns { r, g, b, a } with r, g, b rounded to 0..255 the way a browser paints them.
export function parseColor(text) {
  const t = String(text).trim().toLowerCase();
  let rgb;
  let alpha = 1;
  let m;
  if ((m = /^#([0-9a-f]{3,8})$/.exec(t))) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new Error(`bad hex ${text}`);
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (h.length === 8) alpha = parseInt(h.slice(6, 8), 16) / 255;
  } else if (/^rgba?\(/.test(t)) {
    const { list, a } = args(t);
    if (list.length < 3) throw new Error(`bad rgb ${text}`);
    rgb = list.slice(0, 3).map((x) => num(x, 255));
    alpha = a;
  } else if (/^hsla?\(/.test(t)) {
    const { list, a } = args(t);
    if (list.length < 3) throw new Error(`bad hsl ${text}`);
    rgb = hslToRgb(hueDeg(list[0]), clamp(num(list[1], 1), 0, 1), clamp(num(list[2], 1), 0, 1));
    alpha = a;
  } else if (/^oklch\(/.test(t)) {
    const { list, a } = args(t);
    if (list.length < 3) throw new Error(`bad oklch ${text}`);
    rgb = oklchToRgb(clamp(num(list[0], 1), 0, 1), Math.max(0, num(list[1], 0.4)), hueDeg(list[2]));
    alpha = a;
  } else throw new Error(`unsupported colour ${text}`);
  const [r, g, b] = rgb.map((c) => Math.round(clamp(c, 0, 255)));
  return { r, g, b, a: alpha };
}

// Paint a colour with alpha over an opaque backdrop.
export function over(fg, bg) {
  const mix = (f, b) => Math.round(f * fg.a + b * (1 - fg.a));
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: 1 };
}

// ---------- contrast ----------

export function relativeLuminance({ r, g, b }) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Distance between two colours in OKLab, times 100. About 2 is a just-noticeable difference.
export function colourDistance(c1, c2) {
  const lab = ({ r, g, b }) => {
    const [lr, lg, lb] = [r, g, b].map((v) => toLinear(v / 255));
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  };
  const [a, b] = [lab(c1), lab(c2)];
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// ---------- the pairs the UI uses ----------
// kind: 'text' needs TEXT_MIN, 'large' and 'ui' need LARGE_MIN. `use` names where the CSS pairs them.
const SURFACES = ['--color-bg', '--color-surface', '--color-bg-alt'];
export const PAIRS = [
  ...SURFACES.flatMap((s) => [
    { fg: '--color-text', bg: s, kind: 'text', use: 'body text' },
    { fg: '--color-text-muted', bg: s, kind: 'text', use: 'muted text (hints, meta, labels)' },
    { fg: '--color-accent-text', bg: s, kind: 'text', use: 'links and accent text' },
  ]),
  { fg: '--color-ok', bg: '--color-surface', kind: 'text', use: 'status pill, KPI delta, uptime percent' },
  { fg: '--color-danger', bg: '--color-surface', kind: 'text', use: 'field error, KPI delta, danger cells' },
  { fg: '--color-danger', bg: '--color-danger-bg', kind: 'text', use: 'remove button on hover' },
  { fg: '--color-warn', bg: '--color-surface', kind: 'large', use: 'KPI value in warn state (large text)' },
  { fg: '--color-on-accent', bg: '--color-accent', kind: 'text', use: 'primary button, avatar, selection' },
  { fg: '--color-bg', bg: '--color-accent-text', kind: 'text', use: 'primary button on hover' },
  { fg: '--color-bg', bg: '--color-danger', kind: 'text', use: 'danger button, error toast' },
  { fg: '--color-bg', bg: '--color-text', kind: 'text', use: 'toast' },
  { fg: '--color-ok', bg: '--color-surface', kind: 'ui', use: 'status dot, uptime slot' },
  { fg: '--color-warn', bg: '--color-surface', kind: 'ui', use: 'warn dot, card edge, uptime slot' },
  { fg: '--color-danger', bg: '--color-surface', kind: 'ui', use: 'danger dot, card edge, uptime slot' },
  { fg: '--color-accent', bg: '--color-surface', kind: 'ui', use: 'focus ring on a card' },
  { fg: '--color-accent', bg: '--color-bg', kind: 'ui', use: 'focus ring on the page' },
  ...['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((c) => ({ fg: `--chart-${c}`, bg: '--color-surface', kind: 'ui', use: `chart colour ${c} on the card` })),
];

export const CHART_TOKENS = ['--chart-c1', '--chart-c2', '--chart-c3', '--chart-c4', '--chart-c5', '--chart-c6'];

export const thresholdOf = (kind) => (kind === 'text' ? TEXT_MIN : LARGE_MIN);

export function pairRatios(css, theme) {
  const colors = themeColors(css, theme);
  return PAIRS.map((p) => {
    if (!colors[p.fg] || !colors[p.bg]) throw new Error(`${theme}: ${p.fg} or ${p.bg} is not defined`);
    return { ...p, theme, ratio: contrastRatio(colors[p.fg], colors[p.bg]), min: thresholdOf(p.kind) };
  });
}

// Every pair of a theme that is below its threshold.
export function failures(css, theme) {
  return pairRatios(css, theme).filter((p) => p.ratio < p.min);
}
