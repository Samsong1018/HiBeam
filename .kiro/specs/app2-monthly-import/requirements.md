# Requirements Document

> **Kiro audit (Nov 30).** Claude Code wrote this spec and the code, while our Kiro credits were low (see `docs/KIRO.md`, item 11). Kiro has now read both against each other and against the tests. Requirements 1.5, 1.6, 2.9 to 2.16 and 4.6 are new: they state rules the code already followed in part or not at all. Existing numbers are unchanged. Properties 3 and 6 to 21 are in `design.md`, and what the audit found is in `results.md`.

## Introduction

APP2 (Monthly Money Report) turns one budget workbook into a board and a PDF. Today the monthly update is manual: re-upload the workbook to five sources, then edit the board's title, the "Where November went" chart title and the hand-written "This month" text box. This feature adds a monthly import pipeline. You give it next month's workbook, and it updates every source, rewrites the month-specific text from the numbers with fixed rules, and moves the spending alert to the new budget total.

The pipeline lives entirely in `APP2/import/`. It talks to HiBeam only over its public REST API, so the skeleton (`Web/`) doesn't change. That is the Skeleton Crew rule.

Out of scope: LLM-written captions, server-side PDF rendering (the PDF still comes from the viewer's Export button), and workbooks with different sheet names or headers.

## Glossary

- **Workbook**: an `.xlsx` with the sheets `Budget vs Actual`, `Monthly Spending`, `Net Worth`, `Accounts` and `Debts`. `Profile` is optional.
- **Report**: what the pipeline works out from a Workbook: the month, the totals and the caption sentences.
- **Board**: the APP2 dashboard, built from `APP2/dashboard.template.json`.
- **State file**: `APP2/import/state.json`, which maps each sheet to its source id and holds the board id. It's created by `--setup` and gitignored.
- **Savings line**: a budget category named like savings, investing or retirement. For these, spending less than the budget is the bad direction.

## Requirements

### Requirement 1: Read and check the workbook

**User Story:** As someone with a budget spreadsheet, I want a bad file rejected before anything is uploaded, so my board never ends up half-updated.

#### Acceptance Criteria
1.1 WHEN the pipeline reads a Workbook THE pipeline SHALL turn each required sheet into rows keyed by that sheet's header row.
1.2 IF a required sheet is missing, or is missing a required column, THEN THE pipeline SHALL stop before any network call and name the sheet and column.
1.3 THE pipeline SHALL use a formula cell's cached result, and SHALL treat rich-text cells as their plain text.
1.4 IF the file isn't `.xlsx` (in any letter case), or is larger than 5 MB, THEN THE pipeline SHALL stop with a clear message. A file of exactly 5 MB is not too large.
1.5 THE pipeline SHALL skip rows whose cells are all empty, SHALL keep text in a number column as text (Requirement 2.9 says how it counts), and SHALL read a category named `__proto__`, `toString` or `constructor` like any other name.
1.6 A sheet or column named `__proto__` SHALL be read as data and SHALL NOT change the prototype of the result. A sheet that has a header row but no data rows is reported as missing its columns.

### Requirement 2: Work out the report with fixed rules

**User Story:** As the reader of the report, I want the "This month" text to always match the numbers, so I don't have to rewrite it by hand.

#### Acceptance Criteria
2.1 THE Report month SHALL be the last row's `Month` in `Monthly Spending`, with the year taken from `--year` or, if that isn't given, the current year.
2.2 THE caption SHALL name up to two non-savings categories that went furthest over budget, with the amount over. IF none went over, THEN it SHALL say spending stayed within budget in every category.
2.3 WHEN there is a Savings line THE caption SHALL say whether it hit its target or by how much it came in under.
2.4 WHEN `Net Worth` has at least two rows THE caption SHALL give the change from the previous month and the new total.
2.5 WHEN `Monthly Spending` has at least two rows THE caption SHALL compare this month's spending with the previous month's.
2.6 WHEN `Debts` has rows THE caption SHALL name the debt with the highest APR as first in line for extra payments. If several share the highest APR, the earliest row wins. Requirement 2.11 says which debts count.
2.7 THE Report SHALL be a pure function of the Workbook rows and the year: the same input always gives the same text, and its inputs are never mutated.
2.8 THE caption SHALL be at most 4000 characters, the text widget's limit.
2.9 AN amount cell SHALL be a finite number, or text that is a plain decimal once `$`, `,`, `%` and spaces are removed (`"$1,234"`, `"12%"`, `"-300"`, `"1e3"`). Any other text (`"0x10"`, `"Infinity"`, `"(5)"`, words) and any value above 1e12 in size is not an amount and counts as missing, which is zero in a total. A percent sign does not change the number.
2.10 THE budget total and the spent total SHALL be finite whole numbers, whatever the cells hold, and a total of zero SHALL be `0`, not `-0`.
2.11 A debt SHALL be eligible for the debt sentence only if it has a name, an APR that is an amount, and a balance above zero. A missing or non-amount balance counts as owed. IF no debt is eligible, THEN there SHALL be no debt sentence.
2.12 WHEN categories are over budget by the same amount THE caption SHALL list the earlier row first.
2.13 A sentence SHALL NOT state an amount that rounds to $0. An overspend under $0.50 is not an overspend, a savings line within $0.50 of its target hit it, and a change under $0.50 reads as no change.
2.14 EVERY text the pipeline writes (name, month, caption, titles) SHALL be well-formed Unicode. Names are cut by character, never in the middle of an emoji.
2.15 THE report and the board update SHALL contain only the Profile `Name`, the last Month, category and debt names, the APR, and amounts worked out from the Budget, Spending and Net Worth sheets. No other sheet, column or Profile field may reach them.
2.16 THE month number SHALL come from the first word of the Month: a month name or an abbreviation of at least three letters (`Nov`, `Sept`, `November 2026`). A word that only begins like a month (`Novelty`) has no month number.

### Requirement 3: Update the board

**User Story:** As the board's owner, I want the board to show the new month without opening the editor.

#### Acceptance Criteria
3.1 THE pipeline SHALL set the title label (`w_title`) to `<Name> · <Month Year>`, the donut title (`w_where`) to `Where <Month> went`, and the text box (`w_note`) body to the caption.
3.2 THE pipeline SHALL set the "Spent this month" KPI (`w_spent`) to `alertAt` = the budget total and `warnAt` = 95% of it, rounded to whole dollars, with `higherIs: "bad"`.
3.3 THE pipeline SHALL leave every other widget, its position and the grid unchanged, and SHALL return a new definition without mutating the old one.
3.4 IF the Board is missing any of `w_title`, `w_where`, `w_note` or `w_spent`, THEN THE pipeline SHALL skip that update and warn, not fail.

### Requirement 4: Run it

**User Story:** As the board's owner, I want one command each month.

#### Acceptance Criteria
4.1 `--setup` SHALL create one Excel source per required sheet, upload the Workbook to each, test them, create the Board from the template with every placeholder swapped for its source id, and write the State file.
4.2 A normal run SHALL upload the Workbook to every source in the State file, test each, then update the Board, and SHALL print the board's view link and a suggested PDF file name `money-report-YYYY-MM.pdf`.
4.3 `--dry-run` SHALL print the Report and make no network calls.
4.4 (The login itself is in `sdk/hibeam-client.mjs`, not in `APP2/import/`; the audit did not test it.) THE pipeline SHALL log in with `HIBEAM_BASE_URL`, `HIBEAM_USERNAME` and `HIBEAM_PASSWORD` from the environment or `mcp/.env`. It SHALL never print the password.
4.5 IF any upload or test fails, THEN THE pipeline SHALL NOT update the Board, and SHALL exit non-zero naming the failed sheet.
4.6 `--year` SHALL be exactly four decimal digits between 1900 and 2999. Forms such as `0x7EA`, `2e3` and `" 2026"` are rejected with "must be a four-digit year".
