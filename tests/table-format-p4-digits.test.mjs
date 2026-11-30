// Feature: table-number-formats, Property 4: Faithful digits
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { formatNumeric, normalizeColumnFormats } from '../Web/frontend/scripts/editor/table-format.js';

const DEFAULTS = { currency: 2, percent: 1, fixed: 2 };

// no digits, '.', ',', '-' or '%' in the symbol, so the read-back is unambiguous
const symbol = fc.oneof(
  fc.constantFrom('$', '€', '£', 'USD', 'kr', 'R$', ''),
  fc.string({ maxLength: 8 }).filter((s) => /^[^-\d.,%]*$/.test(s)),
);

const format = fc.record({
  column: fc.constant('c'),
  kind: fc.constantFrom('number', 'currency', 'percent', 'fixed'),
  symbol,
  decimals: fc.option(fc.integer({ min: 0, max: 6 }), { nil: undefined }),
}).map((f) => normalizeColumnFormats([f])[0]);

const num = fc.oneof(
  fc.double({ min: -1e15, max: 1e15, noNaN: true, maxExcluded: true, minExcluded: true }),
  fc.double({ min: -0.01, max: 0.01, noNaN: true }),
  fc.integer({ min: -1000000, max: 1000000 }),
  fc.constantFrom(0, -0, 9.995, -9.995, 0.005, -0.005, -0.0004, 999999.995, 1e14 + 0.5),
);

test('Property 4: printed digits are the value rounded to the chosen decimals', () => {
  fc.assert(fc.property(num, format, (n, f) => {
    const text = formatNumeric(n, f, 'en-US');
    const d = Number.isInteger(f.decimals) ? f.decimals : (DEFAULTS[f.kind] ?? 6); // number kind: auto, up to 6

    // split into sign, symbol, body, '%'
    const neg = text.startsWith('-');
    let rest = neg ? text.slice(1) : text;
    if (f.kind === 'currency') {
      assert.ok(rest.startsWith(f.symbol), `currency should start with sign then symbol: ${text}`);
      rest = rest.slice(f.symbol.length);
    }
    if (f.kind === 'percent') {
      assert.ok(rest.endsWith('%'), text);
      rest = rest.slice(0, -1);
    }
    assert.match(rest, /^[\d,]+(\.\d+)?$/, text);
    const shown = rest.includes('.') ? rest.split('.')[1].length : 0;
    assert.ok(shown <= d, `shows ${shown} decimals, limit ${d}: ${text}`);

    const read = (neg ? -1 : 1) * Number(rest.replace(/,/g, ''));
    // half a unit of the last decimal, plus a hair for binary doubles
    const tol = 0.5 * 10 ** -d + 1e-9 + Math.abs(n) * 2.3e-16;
    assert.ok(Math.abs(read - n) <= tol, `${n} -> ${text} (read ${read}, tol ${tol})`);

    // percent is not scaled: the read-back is compared to n itself above, and
    // non-percent kinds never print '%'
    if (f.kind !== 'percent') assert.ok(!text.includes('%'));

    // no negative zero
    if (read === 0) assert.ok(!text.includes('-'), `negative zero: ${text}`);
    assert.ok(!/-0(\.0*)?%?$/.test(text), text);

    if (f.kind === 'fixed') {
      assert.ok(!text.includes(','), text);
      assert.equal(shown, d, text);
    }
    if (f.kind === 'currency') {
      assert.ok(text.startsWith((read < 0 ? '-' : '') + f.symbol), text);
      assert.equal(shown, d, text);
    }
    if (f.kind === 'percent') assert.equal(shown, d, text);
    if (f.kind === 'number' && Number.isInteger(f.decimals)) assert.equal(shown, d, text);
    if (f.kind === 'number' && f.decimals === undefined) assert.ok(!text.endsWith('0') || !text.includes('.'), `trailing zero: ${text}`);
  }));
});
