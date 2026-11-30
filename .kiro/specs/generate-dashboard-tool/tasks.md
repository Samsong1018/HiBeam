# Implementation Plan: generate_dashboard Tool

## Overview

Retroactive spec. The tool code in `mcp/hibeam-server.mjs` already follows requirements 1 to 3. The work is to measure how well the tests catch faults (baseline mutation score), write the property tests, fix `explainSection` so a reason describes only widgets the generator builds, re-measure, rebuild the power bundle and run the full suite.

## Code style note
- `mcp/hibeam-server.mjs` is backend style: locals use the `tmp` prefix (`tmpRows`), parameters use `p` (`pParam`), functions are PascalCase (`MakeWidgetId`), Allman braces. This plan changes nothing there.
- `Web/frontend/scripts/editor/generator.js` is frontend style: camelCase, K&R braces, no `tmp` or `p` prefixes. Do not rename its locals or move its braces to match the backend.
- New test files are plain ES modules in the style of `tests/generator-explain.test.mjs`, with `node:test` and `node:assert/strict`. No database, no network.

## Tasks

- [x] 1. Baseline mutation score
  - [x] 1.1 Copy the repo to a scratch directory, remove `tests/power-bundle.test.mjs` from the copy (it fails on every copy and would kill every mcp mutant by itself), run the 13 mutants in `tools/mutants/generate-dashboard-tool.json` against the existing suite, and save the per-mutant table in `.kiro/specs/generate-dashboard-tool/results.md`
    - Expected result: 5 of 13 killed (4 by both suites, 1 by the example tests only), 8 survived (2 in the generator, 6 in the mcp server)
    - Do this before any new test or fix so the number is a true baseline
    - Done. Before the new tests, 5 of 13 mutants were killed. Results are in `results.md`.
    - _Requirements: 4.8, 5.1_

- [x] 2. Property tests (written by the `pbt-writer` agent from design.md)
  - [x] 2.1 Shared helpers: `tests/generate-dashboard-tool-arbitraries.mjs` (rows built by role: rate, level, flow and identifier number fields, time fields, categories with a chosen distinct count, ordered labels, empty fields; boundary sizes of 100 and 101 rows and 120 and 121 character names; non-object rows) and `tests/generate-dashboard-tool-fake-fetch.mjs` (the preload that fakes `globalThis.fetch` for P6). Neither is a `.test.mjs` file.
    - Reuse `source`, `counter` and `plainRows` from `tests/generator-arbitraries.mjs`
    - The fake serves login (with a `Set-Cookie: sid=...` header), `GET /api/sources`, `GET /api/sources/:id/preview` and `POST /api/dashboards` from the file named by `HIBEAM_FAKE_FIXTURE`, answers anything else with 404, and logs every non-login request to the file named by `HIBEAM_FAKE_LOG`
    - The fake fetch helper is `tests/generate-dashboard-tool-fake-fetch.mjs`.
    - _Requirements: 1.2, 1.3, 3.2, 5.1_
  - [x] 2.2 Property 1: one entry per profiled field
    - **Property 1** · **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9** · `tests/generate-dashboard-tool-p1-coverage.test.mjs`
  - [x] 2.3 Property 2: the explained aggregation is the real aggregation
    - **Property 2** · **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8** · `tests/generate-dashboard-tool-p2-aggregation.test.mjs`
  - [x] 2.4 Property 3: every claim is backed by a widget
    - **Property 3** · **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11** · `tests/generate-dashboard-tool-p3-claims-backed.test.mjs`
    - Expected to fail before task 3. Keep the shrunk counterexamples it prints, they are the input to task 3.
  - [x] 2.5 Property 4: deterministic and read-only
    - **Property 4** · **Validates: Requirements 6.1, 6.2, 6.3, 6.4** · `tests/generate-dashboard-tool-p4-determinism.test.mjs`
  - [x] 2.6 Property 5: no row values in the explanation
    - **Property 5** · **Validates: Requirements 7.1, 7.2, 7.3** · `tests/generate-dashboard-tool-p5-no-row-values.test.mjs`
  - [x] 2.7 Property 6: the tool contract holds end to end, with a preload that fakes fetch (about 15 runs, one child process over MCP stdio)
    - **Property 6** · **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 2.1, 2.2, 2.3, 2.5, 3.1, 7.2** · `tests/generate-dashboard-tool-p6-tool-contract.test.mjs`

- [x] 3. Fix `explainSection` (frontend style, `Web/frontend/scripts/editor/generator.js`)
  - Each task adds a unit test to `tests/generator-explain.test.mjs` that pins the shrunk counterexample from the property run before the fix, so the case stays covered when the property's random inputs move on.
  - If a property finds a further bug, add a task here for it, with its own pinned test. Do not widen these tasks.
  - The pinned counterexample tests are at the end of `tests/generator-explain.test.mjs`.
  - [x] 3.1 `explainSection` reads the widgets back: build the section once with `generateSection(source, sample, { columns: 48, makeId })` (local id counter), add the unexported `usedFields(widgets)` (`Map` of `yField` to `{ kpi, chart }`, `Map` of `xField` to a `Set` of `line`/`bar`/`pie`), and pass `used` plus `label` in `ctx` to `fieldReason`. Return shape and signature stay the same.
    - Unit test: `explainSection` of a sample with a `__proto__` field name still returns one entry per field, and two calls return deeply equal results
    - _Requirements: 4.8, 5.1, 6.1, 6.2_
  - [x] 3.2 Number fields: build the KPI clause and the chart clause from the real `agg` in `used.y`, joined only when they exist. A field with neither says it is only shown in the table, without the words "KPI" or "chart".
    - Unit test: the shrunk counterexample, a 4th number field, no longer claims a KPI or charts; the existing `/rate/`, `/latest value/` and `/never added up/` tests still pass
    - _Requirements: 4.8, 5.1, 5.2, 5.3, 5.4_
  - [x] 3.3 Time and label fields: say "x axis of a line chart" only when `used.x` has a `line` for the field; otherwise say no line chart is built for it. An ordered label with no line, or any other unused label, says what is true.
    - Unit test: the shrunk counterexample, a second time field or a 1-row sample, says no line chart is built
    - _Requirements: 5.5, 5.6, 5.7, 5.8_
  - [x] 3.4 Category fields: `bar` and `pie` both present keeps today's text; `bar` only says "a bar but no pie" with the cause (more than 6 values, else the measure is not summed); no `bar` says it is only shown in the table. The `CODE_HINT` suffix stays.
    - Unit test: the shrunk counterexample, a second category field, no longer claims a bar or a pie; a category with 7 distinct values says `no pie`
    - _Requirements: 5.9, 5.10, 5.11_

- [x] 4. Re-measure the mutants
  - [x] 4.1 Run the 13 mutants on a fresh scratch copy (again without `tests/power-bundle.test.mjs`) against the suite with the new tests and the fix. Kill each survivor with a test, or record it as an equivalent mutant with the reason.
    - Done. After the new tests and the fix, 13 of 13 mutants are killed.
    - _Requirements: 1.2, 2.1, 4.8, 5.1_
  - [x] 4.2 Write `.kiro/specs/generate-dashboard-tool/results.md`: the properties and what each checks, each bug found with its shrunk counterexample and its fix, the before and after mutation scores, and any equivalent mutants
    - Results are in `results.md`: 5 of 13 killed before, 13 of 13 after.
    - _Requirements: 4.8, 5.1_

- [x] 5. Rebuild and verify
  - [x] 5.1 `npm run build:power`, then run `tests/power-bundle.test.mjs` (`mcp/hibeam-server.mjs` imports `generator.js`, so the bundle is stale after the fix)
    - Done. `npm run build:power` ran and `tests/power-bundle.test.mjs` passes.
    - _Requirements: 8.1, 8.2_
  - [x] 5.2 `npm run check && npm test`
    - `npm run check` passes.
    - `npm test` has one failure, in `tests/kpi-alerts-and-status-colours-p7-unknown.test.mjs`. That test belongs to another area and is not part of this spec.
    - _Requirements: 8.2_

- [x] 6. Final checkpoint: all tests pass, ask the user if questions arise.
  - All tests for this spec pass. The one failing test in the full suite is the other-area test named in task 5.2.

## Notes

- Order matters: the baseline (task 1) comes before any new test, and the property tests (task 2) come before the fix, so P3 failing is the evidence for task 3. `npm test` is expected to be red between tasks 2.4 and 3.4.
- Requirement wording gaps recorded in the design (5.1 "outside the first 3 Measures", "first 100 rows" versus "first 100 plain-object rows", `%` versus `%)` in the Rate definition) are fixed in `requirements.md` separately, not here.
- Requirement 1.8 has no test, as the design explains.
- The fake fetch helper is `tests/generate-dashboard-tool-fake-fetch.mjs`.
- The pinned counterexample tests are at the end of `tests/generator-explain.test.mjs`.
- Mutation results are in `results.md`. 13 of 13 mutants are killed after the work, and 5 of 13 were killed before.
- `npm run build:power` is done and `tests/power-bundle.test.mjs` passes.
- `npm run check` passes.
- `npm test` has one failure, in `tests/kpi-alerts-and-status-colours-p7-unknown.test.mjs`. It belongs to another area.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "2.7"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3"] },
    { "id": 6, "tasks": ["3.4"] },
    { "id": 7, "tasks": ["4.1"] },
    { "id": 8, "tasks": ["4.2"] },
    { "id": 9, "tasks": ["5.1"] },
    { "id": 10, "tasks": ["5.2"] },
    { "id": 11, "tasks": ["6"] }
  ]
}
```
