# Implementation Plan: KPI Sparklines and Reference Lines

## Overview
This is a retroactive spec. The plan records the spec documents, runs a baseline mutation experiment, adds shared generators and six property tests, fixes whatever the properties find, reruns the mutation experiment, and writes `results.md`. All tasks are done.

## Code style note
The frontend files touched here (`kpi.js`, `data.js`, `charts.js`) use camelCase and K&R braces. Keep that style in every fix. `kpi.js` and `data.js` stay free of DOM access so `tests/` can import them. Tests are `node:test` with `node:assert/strict` and `fast-check`, with no database and no network.

**Decision on `maxPoints` (resolves the open question in design.md):** the effective `maxPoints` is `Math.max(2, Math.floor(maxPoints))` when `maxPoints` is a finite number that is at least 1. Otherwise it is `SPARK_MAX_POINTS`. So `Infinity`, `NaN`, negatives, `0` and `0.5` fall back to 60, and `1` becomes 2. This makes requirement 2.1 true as written. Task 5.2 applied it and updated design.md.

## Tasks

- [x] 1. Retroactive spec documents
  - [x] 1.1 Keep `.kiro/specs/kpi-sparklines-and-reference-lines/requirements.md` as the statement of intended behaviour
    - _Requirements: 6.1_
  - [x] 1.2 Keep `design.md` in step with the `maxPoints` decision above (the "Fixes" table and the note under it)
    - _Requirements: 2.1, 6.3_
  - [x] 1.3 This `tasks.md`
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 2. Baseline mutation experiment
  - [x] 2.1 Write `tools/mutants/kpi-sparklines-and-reference-lines-before.json` with 12 mutants over `sparklinePoints` in `Web/frontend/scripts/editor/kpi.js` and the reference line section of `Web/frontend/scripts/editor/data.js`, based on the table in design.md. Each entry has `file`, `find`, `replace` and `note`, and each `find` matches exactly once in the code as it was before the fixes
    - _Requirements: 6.2_
  - [x] 2.2 Copy the working tree to a scratch directory with `rsync` (leave out `.git` and `node_modules`, link or install the dependencies), run `tools/mutation-experiment.mjs` there against the existing tests, and write the baseline table to `.kiro/specs/kpi-sparklines-and-reference-lines/results.md`
    - _Requirements: 6.2_

- [x] 3. Shared generators
  - [x] 3.1 Create `tests/kpi-sparklines-and-reference-lines-arbitraries.mjs` (not named `*.test.mjs`) with the generators from design.md: boundary numbers, numeric strings, other values, series lengths around `SPARK_MAX_POINTS`, `maxPoints`, `width`, `height`, `pad`, reference line entries, labels with a surrogate pair at index 23 and 24, crafted objects, and `__proto__` entries built with `JSON.parse`
    - _Requirements: 1.1, 1.2, 2.1, 3.1, 4.2, 4.4, 4.5, 4.6, 5.2_

- [x] 4. Property tests and chart wiring tests (the `pbt-writer` agent writes 4.1 to 4.6 from design.md)
  - [x] 4.1 Property 1: sparkline box and count
    - **Property 1** · **Validates: Requirements 2.1, 2.2, 2.3, 2.4** · `tests/kpi-sparklines-and-reference-lines-p1-box.test.mjs`
  - [x] 4.2 Property 2: sparkline order
    - **Property 2** · **Validates: Requirements 1.2, 2.2, 2.5** · `tests/kpi-sparklines-and-reference-lines-p2-order.test.mjs`
  - [x] 4.3 Property 3: sparkline totality
    - **Property 3** · **Validates: Requirements 1.1, 2.4, 2.6, 3.1, 3.2** · `tests/kpi-sparklines-and-reference-lines-p3-total.test.mjs`
  - [x] 4.4 Property 4: reference line shape and safety
    - **Property 4** · **Validates: Requirements 4.4, 4.5, 4.6, 4.7, 4.8, 4.9** · `tests/kpi-sparklines-and-reference-lines-p4-clean-shape.test.mjs`
  - [x] 4.5 Property 5: reference line selection
    - **Property 5** · **Validates: Requirements 4.1, 4.2, 4.3** · `tests/kpi-sparklines-and-reference-lines-p5-clean-select.test.mjs`
  - [x] 4.6 Property 6: axis bounds
    - **Property 6** · **Validates: Requirements 5.1, 5.2, 5.3, 5.4** · `tests/kpi-sparklines-and-reference-lines-p6-bounds.test.mjs`
  - [x] 4.7 Example tests for requirements 5.5 and 5.6 with the `Chart` stub from `tests/chart-options-adapter.test.mjs`: a line chart with no reference lines keeps `options.scales.y` as `applyValueAxis` set it and registers no plugin; a line chart with a reference line gets the bounds and one plugin with id `hibeamThresholds`; bar and pie charts given `thresholds` get neither
    - _Requirements: 5.5, 5.6_ · `tests/kpi-sparklines-and-reference-lines.test.mjs`

- [x] 5. Fixes for defects the properties found
  All four fixes were needed (results.md bugs 1, 2 to 5, 6, and 7 and 8). Each fix added a unit test that pins the shrunk counterexample, as new cases in `tests/sparkline-thresholds.test.mjs` (existing cases stay as they are).
  - [x] 5.1 Sparkline range overflow: in `sparklinePoints`, scale with halves, `(n / 2 - lo / 2) / (hi / 2 - lo / 2)`, so `-1e308` with `1e308` gives no `NaN`
    - _Requirements: 3.1, 2.5, 2.6_ · fixed Property 3 failure (results.md bug 1)
  - [x] 5.2 Sparkline sizes, `pad`, `maxPoints` and rounding: return `null` unless `width` and `height` are finite numbers above 0, use the default 1.5 when `pad` is not finite, use the `maxPoints` decision above (`Infinity`, negatives and `0.5` fall back to `SPARK_MAX_POINTS`), and keep the unrounded number in `round2` when rounding overflows, so a box near the largest double prints no `Infinity`. Update the `maxPoints` note in design.md
    - _Requirements: 1.1, 2.1, 2.4, 3.1_ · fixed Property 1 and 3 failures (results.md bugs 2, 3, 4 and 5)
  - [x] 5.3 `thresholdBounds` overflow: use the largest double as the span when `hi - lo` overflows, and clamp both bounds to `-Number.MAX_VALUE` and `Number.MAX_VALUE`, keeping the 0 limits for all-nonnegative and all-nonpositive sets
    - _Requirements: 5.2, 5.3, 5.4_ · fixed Property 6 failure (results.md bug 6)
  - [x] 5.4 `normalizeThresholds` `-0` and labels: store `value === 0 ? 0 : value` (add `0` to the value), and after the 24-unit cut drop a trailing high surrogate
    - _Requirements: 4.4, 4.7_ · fixed Property 4 failure (results.md bugs 7 and 8)

- [x] 6. Mutation experiment after the tests and fixes
  - [x] 6.1 Copy the working tree to a fresh scratch directory with `rsync`, rewrite any mutant whose `find` no longer matches the fixed code (note each rewrite), run `tools/mutation-experiment.mjs`, and write the after table to `results.md`
    - _Requirements: 6.2_

- [x] 7. Results
  - [x] 7.1 Complete `.kiro/specs/kpi-sparklines-and-reference-lines/results.md`: one row per property with pass or fail, each finding with its shrunk counterexample and the fix task, null findings reported as null, and the before and after mutation scores
    - _Requirements: 6.2, 6.3_

- [x] 8. Checkpoint: `npm run check && npm test` pass
  - _Requirements: 6.4_

## Notes

- Tasks marked with `*` are optional test sub-tasks. All of them were done.
- The before mutants (12) live in `tools/mutants/kpi-sparklines-and-reference-lines-before.json`. The after mutants (14) live in `tools/mutants/kpi-sparklines-and-reference-lines.json`: six of the first 12 were rewritten against the fixed code, and two were added (`-0`, non-finite `pad`).
- Only `kpi.js`, the reference line section of `data.js`, and `charts.js` (if a test shows a problem) are changed. `Web/` outside those and the apps are not touched. `charts.js` was not changed.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["4.1", "4.2", "4.3", "4.4", "4.5", "4.6", "4.7"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["5.2"] },
    { "id": 7, "tasks": ["5.3"] },
    { "id": 8, "tasks": ["5.4"] },
    { "id": 9, "tasks": ["6.1"] },
    { "id": 10, "tasks": ["7.1"] },
    { "id": 11, "tasks": ["8"] }
  ]
}
```
