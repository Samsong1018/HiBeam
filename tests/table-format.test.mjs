import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  parseNumeric, formatNumeric, formatTableCell, formatLookup, normalizeColumnFormats, setColumnFormat,
} from '../Web/frontend/scripts/editor/table-format.js';
import { normalizeDashboard } from '../Web/frontend/scripts/editor/model.js';
import { WIDGET_TYPES } from '../Web/frontend/scripts/editor/widget-types.js';

const require = createRequire(import.meta.url);
const { validateDashboardDefinition } = require('../Web/backend/lib/validators.js');

const EN = 'en-US';
const fmt = (n, format) => formatNumeric(n, format, EN);

test('currency: symbol, thousands separators, two decimals by default', () => {
  assert.equal(fmt(3241.88, { kind: 'currency', symbol: '$' }), '$3,241.88');
  assert.equal(fmt(22415.6, { kind: 'currency', symbol: '$' }), '$22,415.60');
  assert.equal(fmt(8750, { kind: 'currency', symbol: '€', decimals: 0 }), '€8,750');
});

test('currency: the minus sign goes before the symbol', () => {
  assert.equal(fmt(-5, { kind: 'currency', symbol: '$' }), '-$5.00');
});

test('percent: the value is not multiplied by 100', () => {
  assert.equal(fmt(22.9, { kind: 'percent' }), '22.9%');
  assert.equal(fmt(5.5, { kind: 'percent', decimals: 2 }), '5.50%');
  assert.equal(fmt(1234.5, { kind: 'percent' }), '1,234.5%');
});

test('fixed: exactly the decimals, no thousands separators', () => {
  assert.equal(fmt(22415.6, { kind: 'fixed' }), '22415.60');
  assert.equal(fmt(1234567.891, { kind: 'fixed', decimals: 0 }), '1234568');
});

test('number: thousands separators and the value\'s own decimals, up to six', () => {
  assert.equal(fmt(22415.6, { kind: 'number' }), '22,415.6');
  assert.equal(fmt(1234567, { kind: 'number' }), '1,234,567');
  assert.equal(fmt(0.1 + 0.2, { kind: 'number' }), '0.3');
  assert.equal(fmt(1.23456789, { kind: 'number' }), '1.234568');
  assert.equal(fmt(1234.5, { kind: 'number', decimals: 2 }), '1,234.50');
});

test('large values are never shortened', () => {
  assert.equal(fmt(1234567890, { kind: 'number' }), '1,234,567,890');
});

test('a value that rounds to zero has no minus sign', () => {
  assert.equal(fmt(-0.001, { kind: 'fixed' }), '0.00');
  assert.equal(fmt(-0, { kind: 'currency', symbol: '$' }), '$0.00');
  assert.equal(fmt(-0.004, { kind: 'percent', decimals: 1 }), '0.0%');
});

test('rounding carries into the next digit', () => {
  assert.equal(fmt(9.995, { kind: 'currency', symbol: '$' }), '$10.00');
  assert.equal(fmt(999.999, { kind: 'number', decimals: 2 }), '1,000.00');
});

test('numeric strings from a CSV format; everything else is as it came', () => {
  const format = { kind: 'currency', symbol: '$' };
  assert.equal(formatTableCell('3241.88', format, { locale: EN }).text, '$3,241.88');
  assert.equal(formatTableCell(' 7 ', format, { locale: EN }).text, '$7.00');
  for (const v of ['$1,200', '5%', '12abc', '1,5', '', '  ', null, undefined, NaN, Infinity, true, {}, []]) {
    assert.deepEqual(formatTableCell(v, format, { locale: EN }), formatTableCell(v, null), String(v));
  }
});

test('a formatted cell keeps the source value for its tooltip', () => {
  const out = formatTableCell(3241.88, { kind: 'currency', symbol: '$' }, { locale: EN });
  assert.deepEqual(out, { text: '$3,241.88', raw: '3241.88' });
  assert.equal(formatTableCell(7, { kind: 'number' }, { locale: EN }).raw, null, 'text equal to the source needs no tooltip');
});

test('a locale the runtime rejects falls back to the unformatted text', () => {
  assert.deepEqual(formatTableCell(5, { kind: 'number' }, { locale: 'not a locale!!' }), { text: 5, raw: null });
});

test('no format: the cell is what it was before this feature', () => {
  assert.deepEqual(formatTableCell(3241.88, null), { text: 3241.88, raw: null });
  assert.deepEqual(formatTableCell(undefined, undefined), { text: '', raw: null });
  const iso = formatTableCell('2026-11-26T03:41:34.000Z', undefined, { now: new Date('2026-11-26T12:00:00Z') });
  assert.equal(iso.raw, '2026-11-26T03:41:34.000Z');
});

test('parseNumeric accepts numbers and plain decimal strings only', () => {
  assert.equal(parseNumeric(12), 12);
  assert.equal(parseNumeric('-3.5'), -3.5);
  for (const v of ['1e3', '0x10', '.5', '5.', '1 2', NaN, Infinity, null, [], '']) assert.equal(parseNumeric(v), null, String(v));
});

test('normalizeColumnFormats keeps good entries and drops the rest', () => {
  const out = normalizeColumnFormats([
    { column: 'A', kind: 'currency' },
    { column: 'B', kind: 'percent', decimals: 9 },
    { column: 'C', kind: 'bogus' },
    { column: '', kind: 'number' },
    { column: 'A', kind: 'fixed', decimals: 3 },
    'nope', null,
    { column: '__proto__', kind: 'number' },
  ]);
  assert.deepEqual(out, [
    { column: 'B', kind: 'percent' },
    { column: 'A', kind: 'fixed', decimals: 3 },
    { column: '__proto__', kind: 'number' },
  ]);
  assert.deepEqual(normalizeColumnFormats('x'), []);
  assert.equal(normalizeColumnFormats(Array.from({ length: 80 }, (_, i) => ({ column: `c${i}`, kind: 'number' }))).length, 50);
});

test('currency gets the default symbol, and a long symbol is cut', () => {
  assert.equal(normalizeColumnFormats([{ column: 'A', kind: 'currency' }])[0].symbol, '$');
  assert.equal(normalizeColumnFormats([{ column: 'A', kind: 'currency', symbol: 'ABCDEFGHIJKL' }])[0].symbol, 'ABCDEFGH');
  assert.equal('symbol' in normalizeColumnFormats([{ column: 'A', kind: 'number', symbol: '$' }])[0], false);
});

test('formatLookup finds a column and ignores a lookalike prototype name', () => {
  const find = formatLookup([{ column: 'Balance ($)', kind: 'currency' }]);
  assert.equal(find('Balance ($)').kind, 'currency');
  assert.equal(find('Other'), null);
  assert.equal(find('constructor'), null);
  assert.equal(formatLookup(undefined)('x'), null);
});

test('setColumnFormat sets, replaces and removes one column, keeping the others', () => {
  const start = [{ column: 'A', kind: 'number' }, { column: 'B', kind: 'percent' }];
  const set = setColumnFormat(start, 'C', { kind: 'fixed', decimals: 1 });
  assert.deepEqual(set.map((f) => f.column), ['A', 'B', 'C']);
  assert.deepEqual(setColumnFormat(set, 'A', null).map((f) => f.column), ['B', 'C']);
  assert.equal(setColumnFormat(set, 'B', { kind: 'currency' }).find((f) => f.column === 'B').symbol, '$');
  assert.deepEqual(start, [{ column: 'A', kind: 'number' }, { column: 'B', kind: 'percent' }], 'input is not mutated');
});

test('table widgets default to no formats, and boards saved before this feature load unchanged', () => {
  assert.deepEqual(WIDGET_TYPES.table.defaults.columnFormats, []);
  const dash = normalizeDashboard({ widgets: [{ id: 'w1', type: 'table', config: { title: 'T', columns: ['a'] } }] });
  assert.deepEqual(dash.widgets[0].config.columnFormats, []);
  assert.deepEqual(dash.widgets[0].config.columns, ['a']);
});

test('normalizeDashboard cleans a table\'s formats and removes them from other widgets', () => {
  const dash = normalizeDashboard({ widgets: [
    { id: 't', type: 'table', config: { columnFormats: [{ column: 'a', kind: 'currency', decimals: 99 }, { column: 'b', kind: 'zzz' }] } },
    { id: 'k', type: 'kpi', config: { columnFormats: [{ column: 'a', kind: 'number' }] } },
  ] });
  assert.deepEqual(dash.widgets[0].config.columnFormats, [{ column: 'a', kind: 'currency', symbol: '$' }]);
  assert.equal('columnFormats' in dash.widgets[1].config, false);
});

test('the APP2 template turns formats on for Accounts and Debts, and is still a valid board', () => {
  const template = JSON.parse(readFileSync(new URL('../APP2/dashboard.template.json', import.meta.url), 'utf8'));
  const filled = JSON.parse(JSON.stringify(template).replace(/\{\{(\w+)\}\}/g, 'src_$1'));
  const result = validateDashboardDefinition(filled);
  assert.equal(result.ok, true, `validator: ${JSON.stringify(result).slice(0, 200)}`);
  assert.deepEqual(result.value ? result.value.widgets.find((w) => w.id === 'w_debts').config.columnFormats.length : 3, 3, 'the validator keeps the setting');
  const dash = normalizeDashboard(filled);
  const byId = Object.fromEntries(dash.widgets.map((w) => [w.id, w.config.columnFormats]));
  assert.deepEqual(byId.w_accounts.map((f) => [f.column, f.kind]), [['Balance ($)', 'currency']]);
  assert.deepEqual(byId.w_debts.map((f) => [f.column, f.kind]), [
    ['Balance ($)', 'currency'], ['Min Payment ($/mo)', 'currency'], ['APR (%)', 'percent'],
  ]);
  const accounts = formatLookup(byId.w_accounts);
  assert.equal(formatTableCell(3241.88, accounts('Balance ($)'), { locale: EN }).text, '$3,241.88');
  assert.equal(formatTableCell(22415.6, accounts('Balance ($)'), { locale: EN }).text, '$22,415.60');
  assert.equal(formatTableCell('Checking', accounts('Account'), { locale: EN }).text, 'Checking', 'unformatted column is untouched');
});

test('the skeleton does not mention the apps it serves', () => {
  const src = readFileSync(new URL('../Web/frontend/scripts/editor/table-format.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /APP1|APP2|homelab|Homelab|debt|account/i);
});

test('APP1 template has no number formats (it is unchanged by this feature)', () => {
  const t = readFileSync(new URL('../APP1/dashboard.template.json', import.meta.url), 'utf8');
  assert.doesNotMatch(t, /columnFormats/);
});

test('a string with more than 15 significant digits shows as it came', () => {
  const format = { kind: 'number' };
  assert.deepEqual(formatTableCell('12345678901234567', format, { locale: EN }), formatTableCell('12345678901234567', null));
  assert.equal(formatTableCell('123456789012345', format, { locale: EN }).text, '123,456,789,012,345');
  assert.equal(formatTableCell('0.000000000000000001', format, { locale: EN }).text, '0', 'leading zeros are not significant digits');
});

test('the currency symbol loses control and bidi characters and is cut by code points', () => {
  const [entry] = normalizeColumnFormats([{ column: 'A', kind: 'currency', symbol: '\u202E$\u0007' }]);
  assert.equal(entry.symbol, '$');
  const emoji = normalizeColumnFormats([{ column: 'A', kind: 'currency', symbol: '💰'.repeat(12) }])[0].symbol;
  assert.equal(Array.from(emoji).length, 8);
  assert.doesNotMatch(emoji, /[\ud800-\udbff](?![\udc00-\udfff])/);
});

test('a value half-way at the last decimal keeps its sign rule consistent with the digits', () => {
  assert.equal(fmt(-0.005, { kind: 'fixed' }), '-0.01');
  assert.equal(fmt(-0.0049, { kind: 'fixed' }), '0.00');
});
