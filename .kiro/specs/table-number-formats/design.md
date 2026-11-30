# Design Document

## Overview

A table cell is text built by `cell()` in `widget-render.js`, which calls `formatCellValue` (shortens ISO date-times). This feature adds one pure module, `table-format.js`, that decides the text for a number given a column's format. `cell()` asks it first and falls back to today's `formatCellValue` when there is no format or the value isn't numeric. Because the editor, the owner viewer, the public viewer and the PNG/PDF export all draw tables through `renderWidget`, one change covers all of them. Export is a screenshot of that DOM, so it matches by construction.

```
widget.config.columnFormats ──▶ formatLookup() ──▶ per-column format
row[column] ──▶ formatTableCell(value, format) ──▶ { text, raw }  ──▶ <td title=raw>text</td>
                    └── no format / not numeric ──▶ formatCellValue(value)   (today's path)
```

No server change: the dashboard validator already passes `config` through, and the setting is just more JSON in the definition. No route, query or stored column is added.

## Data model

A table widget's config gains one key:

```json
"columnFormats": [
  { "column": "Balance ($)", "kind": "currency", "symbol": "$", "decimals": 2 },
  { "column": "APR (%)", "kind": "percent", "decimals": 1 }
]
```

An array of entries, not an object keyed by column name. A column called `__proto__` or `constructor` is then just a string value, and the order is stable.

| Field | Rules |
|---|---|
| `column` | non-empty string, at most 120 characters (the same cap bindings use) |
| `kind` | `number`, `currency`, `percent`, `fixed` |
| `symbol` | `currency` only, at most 8 characters, default `$`. Dropped for other kinds |
| `decimals` | integer 0 to 6. Absent means the kind's default (below) |

Defaults when `decimals` is absent: `currency` 2, `percent` 1, `fixed` 2, `number` auto (the value's own decimals, up to 6, no trailing zeros).

## Components

### `Web/frontend/scripts/editor/table-format.js` (new, pure, no DOM)
- `COLUMN_FORMAT_KINDS = ['number', 'currency', 'percent', 'fixed']`, `MAX_COLUMN_FORMATS = 50`, `MAX_SYMBOL = 8`, `MAX_DECIMALS = 6`.
- `normalizeColumnFormats(raw)` returns a clean array. It never throws and never mutates. It drops bad entries, keeps the last entry per column, caps the list, and clamps or drops `decimals` and `symbol`. Running it twice gives the same result.
- `parseNumeric(value)` returns a finite number or `null`. Accepts a finite number, or a string that matches `^\s*-?\d+(\.\d+)?\s*$`. Everything else is `null`. It is stricter than `toNumber` in `data.js` on purpose: `toNumber` strips `$`, `,` and `%` for aggregation, and a cell like `"12,34"` or `"5%"` should show as it came, not be reinterpreted.
- `formatNumeric(n, format, locale)` returns the text for a finite number (rules below).
- `formatTableCell(value, format, { locale, now })` returns `{ text, raw }`, the same shape `formatCellValue` returns. With no format, or a non-numeric value, it returns exactly `formatCellValue(value, now)`. With a numeric value, `text` is the formatted number and `raw` is the original value as a string (for the tooltip), or `null` when the text equals the original.
- `formatLookup(columnFormats)` returns `(column) => format | null`, built over a `Map`.
- `setColumnFormat(columnFormats, column, format)` returns the list with one column's entry set or (for `null`) removed, keeping every other entry. The inspector uses it.

### Formatting rules (`formatNumeric`)
1. Round to the decimals once, then format that rounded number. Decimals come from the format or the kind's default.
2. `currency`: `sign + symbol + grouped(abs)`. `percent`: `sign + grouped(abs) + '%'`. `number`: `sign + grouped(abs)`. `fixed`: `sign + abs` with exactly `d` decimals and grouping off.
3. Every kind uses one `Intl.NumberFormat(locale, { minimumFractionDigits, maximumFractionDigits, useGrouping })` on the absolute value, with grouping on for all kinds except `fixed`. For `number` with no decimals set, min is 0 and max is 6. Using one rounding routine for every kind keeps them consistent.
4. The sign is `-` only when the rounded value is not zero, so `-0.001` at 2 decimals prints `0.00`.
5. The locale argument defaults to `undefined`, which is what `formatNumber` in `data.js` uses, so tables and KPIs on one board agree. Tests pass `en-US`.
6. `formatTableCell` catches anything the runtime throws (for example a locale it rejects) and falls back to the as-is path, so totality holds.

### `widget-render.js`
`renderTable` builds `const formatFor = formatLookup(widget.config.columnFormats)` once, and passes it to `cell(row, column, formatFor(column))`. `cell` calls `formatTableCell`, keeps the existing tone logic untouched, and adds a class `is-num` to a cell and its header when a format is set for that column. Text and tooltip still go through `h()`.

### `model.js`
In `normalizeWidget`, a table's `columnFormats` goes through `normalizeColumnFormats`. For every other type the key is deleted if present.

### `widget-types.js`
`table.defaults` gains `columnFormats: []`.

### `inspector.js`
A "Number format" group sits under "Columns" in the table's Data section. It lists only columns whose registry type is `number`. Each row has a kind select (None, Number, Currency, Percent, Fixed decimals). Currency adds a symbol input and every kind except None adds a decimals select (Auto for Number, 0 to 6). A change calls `patch({ columnFormats })` with the new array, built from the current setting so that entries for columns not shown here are kept.

### `style/style.css`
`.widget-table .is-num { text-align: right; font-variant-numeric: tabular-nums; }`. No colours, so it works in light, dark and Kiroween.

### `APP2/dashboard.template.json`
The Accounts widget gets `Balance ($)` as currency. The Debts widget gets `Balance ($)` and `Min Payment ($/mo)` as currency and `APR (%)` as percent. Nothing in `Web/` refers to these names.

### `.kiro/steering/mcp.md`
One line under Rules: format money and rate columns in tables with `columnFormats`.

## Correctness properties

Each property is one `fast-check` test file written by the `pbt-writer` agent.

**Property 1: Unset is the identity.** For any value, `formatTableCell(value, null, opts)` deep-equals `formatCellValue(value, now)`, and so does a lookup built from formats for other columns. _Validates 3.1, 3.2._

**Property 2: Totality, and non-numeric values pass through.** For any value (including `NaN`, `Infinity`, `null`, `undefined`, objects, arrays, booleans, empty and odd strings) and any normalized format, `formatTableCell` returns `{ text, raw }` without throwing. `text` is a string whenever the value is numeric and a format applies; otherwise it is whatever `formatCellValue` returns, which can be a non-string value passed through. When `parseNumeric(value)` is `null`, the result deep-equals `formatCellValue(value, now)`. _Validates 4.1, 4.2._

**Property 3: Order is preserved.** For any finite `a <= b` and any format, reading the number back out of the formatted texts gives `read(a) <= read(b)`. A mapped array of numbers keeps its row order. _Validates 5.1, 5.2._

**Property 4: Faithful digits.** For any finite number `n` below 1e15 in size and any format, the number read back from `formatNumeric(n, format, 'en-US')` is within half a unit of the last shown decimal of `n`. `percent` is not scaled. The text contains no `-0` zero. `fixed` has exactly `d` decimals. `currency` starts with the sign, then the symbol. _Validates 2.1 to 2.6._

**Property 5: Normalization is total, idempotent and bounded.** For arbitrary input (non-arrays, entries of any shape, duplicate and over-long columns, `__proto__` as a column name), `normalizeColumnFormats` never throws, never mutates its input, returns at most 50 entries with unique columns, only known kinds, `decimals` in 0 to 6 and `symbol` at most 8 characters, and `normalizeColumnFormats(normalizeColumnFormats(x))` deep-equals `normalizeColumnFormats(x)`. _Validates 1.2 to 1.6._

Property tests live in `tests/table-format-p1-identity.test.mjs`, `p2-totality`, `p3-order`, `p4-digits` and `p5-normalize`. Unit tests (`tests/table-format.test.mjs`) cover fixed examples per kind, negatives, zero, carry rounding (`9.995`), `model.js` keeping and dropping the setting, the APP2 template against `normalizeDashboard` and the real backend validator, and `formatLookup` behaviour.

## What is deliberately not here
- No sorting. The tables don't sort today, so property 3 is about order of values and rows, not a sort control.
- No server change and no new stored data (9.3).
- No generator change. Generate does not pick formats, which keeps its determinism properties and the bundled power untouched. If `tests/power-bundle.test.mjs` reports a stale bundle after the change, run `npm run build:power`.
