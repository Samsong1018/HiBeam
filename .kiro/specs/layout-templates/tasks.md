# Implementation Plan: Layout Templates

## Overview
Measure first, then test, then fix. A mutation baseline comes before any new test. Eight property tests and example tests follow. Fixes happen only where a property fails on the real code. Four fix tasks were needed, and results.md records them. A second mutation run and `results.md` close the work.

## Code style note
This is a retroactive spec. The feature code already exists. Everything here is frontend code: normal camelCase and K&R braces, `h()` for DOM, no `innerHTML`. Pure logic stays in `Web/frontend/scripts/editor/template.js` so `tests/` can import it. Fixes touch that file, plus one own-key read in `home/import.js`. Do not weaken or delete an existing test.

## Tasks

- [x] 1. Baseline mutation score (before any new test)
  - [x] 1.1 Write `tools/mutants/layout-templates.json` with 8 to 12 mutants of `Web/frontend/scripts/editor/template.js`, in the `{ file, find, replace, note }` format of `tools/mutation-experiment.mjs`
    - Each `find` must match exactly once. Cover slug cut length, the `source` fallback, suffix counter, placeholder regex bounds, known-id skip in `templateSlots`, unmapped to `''` in `fillTemplate`, the `typeof === 'string'` check, first-unused choice in `suggestMapping`, the size limit and the `widgets` check in `parseTemplate`.
    - _Requirements: 2.1, 2.2, 2.4, 2.6, 4.3, 5.2, 5.4, 6.4, 7.2, 7.4_
  - [x] 1.2 Copy the working tree to a scratch directory, run `node tools/mutation-experiment.mjs --root <scratch> --mutants tools/mutants/layout-templates.json`, and save the markdown table as the "before" table (recorded in task 7)
    - Do this before tasks 2 to 4 add any test or fix.
    - Files: `tools/mutants/layout-templates.json`

- [x] 2. Property tests (written by the `pbt-writer` agent from design.md)
  - Arbitraries include exact boundaries: empty names, 40-character names, 41-character names, 64-character ids, 65-character ids, and text of exactly 1 MiB and 1 MiB plus one.
  - [x] 2.1 Property 1: export strips ids
    - **Property 1: Export strips ids** · **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7** · `tests/layout-templates-p1-export-strips-ids.test.mjs`
    - Draw source ids from a set a slug cannot contain (uppercase or `_`) until the decision on suspicion (e) is made.
  - [x] 2.2 Property 2: placeholder names are unique and valid
    - **Property 2: Placeholder names are unique and valid** · **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7** · `tests/layout-templates-p2-placeholder-names.test.mjs`
    - Include the fixed case `Metrics`, `Metrics`, `Metrics 2` and the case of a source named `source 2`.
  - [x] 2.3 Property 3: export then import round trip
    - **Property 3: Export then import round trip** · **Validates: Requirements 3.1, 3.2, 3.3** · `tests/layout-templates-p3-round-trip.test.mjs`
  - [x] 2.4 Property 4: slots
    - **Property 4: Slots** · **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6** · `tests/layout-templates-p4-slots.test.mjs`
  - [x] 2.5 Property 5: fill
    - **Property 5: Fill** · **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8** · `tests/layout-templates-p5-fill.test.mjs`
  - [x] 2.6 Property 6: name matching
    - **Property 6: Name matching** · **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6** · `tests/layout-templates-p6-name-matching.test.mjs`
  - [x] 2.7 Property 7: parse totality
    - **Property 7: Parse totality** · **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7** · `tests/layout-templates-p7-parse-totality.test.mjs`
  - [x] 2.8 Property 8: hostile import
    - **Property 8: Hostile import** · **Validates: Requirements 7.8, 7.9** · `tests/layout-templates-p8-hostile-import.test.mjs`

- [x] 3. Example tests in `tests/template.test.mjs` (add cases only, weaken nothing)
  - [x] 3.1 Requirement 8: both real files
    - `APP1/dashboard.template.json` and `APP2/dashboard.template.json` pass `parseTemplate`, keep their widget count through `normalizeDashboard`, list only placeholder slots, and export again to the same slots.
    - A search of `Web/` finds no mention of APP1, APP2, Homelab Ops or Monthly Money Report.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
  - [x] 3.2 Requirement 9: read the DOM files as text
    - In `Web/frontend/scripts/home/import.js`: the `file.size` check comes before `file.text()`, there is no `innerHTML`, a 401 redirects to `/login`, and the board name is cut to 80 characters.
    - In `Web/frontend/scripts/view/export.js`: no `innerHTML`, and the file name replaces `/ \ : * ? " < > |`.
    - _Requirements: 9.1, 9.3, 9.5, 9.6, 9.7_

- [x] 4. Fix tasks for defects the properties confirmed
  - Fixes are in `Web/frontend/scripts/editor/template.js`, except the own-key read in `Web/frontend/scripts/home/import.js` (4.3). Each shrunk counterexample is pinned by a unit test in `tests/template.test.mjs`. Property 3 was rerun after each fix.
  - [x] 4.1 Placeholder names (results.md bugs 1, 2 and 8)
    - A suffixed placeholder was longer than 40 characters, a suffix could land on another source's own name (including placeholders already in the board), and `slugify` could end in a hyphen after the cut.
    - Fix: keep a set of used names seeded with existing placeholders, try `-2`, `-3` until one is free, cut the base so that name plus suffix is at most 40, and remove a trailing hyphen after the cut.
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 1.7_ · Property 2
  - [x] 4.2 `fillTemplate` and malformed bindings (bug 3)
    - A `null` binding threw and a binding that was `0` became `{ sourceId: '' }`. Fix: bindings that are not objects are left as they were, and the mapping is read with `Object.hasOwn`.
    - _Requirements: 5.5, 5.7_ · Property 5
  - [x] 4.3 `suggestMapping` and own-key reads (bug 4, 4b)
    - `suggestMapping` threw on a `null` source or slot and lost a slot called `__proto__`. Fix: skip malformed entries and build the result with `Object.fromEntries`. In `Web/frontend/scripts/home/import.js`, read `mapping[slot.key]` for own keys only.
    - _Requirements: 6.5, 6.6_ · Property 6
  - [x] 4.4 Hostile keys and widget types in `parseTemplate` (bugs 5, 6 and 7)
    - `__proto__` keys reached widget configs, a widget `type` such as `constructor` crashed the normalizer, and `toString` or `valueOf` keys with object values crashed it.
    - Fix: `parseTemplate` drops `__proto__`, `constructor`, `toString` and `valueOf` keys at any depth and sets an inherited-property `type` to `''`. The root cause in `model.js` was fixed in the final pass: `normalizeWidget` uses `Object.hasOwn(WIDGET_TYPES, raw?.type)`, `int` no longer throws on an unreadable value, a `color` that is not a string falls back to `c1`, and config values that cannot be read as text are replaced by the widget default. Tests are in `tests/gauge-status.test.mjs`.
    - _Requirements: 7.8, 7.9_ · Property 8
  - The decision on suspicion (e) (placeholder text containing an id) is recorded in `results.md`. It is not a task.

- [x] 5. Check requirement 9.8 by reading code
  - [x] 5.1 Read `Web/frontend/scripts/view/main.js` and the registry it uses (`public-registry.js`). Confirmed: `registry.byId(id)` makes no network request when the layout is exported, so 9.8 holds and no code changed. Recorded in `results.md`. Change code only if it fails, and then raise it with the owner first.
    - _Requirements: 9.8_

- [x] 6. Mutation score after
  - [x] 6.1 Make a fresh scratch copy of the working tree (with tasks 2 to 4 done), run the same `tools/mutants/layout-templates.json`, and save the "after" table

- [x] 7. Write `.kiro/specs/layout-templates/results.md`
  - [x] 7.1 Record the properties and their result, each bug with its shrunk counterexample and fix, the before and after mutation tables, the 9.8 answer, and the decision needed on suspicion (e)
    - A suspicion that no property confirmed is reported as null, not left out.

- [x] 8. Final checkpoint: `npm run check && npm test` pass
  - Rebuild the power bundle if `tests/power-bundle.test.mjs` says it is stale.

## Notes

- Tasks marked with `*` are optional. None are marked here, because this spec exists to produce test evidence.
- Tasks 1.2 and 6.1 run the mutation tool on a scratch copy, never on the working tree.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8"] },
    { "id": 3, "tasks": ["3.1", "3.2", "5.1"] },
    { "id": 4, "tasks": ["4.1", "4.2"] },
    { "id": 5, "tasks": ["4.3", "4.4"] },
    { "id": 6, "tasks": ["6.1"] },
    { "id": 7, "tasks": ["7.1"] },
    { "id": 8, "tasks": ["8"] }
  ]
}
```
