# Implementation Plan: KPI alerts and status colours

## Code style note
Frontend code: camelCase, K&R braces, no framework, no build step. Tests use `node:test` and `fast-check`. The mutants for the measurement are in `tools/mutants/kpi-alerts-and-status-colours.json`.

## Tasks

- [x] 1. Read the code, tests and git history, and write the spec
  - [x] 1.1 requirements.md, design.md, tasks.md
    - _Requirements: all_

- [x] 2. Baseline mutation score before any new test
  - [x] 2.1 Write 12 mutants in `tools/mutants/kpi-alerts-and-status-colours.json`, run them on a scratch copy of the tree, save the table in `results.md`
    - _Requirements: 1.6, 2.2, 3.5, 3.6, 4.1, 4.2, 4.4_

- [x] 3. Property tests (one file per property)
  - [x]* 3.1 Property 1: status follows the threshold rules
    - **Property 1** · **Validates: Requirements 1.4, 1.5, 1.6, 1.7, 1.8, 1.10** · `tests/kpi-alerts-and-status-colours-p1-status.test.mjs`
  - [x]* 3.2 Property 2: severity never drops when the value gets worse
    - **Property 2** · **Validates: Requirements 1.9** · `tests/kpi-alerts-and-status-colours-p2-monotone.test.mjs`
  - [x]* 3.3 Property 3: config cleaning is total, idempotent and strict
    - **Property 3** · **Validates: Requirements 1.1, 1.2, 1.3** · `tests/kpi-alerts-and-status-colours-p3-normalize.test.mjs`
  - [x]* 3.4 Property 4: delta is the aggregate difference
    - **Property 4** · **Validates: Requirements 2.1, 2.2, 2.3, 2.4** · `tests/kpi-alerts-and-status-colours-p4-delta.test.mjs`
  - [x]* 3.5 Property 5: delta tone mirrors `higherIs`
    - **Property 5** · **Validates: Requirements 2.5, 2.6, 2.7** · `tests/kpi-alerts-and-status-colours-p5-delta-tone.test.mjs`
  - [x]* 3.6 Property 6: words and codes map to their tone
    - **Property 6** · **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5** · `tests/kpi-alerts-and-status-colours-p6-tones.test.mjs`
  - [x]* 3.7 Property 7: unknown stays uncoloured
    - **Property 7** · **Validates: Requirements 3.6, 3.7, 3.8, 3.9, 3.10, 3.11** · `tests/kpi-alerts-and-status-colours-p7-unknown.test.mjs`
  - [x]* 3.8 Property 8: only whole rows are shown
    - **Property 8** · **Validates: Requirements 4.1, 4.2, 4.3, 4.5, 4.6, 4.9** · `tests/kpi-alerts-and-status-colours-p8-whole-rows.test.mjs`
  - [x]* 3.9 Property 9: the button says how many rows are hidden
    - **Property 9** · **Validates: Requirements 4.4** · `tests/kpi-alerts-and-status-colours-p9-more-label.test.mjs`
  - [x]* 3.10 Property 10: expanding is permanent
    - **Property 10** · **Validates: Requirements 4.7, 4.8** · `tests/kpi-alerts-and-status-colours-p10-expand.test.mjs`

- [x] 4. Fix what the properties found
  - [x] 4.1 `deltaTone` read `NaN` and `Infinity` as a real move. Now any delta that is not a finite number is `'flat'`, and a unit test in `tests/kpi.test.mjs` pins it
    - _Requirements: 2.5_ · `Web/frontend/scripts/editor/kpi.js`
  - [x] 4.2 Properties 1 to 4 and 6 to 10 found nothing to fix

- [x] 5. Mutation score after the tests
  - [x] 5.1 Run the same mutants on a fresh scratch copy and save the table in `results.md`
    - _Requirements: 1.6, 2.2, 3.5, 3.6, 4.1, 4.2, 4.4_

- [x] 6. Write `results.md` and run the checkpoint
  - [x] 6.1 Properties, bugs found, before and after tables
  - [x] 6.2 `npm run check && npm test`
- [x] 7. Fix `toneOf` for objects that cannot be read as text (found by Property 7)
  - [x] 7.1 `semantic.js` returns `null` instead of throwing, with a unit test in `tests/semantic.test.mjs`
    - _Requirements: 3.6 to 3.11_ · Property 7

- [x] 99. Re-verify the retroactive spec in the IDE: run every property test for this spec
  (tests/kpi-alerts-and-status-colours-p*.test.mjs) and the pinning unit tests in tests/semantic.test.mjs and tests/kpi.test.mjs, confirm
  each property still maps to a requirement in requirements.md, and append a dated "IDE re-verification" line to results.md with the pass
  counts. Do not change source code unless a test fails.
