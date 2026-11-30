# Results: Kiro audit of the APP2 monthly import

Claude Code wrote this spec and the code. Kiro audited it against the code and tests on Nov 30: it read the code, the tests and the git history, wrote the missing property tests, measured them with mutants, and fixed what they found. Properties are in `design.md`, tasks in `tasks.md`.

## Properties

Properties 1, 2, 4, 5, 6 and 7 existed and still pass. Property 3 had no test file of its own, so Kiro wrote one. Properties 8 to 21 are new. The old `p5-debt-tie` file is property 7 in the design. Its header was corrected, and it was then renamed to `tests/app2-import-p7-debt-tie.test.mjs` with `git mv`.

## Bugs found

Every counterexample below failed on the original code (run on a copy of the tree) and passes now. Each fix is covered by the property that found it.

| # | Finding | Shrunk counterexample | Fix |
|---|---|---|---|
| 1 | Text such as `0x10` or `Infinity`-like forms was read as a number by `Number()`. Any value up to 1e308 was accepted, and two huge cells made a total `Infinity`. A total of -0.5 became `-0`. (P8, P9) | cells `[-0.5]`; rows with budgets `1e300` and `1.79e308`; example `"0x10"` | `Num` accepts a number or a plain decimal, at most 1e12 in size. Totals add `+ 0`. |
| 2 | Sentences stated `$0`: `Dining (+$0) went furthest over budget`, `Net worth held at`, `Total spending was $0 lower than October`. (P11) | `[0, 0.49, 0.5, 0.49, 0, 0]` | An amount under $0.50 is not an overspend, and reads as no change, or as on target for savings. |
| 3 | A name cut at 60, 40 or 20 characters could split an emoji and leave a lone surrogate. The backend rejects such text ("must be well-formed text"), so the board update would fail. (P12) | month `"xxxxxxxxxxxxxxxxxxx😀"` | `Text` and the caption cut by code point. |
| 4 | `--year 2026 ` (trailing space), `0x7EA` and `2e3` were accepted. (P18) | `"2026 "` | `ParseCli` requires four decimal digits. |
| 5 | `Novelty`, `Marvelous` and `Mayhem` got month numbers 11, 3 and 5, because only the first three letters were compared. This also fed the default-year rule and `PdfName`. (P19) | `"Novelty"` | `MonthNumber` needs the first word to be a month name or an abbreviation of one. `Nov 2026` still works. |
| 6 | A sheet named `__proto__` replaced the prototype of the result, and a `__proto__` column was dropped. (audit test, requirement 1.6) | sheet `__proto__` | Sheets and columns are stored as own properties. |

No bug was found in: overspend ranking and ties (P2, P20), debt ties and eligibility (P7, P10), the savings sentence (P21), the layout check (P15), reading odd cells (P16), board patching and thresholds (P4, P5, P14), run order (P17), and stray values (P13). Those are null findings.

## Mutation scores

12 mutants in `tools/mutants/app2-monthly-import.json`, each run against the property tests and the example tests that reference the file. The first mutant was changed after the first run: the original (name three overspends) is equivalent, because the sentence only uses two. Mutant 5 was changed too, because the original (savings exactly on target) became equivalent after fix 2: a difference of zero is "on target" either way. Both new versions were run on both copies.

Before (copy of the tree before any new test):

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | import/report.mjs | caption names only the largest overspend | killed | killed |
| 2 | import/report.mjs | warning threshold at 90% of the budget instead of 95% | killed | survived |
| 3 | import/report.mjs | equal overspends listed last row first | survived | survived |
| 4 | import/report.mjs | debt APR tie goes to the later debt | killed | survived |
| 5 | import/report.mjs | savings shortfall shows the target instead of the amount under it | survived | killed |
| 6 | import/report.mjs | net worth and spending sentences need three rows | survived | killed |
| 7 | import/report.mjs | a paid-off debt (balance 0) can be first in line for payments | survived | survived |
| 8 | import/report.mjs | spent KPI treats a higher value as good | killed | survived |
| 9 | import/report.mjs | text box gets the name instead of the caption | survived | survived |
| 10 | import/workbook.mjs | a workbook of exactly 5 MB is rejected | no tests | survived |
| 11 | import/monthly-import.mjs | --year 2999 rejected | no tests | survived |
| 12 | import/monthly-import.mjs | a failed source test no longer stops the run before the board update | no tests | killed |


| Outcome | Count |
|---|---|
| Killed by property tests only | 3 |
| Killed by example tests only | 3 |
| Killed by both | 1 |
| Survived | 5 |

After (fresh copy with the new tests and fixes):

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | import/report.mjs | caption names only the largest overspend | killed | killed |
| 2 | import/report.mjs | warning threshold at 90% of the budget instead of 95% | killed | survived |
| 3 | import/report.mjs | equal overspends listed last row first | killed | survived |
| 4 | import/report.mjs | debt APR tie goes to the later debt | killed | survived |
| 5 | import/report.mjs | savings shortfall shows the target instead of the amount under it | killed | killed |
| 6 | import/report.mjs | net worth and spending sentences need three rows | killed | killed |
| 7 | import/report.mjs | a paid-off debt (balance 0) can be first in line for payments | killed | survived |
| 8 | import/report.mjs | spent KPI treats a higher value as good | killed | survived |
| 9 | import/report.mjs | text box gets the name instead of the caption | killed | survived |
| 10 | import/workbook.mjs | a workbook of exactly 5 MB is rejected | survived | killed |
| 11 | import/monthly-import.mjs | --year 2999 rejected | killed | survived |
| 12 | import/monthly-import.mjs | a failed source test no longer stops the run before the board update | killed | killed |


| Outcome | Count |
|---|---|
| Killed by property tests only | 7 |
| Killed by example tests only | 1 |
| Killed by both | 4 |
| Survived | 0 |

Mutant 10 (5 MB boundary) is killed only by an example test. The property suites that reference `workbook.mjs` do not test the size limit.

## Not covered

- Month cells that are dates are read as `2026-11-01`. The board then says "Where 2026-11-01 went" and the PDF name fails with a clear message. The workbook layout in the spec uses month names, so this was left alone.
- With no Monthly Spending rows the month is "This month".
- A percent-formatted APR cell comes through as a fraction (`0.229`), and the sentence says `0.229% APR`. The code cannot tell the two apart.
- A sheet with a header row and no data rows is reported as missing its columns.
- Requirement 4.4 (login, no password in output) lives in `sdk/hibeam-client.mjs`, which this audit did not touch or test.
- The 4000-character cut in the caption cannot fire with the current name limits, so no mutant for it can be killed.
- `tasks.md` has no dependency graph section, matching the original format of this spec; the spec format validator reports it.
