# Implementation Plan: APP2 Monthly Import

## Code style note
`APP2/import/*.mjs` follows APP1's agent style, which is the backend style: `tmp`/`p` prefixes, PascalCase functions and Allman braces.

## Tasks

- [x] 1. Read the workbook
  - [x] 1.1 `ReadWorkbook(path)`: exceljs, header row to keys, formula results, rich text, extension and 5 MB checks
    - _Requirements: 1.1, 1.3, 1.4_
  - [x] 1.2 `CheckSheets(sheets)`: required sheets and columns, with an error that names what's missing
    - _Requirements: 1.2_

- [x] 2. Report
  - [x] 2.1 `BuildReport(sheets, { year })`: month, totals, savings detection, caption sentences in a fixed order
    - _Requirements: 2.1–2.6, 2.8_
  - [x]* 2.2 Property test: determinism and no mutation
    - **Property 1** · **Validates: Requirements 2.7** · `tests/app2-import-p1-determinism.test.mjs`
  - [x]* 2.3 Property test: overspend accuracy
    - **Property 2** · **Validates: Requirements 2.2** · `tests/app2-import-p2-overspend.test.mjs`
  - [x]* 2.4 Property test: caption bound
    - **Property 3** · **Validates: Requirements 2.8** · `tests/app2-import-p3-caption-bound.test.mjs` (the check was also folded into `tests/app2-import-p1-determinism.test.mjs`; Kiro found no separate p3 file and wrote one)
  - [x] 2.5 Unit test: the sample workbook gives the expected November caption
    - _Requirements: 2.2–2.6_

- [x] 3. Board update
  - [x] 3.1 `ApplyReport(definition, report)`: title, donut title, note, spend thresholds; warns about missing widgets
    - _Requirements: 3.1–3.4_
  - [x]* 3.2 Property test: surgical update and thresholds
    - **Property 4, 5** · **Validates: Requirements 3.2, 3.3** · `tests/app2-import-p4-apply.test.mjs`

- [x] 4. CLI
  - [x] 4.1 `hibeam-client.mjs`: login from env or `mcp/.env`, retry once on 401, never log the password
    - _Requirements: 4.4_
  - [x] 4.2 `monthly-import.mjs`: `--setup`, `--dry-run`, `--year`, `--state`; upload and test everything before the PATCH
    - _Requirements: 4.1–4.3, 4.5_
  - [x] 4.3 `state.json` gitignored; README section for the monthly run

- [x] 5. Checkpoint: run `--setup` and one monthly run against a live HiBeam, then export the PDF from the viewer
  - `--setup` built a full board (5 sources uploaded and tested, 13 widgets with data), then the test board and sources were deleted. A monthly run updated the real APP2 board, and the viewer's PDF export showed the new caption, the spend warning and the net worth change.

## Kiro audit tasks

- [x] 6. Baseline: 12 mutants in `tools/mutants/app2-monthly-import.json`, run on a copy of the tree before any new test (results.md has the table)
  - _Requirements: 2.2, 2.6, 3.2, 3.1, 1.4, 4.5, 4.6_
- [x] 7. Property tests for the properties the audit added or lacked
  - [x]* 7.1 Property 3: caption bound · **Validates: Requirements 2.8** · `tests/app2-import-p3-caption-bound.test.mjs`
  - [x]* 7.2 Property 8: amount parsing · **Validates: Requirements 2.9** · `tests/app2-import-p8-amount-parsing.test.mjs`
  - [x]* 7.3 Property 9: finite totals · **Validates: Requirements 2.10** · `tests/app2-import-p9-finite-totals.test.mjs`
  - [x]* 7.4 Property 10: debt eligibility · **Validates: Requirements 2.6, 2.11** · `tests/app2-import-p10-debt-eligibility.test.mjs`
  - [x]* 7.5 Property 11: no $0 claims · **Validates: Requirements 2.13** · `tests/app2-import-p11-no-zero-amounts.test.mjs`
  - [x]* 7.6 Property 12: well-formed text · **Validates: Requirements 2.14** · `tests/app2-import-p12-well-formed.test.mjs`
  - [x]* 7.7 Property 13: no stray values · **Validates: Requirements 2.15** · `tests/app2-import-p13-no-stray-values.test.mjs`
  - [x]* 7.8 Property 14: patch content · **Validates: Requirements 3.1, 3.2, 3.3, 3.4** · `tests/app2-import-p14-patch-content.test.mjs`
  - [x]* 7.9 Property 15: layout check · **Validates: Requirements 1.2** · `tests/app2-import-p15-check-sheets.test.mjs`
  - [x]* 7.10 Property 16: odd cells · **Validates: Requirements 1.1, 1.5** · `tests/app2-import-p16-read-odd-cells.test.mjs`
  - [x]* 7.11 Property 17: run order · **Validates: Requirements 4.2, 4.5** · `tests/app2-import-p17-run-order.test.mjs`
  - [x]* 7.12 Property 18: year option · **Validates: Requirements 4.6** · `tests/app2-import-p18-year-option.test.mjs`
  - [x]* 7.13 Property 19: month names · **Validates: Requirements 2.1, 2.16** · `tests/app2-import-p19-month-names.test.mjs`
  - [x]* 7.14 Property 20: overspend order · **Validates: Requirements 2.2, 2.12** · `tests/app2-import-p20-overspend-ties.test.mjs`
  - [x]* 7.15 Property 21: savings sentence · **Validates: Requirements 2.3** · `tests/app2-import-p21-savings-sentence.test.mjs`
  - [x] 7.16 Example tests: file size and extension limits, `__proto__` sheet and column, `--setup`, `--dry-run`, closing lines · `tests/app2-import-audit.test.mjs`
    - _Requirements: 1.4, 1.6, 4.1, 4.2, 4.3_
- [x] 8. Fixes for what the properties found (each one has the property as its test; counterexamples are in results.md)
  - [x] 8.1 `Num` accepts only plain decimals up to 1e12, and totals never become `-0` or `Infinity`
    - _Requirements: 2.9, 2.10_
  - [x] 8.2 Amounts under $0.50 are not overspends, surpluses, shortfalls or changes
    - _Requirements: 2.13_
  - [x] 8.3 `Text` and the caption cut by code point
    - _Requirements: 2.14_
  - [x] 8.4 `MonthNumber` needs the first word to be a month name or abbreviation
    - _Requirements: 2.16_
  - [x] 8.5 `ParseCli` takes `--year` only as four decimal digits
    - _Requirements: 4.6_
  - [x] 8.6 `ReadWorkbook` stores sheets and columns as own properties, so `__proto__` is data
    - _Requirements: 1.6_
- [x] 9. Mutation run again on a fresh copy of the tree; results.md has both tables
