# Property tests against example tests: a mutation experiment

## What was run

`tools/mutation-experiment.mjs` applies one small code change (a mutant) at a time to a source file. It then runs two suites with `node --test` and restores the file byte for byte. It stops if a file is not restored.

- Property suite: `tests/*-p<N>-*.test.mjs` that reference the mutated file.
- Example suite: the other `tests/*.test.mjs` that reference the mutated file.
- A test references a file if a line in it, or in one helper module it imports, names the file on an import, require or read line. Tests that reach the code only through the Express routes are not counted.
- A suite kills a mutant when `node --test` exits non-zero. Both suites were green on the unmutated file before any mutant ran.

Command, run against a scratch copy of HEAD (git archive, not a git repo, `node_modules` symlinked):

```
node tools/mutation-experiment.mjs --root <scratch copy> > table.md
```

29 mutants over six files: `generator.js`, `table-format.js`, `validators.js` (including the push ingest limits), `lockout.js`, `passwords.js` and `APP2/import/report.mjs`. I chose them by reading the code, before running anything. The list is in `MUTANTS` in the tool.

## Results

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | editor/generator.js | KPI on an ordered axis no longer takes the latest value for balances | survived | killed |
| 2 | editor/generator.js | category cutoff off by one (12 values no longer a category) | survived | survived |
| 3 | editor/generator.js | newest-first detection flipped | survived | killed |
| 4 | editor/generator.js | last widget in a band no longer takes the remaining width | survived | survived |
| 5 | editor/generator.js | rupee sign no longer recognised as currency | survived | killed |
| 6 | editor/table-format.js | dropped Math.abs, sign printed twice or lost | killed | killed |
| 7 | editor/table-format.js | rounds-to-zero value keeps its minus sign | killed | killed |
| 8 | editor/table-format.js | percent default decimals 1 changed to 2 | killed | killed |
| 9 | editor/table-format.js | decimals upper bound off by one (6 rejected) | survived | survived |
| 10 | editor/table-format.js | fixed format gets thousands separators | killed | killed |
| 11 | lib/validators.js | new password minimum 10 changed to 8 | killed | survived |
| 12 | lib/validators.js | new password length counted in characters, not bytes | killed | survived |
| 13 | lib/validators.js | refreshRate upper bound off by one | killed | survived |
| 14 | lib/validators.js | change-password no longer rejects an unchanged password | survived | survived |
| 15 | lib/validators.js | push row limit off by one (exactly 100 rows rejected) | killed | killed |
| 16 | lib/validators.js | push column limit off by one (exactly 50 columns rejected) | killed | survived |
| 17 | lib/validators.js | push column name limit off by one | killed | survived |
| 18 | lib/validators.js | push body may use the reserved received_at column | killed | killed |
| 19 | lib/lockout.js | lockout needs 6 failures, not 5 | killed | survived |
| 20 | lib/lockout.js | failures exactly 15 minutes apart still count as one window | killed | survived |
| 21 | lib/lockout.js | lock lasts one more millisecond at the unlock instant | killed | survived |
| 22 | lib/lockout.js | retry-after rounds down (can report 0 while locked) | killed | survived |
| 23 | lib/passwords.js | password max 72 bytes off by one | killed | survived |
| 24 | lib/passwords.js | byteLength counts characters | killed | survived |
| 25 | import/report.mjs | Money drops Math.abs (negative amounts print with a bad sign) | survived | killed |
| 26 | import/report.mjs | a category exactly on budget counts as over budget | killed | killed |
| 27 | import/report.mjs | over-budget list sorted smallest first | killed | killed |
| 28 | import/report.mjs | debt APR tie goes to the later debt | survived | survived |
| 29 | import/report.mjs | Num no longer strips a percent sign | survived | survived |


## Totals

| Outcome | Count |
|---|---|
| Killed by property tests only | 11 |
| Killed by example tests only | 4 |
| Killed by both | 8 |
| Killed by neither | 6 |

Property tests killed 19 of 29. Example tests killed 12 of 29.

## Randomness

fast-check runs are random and the tool does not fix a seed. The generator and table-format property tests do not set `numRuns`, so they run 100 cases per property. Other property files set 20 to 1000 (push 30 to 200, lockout 100 and 300, password length 200, report PDF month 200 and 500). I re-ran the five surprising survivors (mutants 2, 9, 14, 25 and 28) three more times each. They gave the same result every time, so nothing here depends on one lucky or unlucky seed. The other 24 were run once.

## What it shows

Property tests found more bugs than example tests in the backend code. They killed every mutant in `lockout.js` and `passwords.js` and every boundary mutant in the validators, and the example suites killed none of those. Those files have few direct example tests, and the properties test the exact limits (5 failures, 72 bytes, 50 columns). Property tests did not help in `generator.js`. They killed none of its 5 mutants, and example tests killed 3. The generator properties check structure (bounds, no overlap, determinism, ids), not which aggregation or currency it picks. They also never check that a band fills the full grid width (mutant 4). They did not catch `Math.abs` being dropped from `Money` in the report (mutant 25) either. Six mutants survived both suites: a category count at the edge (2), band width (4), `decimals: 6` accepted (9), unchanged password in change-password (14), a tie between two debts (28) and `Num` with a percent sign (29). Mutant 14 may be covered by a route test that this tool does not count. The rest are real gaps in both kinds of test, and I did not check any of them for equivalence beyond reading the code.

## Limits

29 mutants is a small sample and I wrote them myself, so the counts are illustrative, not a score. A test is counted only when it names the file, so route tests that exercise `validators.js` are missing from the example column, and that makes the example suite look weaker for validators than it may be.

## Round 2: after the pbt-writer agent wrote tests for the gaps

### What changed

Round 1 left six mutants alive in both suites (2, 4, 9, 14, 28, 29). I gave that list to the `pbt-writer` agent and ran it through the CLI (`kiro-cli chat --agent pbt-writer`). In that profile the agent can write files only under `tests/`. It wrote six new test files, 16 tests in all, and all pass on the unmutated code. The agent did not run the mutants.

| Mutant | New test file |
|---|---|
| 2 | `tests/generator-p12-category-cutoff.test.mjs` |
| 4 | `tests/generator-p13-band-fills-width.test.mjs` |
| 9 | `tests/table-format-p6-decimals-range.test.mjs` |
| 14 | `tests/auth-p23-change-password-differs.test.mjs` |
| 28 | `tests/app2-import-p7-debt-tie.test.mjs` |
| 29 | `tests/app2-import-p6-percent-amounts.test.mjs` |

Round 2 used the same tool and the same 29 mutants. It ran on a copy of the working tree, so it includes the new test files and the other uncommitted work of that day. I did not repeat it, so every row below is a single run.

### Results

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | editor/generator.js | KPI on an ordered axis no longer takes the latest value for balances | killed | killed |
| 2 | editor/generator.js | category cutoff off by one (12 values no longer a category) | killed | survived |
| 3 | editor/generator.js | newest-first detection flipped | killed | killed |
| 4 | editor/generator.js | last widget in a band no longer takes the remaining width | killed | survived |
| 5 | editor/generator.js | rupee sign no longer recognised as currency | survived | killed |
| 6 | editor/table-format.js | dropped Math.abs, sign printed twice or lost | killed | killed |
| 7 | editor/table-format.js | rounds-to-zero value keeps its minus sign | killed | killed |
| 8 | editor/table-format.js | percent default decimals 1 changed to 2 | killed | killed |
| 9 | editor/table-format.js | decimals upper bound off by one (6 rejected) | killed | survived |
| 10 | editor/table-format.js | fixed format gets thousands separators | killed | killed |
| 11 | lib/validators.js | new password minimum 10 changed to 8 | killed | survived |
| 12 | lib/validators.js | new password length counted in characters, not bytes | killed | survived |
| 13 | lib/validators.js | refreshRate upper bound off by one | killed | survived |
| 14 | lib/validators.js | change-password no longer rejects an unchanged password | killed | survived |
| 15 | lib/validators.js | push row limit off by one (exactly 100 rows rejected) | killed | killed |
| 16 | lib/validators.js | push column limit off by one (exactly 50 columns rejected) | killed | survived |
| 17 | lib/validators.js | push column name limit off by one | survived | survived |
| 18 | lib/validators.js | push body may use the reserved received_at column | killed | killed |
| 19 | lib/lockout.js | lockout needs 6 failures, not 5 | killed | survived |
| 20 | lib/lockout.js | failures exactly 15 minutes apart still count as one window | killed | survived |
| 21 | lib/lockout.js | lock lasts one more millisecond at the unlock instant | killed | survived |
| 22 | lib/lockout.js | retry-after rounds down (can report 0 while locked) | killed | survived |
| 23 | lib/passwords.js | password max 72 bytes off by one | killed | survived |
| 24 | lib/passwords.js | byteLength counts characters | killed | survived |
| 25 | import/report.mjs | Money drops Math.abs (negative amounts print with a bad sign) | survived | killed |
| 26 | import/report.mjs | a category exactly on budget counts as over budget | killed | killed |
| 27 | import/report.mjs | over-budget list sorted smallest first | killed | killed |
| 28 | import/report.mjs | debt APR tie goes to the later debt | killed | survived |
| 29 | import/report.mjs | Num no longer strips a percent sign | killed | survived |

Property tests killed 26 of 29. Example tests killed 12 of 29. At least one of the two killed 28 of 29. In round 1 the property suite killed 19 and the example suite 12.

### Notes

- All six round 1 survivors are now killed by property tests. Mutant 4 comes with a caveat. The grid widths the editor offers (24, 48, 72, 96) all divide evenly by 1, 2 and 3, and a band holds at most 3 widgets. So the mutant has no visible effect on those widths. The new test calls `generateSection` with other column counts (3 to 100) to expose it. It matters only if something else, such as the MCP server or a future grid, passes another width. The agent raised this itself, and I did not classify the mutant as equivalent.
- Mutants 1 and 3 changed from survived to killed in the property suite, and I did not write a test for them. The cause is `tests/lint-p1-clean-boards.test.mjs`, a property file added in the same period for the new `lint_dashboard` tool. It runs the generator, so it also exercises `generator.js`. These two kills are a side effect of another feature's tests, not of the pbt-writer run.
- Mutant 17 (push column name limit off by one) was killed in round 1 and survived in round 2. The code and the test had not changed in between, so the push property that covers it is seed-dependent.
- The one mutant that survived both suites is 17. Mutants 5 (rupee sign) and 25 (`Math.abs` in `Money`) are still killed only by example tests.

### Mutant 17 follow-up

The property is in `tests/push-source-p2-limits.test.mjs` ("a column name of 120 characters is accepted and 121 is rejected"). It drew the name length from `fc.integer({ min: 1, max: 125 })` for 60 runs. The mutant only fails at exactly 120, and fast-check does not prefer that value. In a scratch copy with the mutant applied, I ran the file 10 times and the mutant was killed in 7 of them.

I changed the property so the boundary is always tried. The length now comes from `fc.oneof` over the constants 120 and 121 and the integer range, and `examples: [[120], [121]]` runs both lengths on every run. In the same scratch copy, the mutant was then killed in 10 of 10 runs. I did not rerun the whole mutation table after this change, so the Round 2 table above still shows mutant 17 as survived.
