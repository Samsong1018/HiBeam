# Design Document: APP2 Monthly Import

## Overview

```
workbook.xlsx ──ReadWorkbook──▶ sheets ──BuildReport──▶ report ──ApplyReport──▶ new definition
                   (exceljs)        │        (pure)                 (pure)            │
                                    └── CheckSheets (pure, fails fast)                 ▼
              HiBeam REST: PUT /api/sources/:id/file × 5 → POST /:id/test × 5 → PATCH /api/dashboards/:id
```

| File | Role |
|---|---|
| `APP2/import/workbook.mjs` | `ReadWorkbook(path)` reads with `exceljs` into `{ [sheet]: rows[] }`. `CheckSheets(sheets)` checks the required sheets and columns. |
| `APP2/import/report.mjs` | `BuildReport(sheets, { year })` and `ApplyReport(definition, report)`. Pure, no I/O. |
| `sdk/hibeam-client.mjs` | The shared session client: login, then get/post/patch/put. It replaced a copy that lived in `APP2/import/`. |
| `APP2/import/monthly-import.mjs` | The CLI: argument parsing, `--setup`, `--dry-run`, and orchestration. |

## Decisions

| Decision | Why |
|---|---|
| Captions come from fixed rules, not an LLM | The report is financial. Every sentence has to be checkable against the sheet, and the same workbook should always give the same text (Requirement 2.7). |
| Savings lines are found by name (`/saving|invest|retire|401|ira/i`) | Coming in under a savings budget is bad news, the opposite of every other category. Without this, the caption would praise skipping savings. |
| Thresholds are set on `w_spent` by the pipeline, not fixed in the template | The budget total changes from month to month. The KPI thresholds feature in the skeleton is general, and the app supplies the numbers. |
| Talks only to the REST API | This keeps `Web/` untouched, as the Skeleton Crew rule requires. It uses the same endpoints the MCP server uses. |
| Uploads and tests all finish before the board PATCH | A failed sheet must never leave the board saying "December" over November's data (Requirement 4.5). |
| The PDF stays client-side | Server-side rendering would need a headless browser in the app. The viewer's Export already produces the PDF, so the script prints the link and a file name. |
| CommonJS `exceljs` is loaded through `createRequire` | The rest of APP2 is ESM, like APP1's agent. |

## Correctness properties

1. **Determinism.** `BuildReport(s, o)` deep-equals `BuildReport(s, o)`, and neither call changes `s`. *Validates 2.7*
2. **Overspend accuracy.** Every category the caption names as over budget has Actual > Budget and isn't a savings line, and no non-savings category is over by more than the smallest one named. *Validates 2.2*
3. **Caption bound.** The caption is a string of at most 4000 characters for any rows. *Validates 2.8*
4. **Surgical update.** `ApplyReport(def, r)` changes only `config` on `w_title`, `w_where`, `w_note` and `w_spent`. Every other widget is `===` the input, and the input is not mutated. *Validates 3.1–3.4*
5. **Thresholds.** On the updated board, `w_spent.config.alertAt` equals the budget total, `warnAt` equals `Math.round(0.95 × total)`, and `kpiStatus` (from the skeleton's `kpi.js`) returns `alert` exactly when spent ≥ budget. *Validates 3.2*
6. **Percent amounts.** An amount written with `%`, `$`, commas or spaces parses to the same number as the plain one. *Validates 2.2, 2.9* (`tests/app2-import-p6-percent-amounts.test.mjs`)
7. **Debt ties.** When debts share the highest APR, the first row is named. *Validates 2.6* (`tests/app2-import-p7-debt-tie.test.mjs`. The file was `p5-debt-tie` before the audit and was renamed to match this number.)
8. **Amount parsing.** The totals add exactly the cells the amount rule accepts, and count the rest as nothing. *Validates 2.9*
9. **Finite totals.** `budgetTotal`, `spentTotal` and the thresholds are finite integers for any cells, including 1e308 and values that round to `-0`. *Validates 2.10*
10. **Debt eligibility.** The named debt is the first row with the highest APR among debts that are still owed. *Validates 2.6, 2.11*
11. **No $0 claims.** No sentence says an overspend, a surplus, a shortfall or a change of $0. *Validates 2.13*
12. **Well-formed text.** Every string in the report and the updated widgets is well-formed. *Validates 2.14*
13. **No stray values.** Account names, other Profile fields, extra columns and unknown sheets never appear in the report or the board update. *Validates 2.15*
14. **Patch content.** The four widgets get exactly the documented text and thresholds, keep their other config keys, missing widgets are warned about in a fixed order, and a second apply changes nothing. *Validates 3.1 to 3.4*
15. **Layout check.** `CheckSheets` throws exactly when a required sheet or column is missing, names every gap, ignores Profile and does not mutate. *Validates 1.2*
16. **Odd cells.** Reading a written workbook gives its rows back, with empty rows skipped and magic names kept as data. *Validates 1.1, 1.5*
17. **Run order.** With a failure at any sheet nothing after it runs and the board is never patched. With none, the patch is last and happens once. *Validates 4.2, 4.5*
18. **Year option.** `--year` is accepted exactly when it is four decimal digits from 1900 to 2999. *Validates 4.6*
19. **Month names.** Real month spellings give their month number and look-alike words do not; the report month is the last row's, trimmed and cut at 20 characters. *Validates 2.1, 2.16*
20. **Overspend order.** Overspends are sorted largest first, equal amounts in row order. *Validates 2.2, 2.12*
21. **Savings sentence.** Over, on and under target each read their own way, and the first savings row is used. *Validates 2.3*

Not covered by a property: the default year without `--year` is property 2 of `app2-report-command` (`tests/app2-report-p2-default-year.test.mjs`). Requirements 1.4, 1.6, 4.1, 4.2 and 4.3 have example tests in `tests/app2-import-audit.test.mjs`. Requirement 4.4 (login, no password in output) is in `sdk/` and was not tested. Property 3 cannot fail on the code as it stands: names are cut at 60 characters, so a caption stays under about 800 characters and the 4000 cut never fires.

## Error handling

- Checks fail before any network call, with a message that names the sheet and column.
- If an upload or test fails, the script exits with code 1 and the board is not touched.
- The board is fetched and then PATCHed as a whole definition. Unknown widgets are passed through unchanged.
