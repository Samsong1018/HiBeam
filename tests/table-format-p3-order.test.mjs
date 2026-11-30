// Feature: table-number-formats, Property 3: Order is preserved
// **Validates: Requirements 5.1, 5.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { formatNumeric, formatTableCell, normalizeColumnFormats } from '../Web/frontend/scripts/editor/table-format.js';

const NOW = new Date('2026-11-26T12:00:00Z');
const OPTS = { locale: 'en-US', now: NOW };

// symbols never contain digits, '.', ',', '-' or '%', so the read-back can strip them safely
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

const finite = fc.oneof(
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -1000, max: 1000, noNaN: true }),
  fc.integer({ min: -100000, max: 100000 }),
  fc.constantFrom(0, -0, 9.995, -9.995, 0.005, -0.005, 0.0004, -0.0004),
);

function read(text, f) {
  const neg = text.startsWith('-');
  let rest = neg ? text.slice(1) : text;
  if (f.kind === 'currency' && rest.startsWith(f.symbol)) rest = rest.slice(f.symbol.length);
  if (f.kind === 'percent') rest = rest.replace(/%$/, '');
  const n = Number(rest.replace(/,/g, ''));
  return neg ? -n : n;
}

test('Property 3a: a <= b gives read(format(a)) <= read(format(b))', () => {
  fc.assert(fc.property(finite, finite, format, (x, y, f) => {
    const [a, b] = x <= y ? [x, y] : [y, x];
    const ra = read(formatNumeric(a, f, 'en-US'), f);
    const rb = read(formatNumeric(b, f, 'en-US'), f);
    assert.ok(!Number.isNaN(ra) && !Number.isNaN(rb), 'read-back must be a number');
    assert.ok(ra <= rb, `${a} -> ${ra}, ${b} -> ${rb}`);
  }));
});

test('Property 3b: a mapped array keeps its length and index order', () => {
  fc.assert(fc.property(fc.array(finite, { maxLength: 30 }), format, (values, f) => {
    const texts = values.map((v) => formatTableCell(v, f, OPTS).text);
    assert.equal(texts.length, values.length);
    texts.forEach((t, i) => assert.equal(t, formatNumeric(values[i], f, 'en-US')));
    const sorted = [...values].sort((p, q) => p - q);
    const reads = sorted.map((v) => read(formatTableCell(v, f, OPTS).text, f));
    for (let i = 1; i < reads.length; i++) assert.ok(reads[i - 1] <= reads[i]);
  }));
});
