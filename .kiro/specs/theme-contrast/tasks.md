# Implementation Plan: Theme Contrast

## Code style note
Test helper and tests are ES modules in `tests/`. The only product file that changes is `Web/frontend/style/style.css`, token values only.

## Tasks

- [x] 1. The contrast checker
  - [x] 1.1 `tests/theme-contrast-helpers.mjs`: CSS reading, `var()` resolution, colour parsing (hex, rgb, hsl, oklch), contrast, distance, the list of pairs
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.4_

- [x] 2. Baseline mutation score
  - [x] 2.1 Write `tools/mutants/theme-contrast.json` (12 mutants of the helper and the token values), run it on a scratch copy before any new test, save the table
    - _Requirements: 6.2_

- [x] 3. Property tests
  - [x] 3.1 Property 1: every pair meets its threshold in all three themes
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3_ · `tests/theme-contrast-p1-pairs.test.mjs`
  - [x] 3.2 Property 2: the contrast function
    - _Requirements: 2.1, 2.2, 2.3, 2.4_ · `tests/theme-contrast-p2-function.test.mjs`
  - [x] 3.3 Property 3: chart colours stay apart
    - _Requirements: 5.1_ · `tests/theme-contrast-p3-chart-distance.test.mjs`
  - [x] 3.4 Property 4: colour formats agree
    - _Requirements: 1.3, 1.4_ · `tests/theme-contrast-p4-formats.test.mjs`
  - [x] 3.5 Property 5: token resolution follows the cascade
    - _Requirements: 1.1, 1.2, 1.5_ · `tests/theme-contrast-p5-cascade.test.mjs`

- [x] 4. Fix failing tokens
  - [x] 4.1 For each pair a property reports, change the token in `style.css` as little as needed and add a unit test pinning the old failing value
    - _Requirements: 4.2, 4.3, 6.1, 6.2_ · `tests/theme-contrast.test.mjs`

- [x] 5. After mutation score
  - [x] 5.1 Run the same mutants on a fresh scratch copy and save the table
    - _Requirements: 6.2_

- [x] 6. Look at it
  - [x] 6.1 Screenshots of a board in each theme with the local `style.css` served over the live site, and check them by eye
    - _Requirements: 6.1_

- [x] 7. Results
  - [x] 7.1 `.kiro/specs/theme-contrast/results.md`: properties, findings, token changes, mutation scores before and after
    - _Requirements: 6.2_

- [x] 8. Final check
  - [x] 8.1 `npm run check` and `npm test`
