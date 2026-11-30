# Results: generate-dashboard-tool

Retroactive spec. The feature was built with Claude Code first (see `docs/KIRO.md`). These are the results of the Kiro work against the spec.

## Properties

| # | File | What it checks | Result |
|---|---|---|---|
| 1 | `tests/generate-dashboard-tool-p1-coverage.test.mjs` | One explanation per profiled field, unique, in order, roles match, 100 and 101 rows, 120 and 121 character names | passes |
| 2 | `tests/generate-dashboard-tool-p2-aggregation.test.mjs` | A rate is never summed, a level takes the latest value in charts, a flow sums, ids are never aggregated, the aggregation named in the reason is the one on the binding | passes |
| 3 | `tests/generate-dashboard-tool-p3-claims-backed.test.mjs` | A reason only mentions KPIs, charts, axes, bars and pies that were built | **failed on the old code**, passes after the fix |
| 4 | `tests/generate-dashboard-tool-p4-determinism.test.mjs` | Same rows give the same text, frozen inputs unchanged, rows after the first 100 plain objects change nothing | passes |
| 5 | `tests/generate-dashboard-tool-p5-no-row-values.test.mjs` | Planted cell values (category, text, secret-like, timestamp, row 101) never appear in the explanation | passes |
| 6 | `tests/generate-dashboard-tool-p6-tool-contract.test.mjs` | Through the real MCP server over stdio with a fake `fetch`: preview sends no POST, create sends exactly one, the posted board equals the previewed one apart from ids, reasons match `explainSection` per source, columns default 48, unknown ids reported before any preview request, failed save is an error | passes |

P6 uses 12 and 8 runs because each run is a tool call. It opens no socket: the child process gets a preload (`tests/generate-dashboard-tool-fake-fetch.mjs`) that replaces `fetch`.

## Bugs found

Null findings first: P1, P2, P4, P5 and P6 found nothing. The aggregation words in the reasons (rate, level, flow) matched the real aggregation in every generated case. The tool never saved in preview mode and saved once in create mode. No row value reached a reason or the tool output. Reasons hold only field names, the source name, the distinct count and fixed text.

P3 found one class of bug: a reason described a widget the generator did not build. Shrunk counterexamples, each now pinned in `tests/generator-explain.test.mjs`:

1. A fourth number field. Rows `{ day, a, b, c, d }`: `d` was explained as "the KPI and charts sum it", but only `a`, `b`, `c` get KPIs and no chart uses `d`.
2. A unique label next to a time field. Rows `{ day, item, amount }`: `item` was explained as "the x axis of a bar chart", but no bar chart is built when a time field exists.
3. A timestamp with no number field. Rows `[{ day }, { day }]`: `day` was explained as a newest-first timestamp whose "lines are flipped" (an ascending one got "the x axis of a line chart"), but a line chart needs a number field.
4. A second category field (`plan`) and a category whose measure is a level (`region` with `balance`): both were explained as "a bar and a pie". The second category gets no chart, and a level gives a bar without a pie.

Fix: `explainSection` in `Web/frontend/scripts/editor/generator.js` now builds the section with `generateSection`, reads the bindings back (`usedFields`), and writes each reason from the widgets that exist. When a field has both a KPI and a chart the old text is unchanged. The aggregation words come from the binding's own `agg`. The reason of a field with no widget says it is only shown in the table.

The tool in `mcp/hibeam-server.mjs` needed no change.

## Mutation scores

13 mutants in `tools/mutants/generate-dashboard-tool.json`, run with `tools/mutation-experiment.mjs` on a scratch copy of the working tree. `tests/power-bundle.test.mjs` was removed from the copies. It fails in every copy (the bundle compares as stale there) and any edit to `mcp/hibeam-server.mjs` makes it fail, so it would kill every tool mutant by itself. The working tree had other sessions' unfinished edits in it when both copies were made.

Before the new tests (property suite means the existing `-p<N>-` files that read the file):

| # | Mutant | Property suite | Example suite |
|---|---|---|---|
| 1 | chart sums levels | killed | killed |
| 2 | chart sums rates | killed | killed |
| 3 | KPI sums a rate with no ordered axis | killed | killed |
| 4 | `user_id` not an identifier | killed | killed |
| 5 | fields with no values get no explanation | survived | killed |
| 6 | explained row count ignores the sample | survived | survived |
| 7 | `temp` no longer a level | survived | survived |
| 8 | omitting `create` saves a board | no tests | survived |
| 9 | create saves twice | no tests | survived |
| 10 | unknown ids not reported up front | no tests | survived |
| 11 | `columns` ignored | no tests | survived |
| 12 | only the first source explained | no tests | survived |
| 13 | preview echoes the source rows | no tests | survived |

After:

| # | Mutant | Property suite | Example suite |
|---|---|---|---|
| 1 | chart sums levels | killed | killed |
| 2 | chart sums rates | killed | killed |
| 3 | KPI sums a rate with no ordered axis | killed | killed |
| 4 | `user_id` not an identifier | killed | killed |
| 5 | fields with no values get no explanation | killed | killed |
| 6 | explained row count ignores the sample | killed | survived |
| 7 | `temp` no longer a level | killed | survived |
| 8 | omitting `create` saves a board | killed | survived |
| 9 | create saves twice | killed | survived |
| 10 | unknown ids not reported up front | killed | survived |
| 11 | `columns` ignored | killed | survived |
| 12 | only the first source explained | killed | survived |
| 13 | preview echoes the source rows | killed | survived |

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 8 |
| Killed by example tests only | 1 | 0 |
| Killed by both | 4 | 5 |
| Survived | 8 | 0 |

Killed in total: 5 of 13 before, 13 of 13 after. The example suite after the change is the existing tests plus the pinned cases in `tests/generator-explain.test.mjs`; the P6 example cases are in a property file, so they count as the property suite.

## Notes

- Fields with names longer than 120 characters get no explanation, because `profileFields` leaves them out of the profile and the generator cannot bind them. P1 pins this limit. It is intended behaviour, not a fix.
- Requirement 1.8 (`Generator refused`) has no test. One source builds at most 8 widgets, so ten sources cannot reach the generator's limits.
- `power-hibeam/server.mjs` was rebuilt with `npm run build:power` and `tests/power-bundle.test.mjs` passes. Other sessions edit files the bundle imports, so the bundle needs another build after they finish.
- `npm test` has one failure in `tests/kpi-alerts-and-status-colours-p7-unknown.test.mjs` (toneOf), in another area.
