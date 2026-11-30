# Implementation Plan: Widget Health States

## Code style note
Frontend code: camelCase, K&R braces, no `innerHTML`, no build step. Pure logic stays in `quiet.js` so `tests/` can import it.

## Tasks

- [x] 1. Baseline
  - [x] 1.1 Write 12 mutants of `quiet.js` in `tools/mutants/widget-health-states.json` and run `tools/mutation-experiment.mjs` on a scratch copy of the tree as it was
    - _Requirements: 2.2, 3.1, 1.1_ · results in `results.md`

- [x] 2. Extract the state decision into pure functions
  - [x] 2.1 Add `keepLastRows`, `findMissingField` and `widgetHealth` to `quiet.js`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.2, 5.3_
  - [x] 2.2 Make `loadRows` and `renderData` in `widget-render.js` call them, with the same messages, order and retry buttons as before
    - _Requirements: 4.1, 4.2, 4.3, 5.1, 6.1, 6.2, 6.3_

- [x] 3. Property tests
  - [x]* 3.1 Property 1: timestamps round-trip
    - **Property 1** · **Validates: Requirements 1.1, 1.5** · `tests/widget-health-states-p1-roundtrip.test.mjs`
  - [x]* 3.2 Property 2: parsing is total and refuses impossible dates
    - **Property 2** · **Validates: Requirements 1.2, 1.3, 1.4** · `tests/widget-health-states-p2-impossible-dates.test.mjs`
  - [x]* 3.3 Property 3: quiet exactly past the window
    - **Property 3** · **Validates: Requirements 2.1, 2.2, 2.3, 2.4** · `tests/widget-health-states-p3-window.test.mjs`
  - [x]* 3.4 Property 4: which column is used
    - **Property 4** · **Validates: Requirements 2.5, 2.6, 2.7, 2.8** · `tests/widget-health-states-p4-field.test.mjs`
  - [x]* 3.5 Property 5: wording
    - **Property 5** · **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5** · `tests/widget-health-states-p5-wording.test.mjs`
  - [x]* 3.6 Property 6: one state, worst first
    - **Property 6** · **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8** · `tests/widget-health-states-p6-precedence.test.mjs`
  - [x]* 3.7 Property 7: a failed refresh keeps the last rows
    - **Property 7** · **Validates: Requirements 5.1, 5.2, 5.3** · `tests/widget-health-states-p7-keep-rows.test.mjs`

- [x] 4. Fix what the properties find
  - [x] 4.1 Property 2 found that `parseTime` rolls impossible dates over (`2026-02-31` reads as 3 March, `31/Feb/2026:10:00:00` likewise, hour 99 reads as later days). Add the calendar check to `quiet.js` and pin the counterexamples in `tests/quiet.test.mjs`
    - _Requirements: 1.3_
  - [x] 4.2 Property 4 found, on a rare seed (-1423498428, counterexample `[{"quietAfter":{"toString":false}}]`), that `normalizeQuietConfig` threw from `Number()` on an unreadable config value. Read it through `safeNumber` (new `editor/safe.js`), apply the same to the other sites that read untrusted values (see results.md), pin the case in `tests/quiet.test.mjs` and as a fixed-seed `fc.assert` in `tests/widget-health-states-p4-field.test.mjs`
    - _Requirements: 2.5, 2.6_

- [x] 5. Measure again
  - [x] 5.1 Fresh scratch copy, same mutants, save the table
    - _Requirements: 1.1, 2.2, 3.1_
  - [x] 5.2 Write `results.md`
  - [x] 5.3 `npm run check` and `npm test`
