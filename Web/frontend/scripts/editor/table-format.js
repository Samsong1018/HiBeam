// ============================================================
// TABLE NUMBER FORMATS
// Pure functions, no DOM: how a table column's numbers are printed.
// A column format is { column, kind, symbol?, decimals? }, kept in a
// table widget's config.columnFormats. A column with no format, or a
// value that isn't a number, prints exactly as it did before this
// module existed (formatCellValue). Covered by tests/table-format*.
// ============================================================
import { formatCellValue } from './data.js';

export const COLUMN_FORMAT_KINDS = ['number', 'currency', 'percent', 'fixed'];
export const MAX_COLUMN_FORMATS = 50;
export const MAX_COLUMN_NAME = 120;
export const MAX_SYMBOL = 8;
export const MAX_DECIMALS = 6;
export const DEFAULT_SYMBOL = '$';

// "number" has no entry: it shows the value's own decimals, up to MAX_DECIMALS
const DEFAULT_DECIMALS = { currency: 2, percent: 1, fixed: 2 };

const PLAIN_DECIMAL = /^\s*-?\d+(\.\d+)?\s*$/;
// A double keeps about 15 significant digits. A longer string (an id, a huge balance)
// would print with wrong trailing digits, so it shows as it came.
const MAX_SIGNIFICANT_DIGITS = 15;
// control and bidi-override characters have no place in a currency symbol
const SYMBOL_STRIP = /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A finite number, or a string holding a plain decimal ("3241.88"). Anything
 * else is null. Stricter than toNumber() in data.js on purpose: that one strips
 * $ , % for aggregation, but a cell like "5%" or "12,34" should show as it came.
 */
export function parseNumeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !PLAIN_DECIMAL.test(value)) return null;
  if (value.replace(/\D/g, '').replace(/^0+/, '').length > MAX_SIGNIFICANT_DIGITS) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function cleanSymbol(text) {
  return Array.from(text.replace(SYMBOL_STRIP, '')).slice(0, MAX_SYMBOL).join('');
}

/**
 * Clean whatever the server (or MCP, or an import) sent as columnFormats.
 * Total, idempotent, never mutates. One entry per column (the last wins),
 * known kinds only, decimals 0-6 (an out-of-range value is dropped, so the
 * kind's default applies), symbol only on currency.
 */
export function normalizeColumnFormats(raw) {
  if (!Array.isArray(raw)) return [];
  const byColumn = new Map();
  for (const entry of raw) {
    if (!isPlainObject(entry)) continue;
    const { column, kind } = entry;
    if (typeof column !== 'string' || column === '' || column.length > MAX_COLUMN_NAME) continue;
    if (!COLUMN_FORMAT_KINDS.includes(kind)) continue;
    const out = { column, kind };
    if (kind === 'currency') out.symbol = typeof entry.symbol === 'string' ? cleanSymbol(entry.symbol) : DEFAULT_SYMBOL;
    if (Number.isInteger(entry.decimals) && entry.decimals >= 0 && entry.decimals <= MAX_DECIMALS) out.decimals = entry.decimals;
    byColumn.delete(column); // the last entry for a column wins
    byColumn.set(column, out);
  }
  return [...byColumn.values()].slice(0, MAX_COLUMN_FORMATS);
}

/**
 * The list after setting one column's format (format = null removes it).
 * Pure, so the inspector and the tests share it. Other columns' entries are
 * kept, including ones for columns that aren't on screen right now.
 */
export function setColumnFormat(columnFormats, column, format) {
  const rest = normalizeColumnFormats(columnFormats).filter((f) => f.column !== column);
  return format ? normalizeColumnFormats([...rest, { ...format, column }]) : rest;
}

/** (column) => its format, or null. Safe on anything: it normalizes first. */
export function formatLookup(columnFormats) {
  const byColumn = new Map(normalizeColumnFormats(columnFormats).map((f) => [f.column, f]));
  return (column) => byColumn.get(column) ?? null;
}

function digitsOf(format) {
  const d = format.decimals;
  if (Number.isInteger(d)) return { min: d, max: d };
  if (format.kind === 'number') return { min: 0, max: MAX_DECIMALS };
  const fixed = DEFAULT_DECIMALS[format.kind] ?? 2;
  return { min: fixed, max: fixed };
}

/**
 * Text for a finite number. The value is rounded once, to the chosen
 * decimals; a value that rounds to zero loses its minus sign. Large values
 * are never shortened (no "1.2M"): a table shows exact figures.
 */
export function formatNumeric(n, format, locale) {
  const { min, max } = digitsOf(format);
  const abs = Math.abs(n);
  const grouped = format.kind !== 'fixed';
  const body = new Intl.NumberFormat(locale, {
    minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: grouped,
  }).format(abs);
  // same rounding as the text above (latin digits, so the check works in any locale)
  const roundsToZero = !/[1-9]/.test(new Intl.NumberFormat('en-US', {
    minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: false,
  }).format(abs));
  const sign = n < 0 && !roundsToZero ? '-' : '';
  if (format.kind === 'currency') return `${sign}${format.symbol ?? DEFAULT_SYMBOL}${body}`;
  if (format.kind === 'percent') return `${sign}${body}%`;
  return `${sign}${body}`;
}

/**
 * Display text for a table cell: { text, raw }, the same shape formatCellValue
 * returns. raw is set when the text differs from the source value, so the cell
 * can keep the original as a tooltip. With no format, or a value that isn't
 * numeric, this is exactly formatCellValue(value, now). It never throws.
 */
export function formatTableCell(value, format, { locale, now } = {}) {
  const n = format ? parseNumeric(value) : null;
  if (n === null) return formatCellValue(value, now);
  try {
    const text = formatNumeric(n, format, locale);
    const original = String(value);
    return { text, raw: text === original ? null : original };
  } catch {
    return formatCellValue(value, now); // e.g. a locale the runtime rejects
  }
}
