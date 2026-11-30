# Implementation Plan: Chart Options

## Code style note
Frontend code: camelCase, K&R braces, no `innerHTML`, no build step. Test files are ES modules and follow `tests/table-format-p*.test.mjs`.

## Tasks

- [x] 1. Retroactive spec
  - [x] 1.1 Read the code, its tests and git history; write requirements, design and tasks
    - _Requirements: 11.1_
- [x] 2. Mutation baseline before new tests
  - [x] 2.1 Write 12 mutants to `tools/mutants/chart-options.json`; run them on a scratch copy of the tree
    - _Requirements: 11.2_
- [x] 3. Property tests
  - [x] 3.1 Property 1: compact axis values, `tests/chart-options-p1-axis-compact.test.mjs`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - [x] 3.2 Property 2: sort and top N, `tests/chart-options-p2-bar-sort.test.mjs`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 3.3 Property 3: pie fold, `tests/chart-options-p3-pie-fold.test.mjs`
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 3.4 Property 4: time axis, `tests/chart-options-p4-time-axis.test.mjs`
    - _Requirements: 5.3, 5.4, 5.5, 5.6_
  - [x] 3.5 Property 5: bucketing, `tests/chart-options-p5-bucket-rows.test.mjs`
    - _Requirements: 5.1, 5.2_
  - [x] 3.6 Property 6: gauge fraction, `tests/chart-options-p6-gauge-fraction.test.mjs`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 3.7 Property 7: gauge tone, `tests/chart-options-p7-gauge-tone.test.mjs`
    - _Requirements: 6.4_
  - [x] 3.8 Property 8: uptime strip, `tests/chart-options-p8-uptime-strip.test.mjs`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 3.9 Property 9: combo categories, `tests/chart-options-p9-combo-categories.test.mjs`
    - _Requirements: 10.1, 10.2, 10.3_
  - [x] 3.10 Example tests through a stubbed Chart.js: zero baseline, ticks, combo options, `spanGaps`, `tests/chart-options-adapter.test.mjs`
    - _Requirements: 2.1, 2.2, 10.3, 10.4_
- [ ] 4. Fixes for what the properties found (details in `results.md`)
  - [x] 4.1 `formatAxisValue` no longer prints `-0`; unit test in `tests/chart-options.test.mjs`
    - _Requirements: 1.5_
  - [x] 4.2 `foldPieSlices` never reuses a kept slice name for Other; unit test in `tests/chart-options.test.mjs`
    - _Requirements: 4.4_
  - [x] 4.3 `gaugeFraction` clamps before it divides; unit test in `tests/gauge-status.test.mjs`
    - _Requirements: 6.1_
  - [x] 4.4 `uptimeText` floored a float (57 of 100 read 56%). Fixed in `status-strip.js` by adding `1e-9` before the floor. The `todo` markers on the property and the unit test are removed, and both run.
    - _Requirements: 7.4_
- [x] 5. Mutation score after
  - [x] 5.1 Run the same mutants on a fresh scratch copy
    - _Requirements: 11.2_
- [x] 6. Write `results.md`
  - _Requirements: 11.2_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "3.9", "3.10"] },
    { "id": 3, "tasks": ["4.1", "4.2", "4.3", "4.4"] },
    { "id": 4, "tasks": ["5.1"] },
    { "id": 5, "tasks": ["6"] }
  ]
}
```
