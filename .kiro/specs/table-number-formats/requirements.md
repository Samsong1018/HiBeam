# Requirements Document

## Introduction

A table widget prints each cell as the source gave it. APP2's Accounts and Debts tables therefore show `3241.88` and `22415.6` next to KPIs that read `$3,393`. This feature adds a **per-column number format** to the table widget: currency (with a symbol), percent, fixed decimals, and a plain number with thousands separators.

It is a general skeleton feature in `Web/`. Any board can use it, and `Web/` knows nothing about APP2. APP2 only turns it on from `APP2/dashboard.template.json`.

Out of scope: formatting for chart axes, KPIs and gauges (they already have `prefix`, `suffix` and `decimals`), date formats, locale pickers, compact units like `60k`, per-cell conditional formats, and column sorting.

## Glossary

- **Column format**: `{ column, kind, symbol?, decimals? }`. It says how one table column's numbers are shown.
- **Kind**: one of `number`, `currency`, `percent`, `fixed`.
- **Numeric value**: a finite JS number, or a string that is a plain decimal (`-12`, `3241.88`, ` 7 `). Nothing else counts: `"12abc"`, `"$1,200"`, `""`, `NaN`, `Infinity`, booleans, objects and `null` are not numeric.
- **Unset**: a column with no entry in `columnFormats`.
- **Cell text**: what the table prints for a value. Today it comes from `formatCellValue` in `data.js`.

## Requirements

### Requirement 1: A format is a table setting

**User Story:** As a board builder, I want to choose a format for each table column, so the numbers read the same way as the rest of my board.

#### Acceptance Criteria
1.1 THE table widget SHALL have a setting `columnFormats`, a list of column formats, defaulting to `[]` in the widget registry (`widget-types.js`).
1.2 `kind` SHALL be one of `number`, `currency`, `percent`, `fixed`.
1.3 `symbol` SHALL apply to `currency` only. It is a string of at most 8 characters and defaults to `$`.
1.4 `decimals` SHALL be an integer from 0 to 6. WHEN it is absent THE defaults SHALL be: `currency` 2, `percent` 1, `fixed` 2, and for `number` "as many as the value has, up to 6, with no trailing zeros".
1.5 `normalizeDashboard` SHALL clean `columnFormats` on load, because server data is untrusted. It SHALL drop an entry with an unknown kind, an empty or non-string column, or a column name longer than 120 characters, and SHALL keep at most one entry per column (the last one wins) and at most 50 entries. It SHALL clamp or drop an out-of-range `decimals` and cap `symbol`.
1.6 Cleaning SHALL be idempotent and SHALL NOT mutate its input.
1.7 THE setting SHALL be ignored on every widget type except `table`.

### Requirement 2: What each kind prints

**User Story:** As a reader, I want `$3,241.88`, `22.9%` and `22,415.60` to look the way I'd write them.

#### Acceptance Criteria
2.1 `currency` SHALL print the symbol, then the number with thousands separators and the chosen decimals: `$3,241.88`. A negative value SHALL put the sign before the symbol: `-$5.00`.
2.2 `percent` SHALL print the number with thousands separators and the chosen decimals, then `%`: `22.9%`. THE value SHALL NOT be multiplied by 100. A source column holding `22.9` means 22.9 percent, as APP2's `APR (%)` does.
2.3 `fixed` SHALL print exactly the chosen decimals and no thousands separators: `22415.60`.
2.4 `number` SHALL print thousands separators and no symbol: `22,415.6`.
2.5 THE printed digits SHALL be the value rounded to the chosen decimals, so a formatted cell never shows a different amount than the source holds.
2.6 A value that rounds to zero SHALL print without a minus sign (`0.00`, never `-0.00`).
2.7 THE formatting SHALL NOT shorten large values (`1.2M`). A table shows exact figures.
2.8 THE formatter SHALL take the locale as a parameter. In the browser it SHALL use the same default locale as the KPI formatter, so a board's numbers agree. Tests SHALL pass `en-US`.

### Requirement 3: Unset means unchanged

**User Story:** As the owner of existing boards, I want nothing to change until I choose a format.

#### Acceptance Criteria
3.1 A table whose `columnFormats` is empty, missing or has no entry for a column SHALL render that column's cells exactly as before this feature, including ISO date-times shortened by `formatCellValue` and the tooltip that keeps the raw value.
3.2 Setting a format on one column SHALL NOT change any other column.
3.3 Boards saved before this feature SHALL load, save and export with no new keys other than the default `columnFormats: []`.
3.4 Colour toning of status-like columns (`semantic.js`) SHALL work the same whether or not a format is set.

### Requirement 4: Bad values never break a table

**User Story:** As a viewer, I want a missing or odd cell to show up as it is, not blank the whole board.

#### Acceptance Criteria
4.1 THE formatter SHALL be total: for any value and any format it SHALL return text and SHALL NOT throw.
4.2 A value that is not numeric (missing, `null`, `undefined`, empty string, text, a boolean, an object, `NaN`, `Infinity`) SHALL render exactly as it does with no format set.
4.3 A format whose column isn't in the source's rows SHALL be ignored, with no error.

### Requirement 5: Formatting doesn't reorder anything

**User Story:** As a reader, I want a bigger number to still look bigger.

#### Acceptance Criteria
5.1 THE table SHALL show rows in the same order with or without formats. Formatting SHALL only change cell text.
5.2 FOR any two numeric values `a <= b` in the same column and format, the number the formatted text of `a` shows SHALL be less than or equal to the number the formatted text of `b` shows. Rounding may make them equal. It SHALL NOT swap them.

### Requirement 6: The inspector can set it

**User Story:** As a board builder, I want a plain control next to the table's column list.

#### Acceptance Criteria
6.1 WHEN a table is selected and its source has numeric columns THE inspector SHALL show a "Number format" group listing those columns. Each has a select: None, Number, Currency, Percent, Fixed decimals.
6.2 FOR Currency THE inspector SHALL show a symbol input (max 8 characters, placeholder `$`). For every kind except Number's default it SHALL offer a decimals choice from 0 to 6.
6.3 Choosing None SHALL remove the entry, so a column that was never formatted and one set back to None save identically.
6.4 A change SHALL redraw the table at once and be saved by autosave like any other setting.
6.5 THE controls SHALL be labelled for screen readers and reachable by keyboard, and SHALL work in the light, dark and Kiroween themes.
6.6 A saved format for a column that is no longer numeric or no longer selected in "Columns" SHALL stay in the setting and SHALL NOT break the inspector. It simply has no visible effect.

### Requirement 7: The same everywhere

**User Story:** As a board owner, I want the PDF and the public link to match what I see in the editor.

#### Acceptance Criteria
7.1 THE editor, the owner viewer, the public viewer and the PNG and PDF export SHALL all format table cells through the same function, in `widget-render.js`.
7.2 A formatted cell SHALL keep the source value as its `title` tooltip, as shortened date-times already do.
7.3 A public link SHALL NOT receive any column it didn't receive before. Formats change display only.
7.4 Formatted cells SHALL be right-aligned with tabular figures, and so SHALL their column header. Unformatted columns SHALL keep today's alignment. Row fitting (`fit-rows.js`) SHALL still show only whole rows.

### Requirement 8: The skeleton rule

**User Story:** As the team, we want this to be a skeleton feature, not an APP2 patch.

#### Acceptance Criteria
8.1 ALL code SHALL live in `Web/`. Nothing in `Web/` SHALL mention APP1, APP2, an account, a debt or a balance.
8.2 APP2 SHALL use the feature only by adding `columnFormats` to its Accounts and Debts widgets in `APP2/dashboard.template.json`: `Balance ($)` and `Min Payment ($/mo)` as currency, `APR (%)` as percent.
8.3 APP1 and its template SHALL NOT change.
8.4 THE steering doc `mcp.md` SHALL gain one line telling Kiro to format money and rate columns in tables, so boards built through MCP use it.

### Requirement 9: Safe by default

**User Story:** As the operator, I don't want a format setting to become a way to inject markup.

#### Acceptance Criteria
9.1 THE symbol and every printed value SHALL be written as text through `h()`, never `innerHTML`.
9.2 THE server's dashboard validator SHALL accept boards with `columnFormats` without a change, and the setting SHALL stay inside the existing definition size limit.
9.3 NO new route, query, fetch or stored column SHALL be added.

### Requirement 10: Tests and review

**User Story:** As the team, we want evidence the formatting is right and the old behaviour is intact.

#### Acceptance Criteria
10.1 THERE SHALL be one property test file per correctness property in `design.md`, named `tests/table-format-p<N>-<topic>.test.mjs`, written by the `pbt-writer` agent.
10.2 THERE SHALL be unit tests for each kind with fixed examples, negative and zero values, and rounding that carries (`9.995`).
10.3 THERE SHALL be a test that the APP2 template validates, loads through `normalizeDashboard` and keeps its formats, using the real template file.
10.4 `npm run check && npm test` SHALL pass, including `tests/power-bundle.test.mjs`.
10.5 THE `frontend-reviewer` and `security-reviewer` agents SHALL review the change before it is committed.
