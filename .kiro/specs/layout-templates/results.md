# Results: layout-templates

The feature was first built with Claude Code. This file records the Kiro work against the retroactive spec: eight property tests, the bugs they found, the fixes, and a mutation score before and after.

## Properties

| # | Property | Test file | Result on the original code |
|---|---|---|---|
| 1 | Export removes every source id and changes nothing else | `tests/layout-templates-p1-export-strips-ids.test.mjs` | passed |
| 2 | Placeholder names are unique, valid and deterministic | `...-p2-placeholder-names.test.mjs` | failed (bugs 1, 2) |
| 3 | Export then import gives the board back | `...-p3-round-trip.test.mjs` | passed |
| 4 | Slots are distinct, in first-use order, never throw | `...-p4-slots.test.mjs` | passed |
| 5 | Fill changes only source ids, unmapped means empty | `...-p5-fill.test.mjs` | failed (bug 3) |
| 6 | Name matching never reuses a source | `...-p6-name-matching.test.mjs` | failed (bug 4) |
| 7 | parseTemplate returns a definition or a TemplateError | `...-p7-parse-totality.test.mjs` | passed |
| 8 | A hostile file never throws and never pollutes | `...-p8-hostile-import.test.mjs` | failed (bugs 5, 6, 7) |

Requirement 8 (APP templates) and Requirement 9 (the two pages) are example tests in `tests/template.test.mjs`. Requirement 9 is checked by reading the source text, because there are no DOM tests.

## Bugs found and fixed

All fixes are in `Web/frontend/scripts/editor/template.js`, except bug 4b in `home/import.js`. Each counterexample is pinned by a unit test in `tests/template.test.mjs`.

1. **A suffixed placeholder was longer than 40 characters.** Counterexample: two sources both named `x` repeated 40 times. The second became `{{xxxx...x-2}}` (42 characters), which `placeholderName` does not accept, so on import it showed as "Unknown source". Fix: the base is cut so that name plus suffix is at most 40.
2. **A suffix could land on another source's own name.** Counterexamples: `Metrics`, `Metrics`, `Metrics 2` gave `metrics-2` twice. An existing `{{metrics}}` placeholder next to a source named `Metrics` also collided (both became `{{metrics}}`). I checked both cases against the original file from git. A source named `source 2` next to an unnamed one did not collide, so the unit test for that case is a guard, not a regression test. Fix: `toTemplate` keeps a set of used names, seeded with the placeholders already in the board, and tries `-2`, `-3` until one is free. Round trip (P3) also depends on this, because two ids sharing a placeholder cannot be told apart on import. P3 did not fail on the original code because its generator did not reach these names often enough. P2 does.
3. **`fillTemplate` rewrote or threw on a bad binding.** Counterexamples: a `null` binding threw a TypeError, and a binding that was the number `0` became `{ sourceId: '' }`. The import page normalizes first, so this was not reachable from the page. Fix: bindings that are not objects are left as they were, and the mapping is read with `Object.hasOwn`.
4. **`suggestMapping` threw on a `null` source or slot, and lost a slot called `__proto__`.** Counterexample: slot `__proto__` and a source named `Proto`. Assigning `mapping['__proto__']` is ignored, so the match never appeared. Fix: it skips malformed entries and builds the result with `Object.fromEntries`. I checked the `null` throws against the original file. 4b: `import.js` read `mapping[slot.key]`, so a slot keyed `constructor` would get an inherited function as its preselected value (read from the code, not run, because there is no DOM test). It now reads own keys only.
5. **A file with a `__proto__` key put that key into a widget config.** Counterexample: a binding or config with `"__proto__": ""`. `normalizeWidget` spreads the config, and a spread keeps the key as an own property. It did not change `Object.prototype`. Fix: `parseTemplate` drops `__proto__` and `constructor` keys at any depth while parsing.
6. **A widget `type` naming an inherited property crashed the normalizer.** Counterexample: `"type": "constructor"`. `WIDGET_TYPES[type]` finds `Object`, and `normalizeWidget` then throws on `def.size.w`. On the import page the user saw "Couldn't read your sources · Cannot read properties of undefined". Fix: `parseTemplate` sets such a type to `''`, which the normalizer drops and the page already reports ("N items aren't widgets HiBeam knows"). The root cause is now fixed too, in the final pass: `normalizeWidget` uses `Object.hasOwn(WIDGET_TYPES, raw?.type)`, so `constructor`, `toString` and `hasOwnProperty` are dropped like any unknown type. The server rejects such a type already (`z.enum`), so only the import path was exposed.
7. **A key called `toString` or `valueOf` with an object value crashed the normalizer.** Counterexample: `"x": {"toString": {}}` on a widget. `Number()` and `String()` throw while converting it. Fix: `parseTemplate` drops these keys too. The root cause was fixed in `model.js` in the final pass. `int` caught `Number()` throwing on such a value, a non-string `color` no longer reaches the colour regex, and any config value that `String()` cannot read is replaced by the widget's default before the per-widget normalizers run. A test builds `{"toString":{}}` into every default config key of every widget type and normalizes it without a throw (`tests/gauge-status.test.mjs`). It only reaches top-level config keys, nested values inside other objects are not covered.
8. **`slugify` could end in a hyphen.** Counterexample: 39 letters, a space, then `b`. The cut at 40 characters left a trailing `-`. The Glossary says a slug is trimmed. Fix: the trailing hyphen is removed after the cut. This is a small change to names, only for names that were cut exactly there.

Requirement 8.5 said nothing in `Web/` mentions APP1 or APP2. That was wrong about the pages: `login.html` and `home.html` name them in help text and alt text. No script does. The test checks scripts only. The requirement should say "no script".

Requirement 7.9 named `__proto__` and `constructor`. The fix also drops `toString` and `valueOf` (bug 7), so the requirement should list all four.

## Null findings

- Property 1: export never leaked an id, never mutated its input, and changed nothing except `sourceId` values.
- Property 4: `templateSlots` never threw on arbitrary JSON.
- Property 7: `parseTemplate` never threw anything but a `TemplateError`. The 1 MiB limit is exact (a file of exactly 1048576 characters is accepted, one more is rejected).
- Requirement 9.8: export makes no network request. `byId` is an in-memory lookup in both the editor registry (`sources.js`) and the public registry.
- Both APP templates still import with every widget kept.
- A limit that remains: `parseTemplate` counts characters and the dialog counts bytes (`file.size`). The dialog check comes first, so the page is covered. A caller of `parseTemplate` alone could pass up to about 3 MB of multi-byte text. Not changed.

## Mutation scores

12 mutants of `template.js`, saved in `tools/mutants/layout-templates.json`. Three mutants had to be re-worded for the fixed code because the line they edit changed. The original file is `tools/mutants/layout-templates-before.json`. The mutants mean the same thing in both runs.

The property suite is the files named `-p<N>-` that import `template.js`. The example suite is the other tests that import it, which is `tests/template.test.mjs`. That file also gained the example tests above, so the "example" column after includes them. Before, the property suite was empty.

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 2 |
| Killed by example tests only | 8 | 0 |
| Killed by both | 0 | 10 |
| Survived | 4 | 0 |

Before: 8 of 12 killed. After: 12 of 12 killed.

Before, the four survivors were: slug cut at 41, placeholder limit 39, a file of exactly 1 MiB rejected, and a count aggregation still listing `yField`. After, mutants 9 (the 1 MiB boundary) and 11 (count and `yField`) are killed only by the property tests. Mutant 12 (unnamed numbering) survived the property suite until P2c was added. The example suite caught it before.

Full tables: `scratchpad/kiro3/copies/layout-before.md` and `layout-after.md` in the scratch directory.

## Final run

`npm run check`: Syntax OK. `npm test`: 871 tests, 3 failures, all outside this area (two `generator` Property 3 tests and `power-hibeam/server.mjs matches a fresh build`). Other sessions are editing those files.
