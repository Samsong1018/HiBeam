// Feature: app2-monthly-import, Property 19: The report month is the last row's month, and only a real month name has a month number
// **Validates: Requirements 2.1**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, MonthNumber } from '../APP2/import/report.mjs';

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const spelled = fc.tuple(fc.integer({ min: 0, max: 11 }), fc.integer({ min: 3, max: 9 }), fc.constantFrom('', ' ', '  '), fc.constantFrom('', ' 2026', '-26')).chain(([i, n, pad, tail]) =>
  fc.constantFrom((s) => s, (s) => s.toUpperCase(), (s) => s.toLowerCase()).map((fn) => ({ i, text: `${pad}${fn(FULL[i].slice(0, Math.min(n, FULL[i].length)))}${tail}${pad}` })));

test('real month spellings (case, padding, abbreviations, a trailing year) give their month number', () => {
  fc.assert(fc.property(spelled, ({ i, text }) => assert.equal(MonthNumber(text), i + 1, text)));
});

test('words that only begin like a month, and short or empty text, are not months', () => {
  for (const text of ['Novelty', 'Marvelous', 'Junk', 'Mayhem', 'Decimal', 'Octagon', 'Ma', 'Q4', '', '   ', '12', 'Week 3', 'Sepsis']) assert.equal(MonthNumber(text), null, text);
  assert.equal(MonthNumber('Sept'), 9);
});

test('the report month is the last Monthly Spending row, trimmed and cut at 20 characters', () => {
  fc.assert(fc.property(fc.array(fc.stringMatching(/^[A-Za-z0-9 ]{0,30}$/), { minLength: 1, maxLength: 6 }), (months) => {
    const rows = months.map((Month) => ({ Month, 'Spending ($)': 1 }));
    const want = months.at(-1).trim().slice(0, 20) || 'This month';
    assert.equal(BuildReport({ 'Monthly Spending': rows }, { year: 2026 }).month, want);
  }));
});

test('across a year boundary: December then January reports January, with the previous month named', () => {
  const r = BuildReport({ 'Monthly Spending': [{ Month: 'December', 'Spending ($)': 100 }, { Month: 'January', 'Spending ($)': 160 }] }, { year: 2027 });
  assert.equal(r.month, 'January');
  assert.equal(r.monthNumber, 1);
  assert.equal(r.year, 2027);
  assert.match(r.caption, /^Total spending was \$60 higher than December\.$/);
});
