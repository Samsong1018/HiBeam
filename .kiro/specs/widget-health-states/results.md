# Results: Widget Health States

## Properties

Seven properties, each in `tests/widget-health-states-p<N>-*.test.mjs` (35 tests). All pass on the fixed code.

| # | Property | Result |
|---|---|---|
| 1 | Timestamps round-trip (ISO, offsets, nginx, epoch s and ms, cut-offs at 1e9, 1e12, 1e14) | pass |
| 2 | Parsing is total and refuses impossible dates | **failed on the original code, fixed** |
| 3 | Quiet exactly past the window (at the window, one ms either side, any row order, future times) | pass |
| 4 | Which column is used (set field, no fallback, 80% rule, 25-row sample, normalize idempotent) | **failed on seed -1423498428 (a config value that cannot be read), fixed** |
| 5 | Wording of `ageText` and `quietText` | pass |
| 6 | One state, worst first (error, empty, missing, ready; quiet only when ready) | pass |
| 7 | A failed refresh keeps the last rows | pass |

## Bug found: impossible dates roll over (Property 2)

`parseTime` checked the shape of a timestamp but not whether the date exists. `Date.parse` and `Date.UTC` roll an impossible date into the next month or day instead of rejecting it.

Counterexamples, run by hand on the original code:

- `2026-02-31` read as 3 March 2026.
- `31/Feb/2026:10:00:00` read as 3 March 2026, 10:00.
- `99/Nov/2026:99:99:99 +0000` read as a real time in February 2027.
- `24/Nov/2026:10:00:00 +9999` read as a time shifted by 99 hours.
- Day `00` in an nginx timestamp read as the last day of the month before.

Why it matters: the ISO branch already refused hour 25 or minute 60 (`Date.parse` returns NaN for those), so ISO and nginx text were treated differently. A log line with a bad date would have set the "last heard" time to a wrong day, and a widget could look alive or quiet by mistake.

Fix (`quiet.js`): after the pattern matches, check month 1 to 12, day against the month length (leap years included), hour, minute and second, and for nginx the zone offset (hours up to 23, minutes up to 59). Out of range gives `null`. `24:00:00` stays valid for ISO, as before. Unit test: "parseTime refuses dates and clock times that do not exist" in `tests/quiet.test.mjs`.

`data.js` wraps `parseTime`, so charts and the uptime strip also stop reading impossible dates. The full suite shows no change in their tests.

## Bug found: unreadable config values throw (Property 4)

The Property 4 test about `normalizeQuietConfig` failed on a rare seed, `-1423498428`, with the counterexample `[{"quietAfter":{"toString":false}}]`. `normalizeQuietConfig` called `Number()` on `config.quietAfter`. `Number()` throws a `TypeError` ("Cannot convert object to primitive value") for an object whose `toString` is not a function and whose `valueOf` gives no primitive, such as `{"toString":{}}` or `{"toString":false}`. A saved board is JSON, so such a value can be in it. `{"valueOf":{}}` alone does not throw, because `toString` still works. The same class was fixed earlier in `semantic.js` (`toneOf`) and `model.js` (`int`, `unreadable`).

Fix: new `Web/frontend/scripts/editor/safe.js` with `safeNumber` (`Number()` or `NaN`) and `safeText` (`String()` or a fallback). `normalizeQuietConfig` now reads `quietAfter` through `safeNumber`, so the default (0, off) comes back. `quietField` was already safe (it checks `typeof`).

Tests: "normalizeQuietConfig gives the default for a quietAfter or quietField that cannot be read" and the `safeNumber`/`safeText` test, both in `tests/quiet.test.mjs`. The Property 4 file now runs the property twice, once random and once with `seed: -1423498428`. I put the old `Number()` back by hand and both failed, then restored the fix.

### Sweep for the same pattern

I grepped `editor/` and `view/` for `Number(`, `String(`, template literals, `+`, `parseFloat`/`parseInt`, `.toString` and `.trim()` and read each hit that could see a config field, a binding field or a row value.

Changed (each now uses `safeNumber` or `safeText`, with a test in the file named):

- `quiet.js` `normalizeQuietConfig`, `config.quietAfter` (`quiet.test.mjs`, p4)
- `gauge.js` `normalizeGaugeConfig`, `config.decimals` (`gauge-status.test.mjs`)
- `status-strip.js` `normalizeStatusConfig`, `config.slots`; `isBlank`, row values (`gauge-status.test.mjs`)
- `data.js` `groupSeries`, the x row value (falls back to the "—" label); `formatNumber`, `decimals` (`editor.test.mjs`)
- `semantic.js` `isToneColumn`, the field name (`semantic.test.mjs`)
- `lint.js` `text()` (titles and field names in messages) and the `quietAfter` check (`lint.test.mjs`)
- `template.js` `slugify`, `placeholderName`, and the `quietAfter` check in `fieldsUsed` (`template.test.mjs`)
- `widget-render.js` table `limit` (no Node test: DOM file; same one-line change as the others)
- `dom.js` `h()`: child text and attribute values, which receive row values in table cells (no Node test: needs `document`)

Checked and left alone:

- `model.js` `int`, `unreadable`, `normalizeWidget`: already fixed; every top-level config value that is unreadable is replaced by the default before the sub-normalizers run.
- `model.js` `setName`: the name comes from the name input, not from a saved definition (the loader uses `str`).
- `semantic.js` `httpTone` and `toneOf`: `toneOf` wraps `String()` in try/catch and passes a string on.
- `data.js` `toNumber`, `thresholdValue`, `formatCellValue`, `parseTime` users: check `typeof` before `Number()`, `trim()` or a regex, so an object returns `null` without being converted.
- `table-format.js` `parseNumeric` and `formatTableCell`: `String(value)` runs only after `parseNumeric` accepted a string.
- `status-strip.js` `statusStrips` `String(row[xField])` and `String(value)`: reached only after `isBlank` is false, which means `safeText` already read the value.
- `generator.js` `fieldTitle`, `cut`, `inline` and the explanation templates: they see field names from `Object.keys` (strings) and numbers the code counted.
- `widget-render.js` and `render-gauge-status.js` template literals with `b.yField`, `config.title`, `source.name`: these are strings after `normalizeBinding` and `str`, so I assumed the loader runs first. I did not check every call path.
- `charts.js`, `inspector*.js`, `source-panel.js`, `source-file.js`, `source-types.js`, `main.js`, `api.js`, `push-help.js`, `generate-dialog.js`, `canvas.js`, `combo.js`, `fit-rows.js`, `store.js`, `autosave.js`: values come from form inputs, the DOM, or numbers and ids the code made. I did not audit `inspector.js` string handling of `config[key]` beyond reading the grep hits.
- `view/*`: `branding.js` checks `typeof`; `export.js` and `layout.js` format numbers and names the code made. `view/main.js` template literals use `dash.name` and `widget.config.title` after normalization (same assumption as above).

## Other findings

- Property 6 ("odd input never throws") failed once on my own new `findMissingField` when `needed[i]` was not an array. I fixed it before moving on. It was never in the shipped code.
- Null findings: the quiet window boundary, epoch cut-offs, the 80% rule, the 25-row sample, the state order, unreachable beating stale, and keeping the last rows all matched the intended behaviour. No other bug beyond the two above.
- `ageText(NaN)` returns `NaN days`, and `ageText(Infinity)` returns `Infinity days`. Callers only pass `now` minus a parsed time, which is always finite, so I left it. Not tested.
- If a source rejects with a falsy value (`undefined`), `loadRows` would return `{ error: undefined }` and the widget would try to draw with no rows. The registries always reject with an `Error`, so this does not happen today. Not changed.
- Requirement 6 (message wording, "Try again", `role="alert"`) is in DOM code that Node can't import. It has no test. I checked it by reading `widget-render.js` after the change: the strings, the retry argument and the `is-error` tone are as before. I did not run it in a browser.

## Refactor

`keepLastRows`, `findMissingField` and `widgetHealth` are new pure functions in `quiet.js`. `widget-render.js` calls them in place of the inline checks (`missingField` and `quietCheck` are gone). The order of checks, messages and buttons are as before.

## Mutation scores

12 hand-written mutants of `Web/frontend/scripts/editor/quiet.js` in `tools/mutants/widget-health-states.json`, run with `tools/mutation-experiment.mjs` on scratch copies of the working tree.

### Before (original code, no new tests)

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | editor/quiet.js | quiet at exactly the window (boundary > became >=) | survived | killed |
| 2 | editor/quiet.js | epoch seconds lower bound off by one | survived | survived |
| 3 | editor/quiet.js | epoch ms upper bound off by one | survived | survived |
| 4 | editor/quiet.js | lastSeen returns the oldest timestamp, not the newest | survived | killed |
| 5 | editor/quiet.js | time column needs more than 80% parseable, not 80% | survived | survived |
| 6 | editor/quiet.js | age switches to days one hour late | survived | survived |
| 7 | editor/quiet.js | auto-detected column wins over the chosen quietField | survived | killed |
| 8 | editor/quiet.js | quiet check no longer off when quietAfter is 0 | survived | killed |
| 9 | editor/quiet.js | stale and unreachable wording swapped | survived | killed |
| 10 | editor/quiet.js | last-heard age computed backwards | survived | killed |
| 11 | editor/quiet.js | nginx timezone offset sign flipped | survived | killed |
| 12 | editor/quiet.js | one minute reads as under a minute | survived | survived |

Mutants run: 12 of 12

| Outcome | Count |
|---|---|
| Killed by property tests only | 0 |
| Killed by example tests only | 7 |
| Killed by both | 0 |
| Killed by neither (survived) | 5 |

### After (fixed code, new tests)

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | editor/quiet.js | quiet at exactly the window (boundary > became >=) | killed | survived |
| 2 | editor/quiet.js | epoch seconds lower bound off by one | killed | survived |
| 3 | editor/quiet.js | epoch ms upper bound off by one | killed | survived |
| 4 | editor/quiet.js | lastSeen returns the oldest timestamp, not the newest | killed | killed |
| 5 | editor/quiet.js | time column needs more than 80% parseable, not 80% | killed | survived |
| 6 | editor/quiet.js | age switches to days one hour late | killed | survived |
| 7 | editor/quiet.js | auto-detected column wins over the chosen quietField | killed | killed |
| 8 | editor/quiet.js | quiet check no longer off when quietAfter is 0 | killed | killed |
| 9 | editor/quiet.js | stale and unreachable wording swapped | killed | killed |
| 10 | editor/quiet.js | last-heard age computed backwards | killed | killed |
| 11 | editor/quiet.js | nginx timezone offset sign flipped | killed | killed |
| 12 | editor/quiet.js | one minute reads as under a minute | killed | survived |

Mutants run: 12 of 12

| Outcome | Count |
|---|---|
| Killed by property tests only | 6 |
| Killed by example tests only | 0 |
| Killed by both | 6 |
| Killed by neither (survived) | 0 |

Notes on the numbers:

- Before: 7 of 12 mutants were killed, all by example tests. 5 survived: the epoch seconds and milliseconds limits, the 80% rule, the day cut-over in `ageText`, and "one minute".
- After: all 12 are killed, 6 only by the new property tests (the same 5 that survived, plus the boundary `>` to `>=` one) and 6 by both.
- Mutant 1 (`>` to `>=`) was killed by the example suite before and survived it after. The only test that can see it there is a random property inside `tests/quiet.test.mjs`, which hits the exact window by chance. The new Property 3 hits it every run.
- The tool's "property suite" counts every `*-p<N>-*` test that reaches `quiet.js` through `data.js`. Before and after, the other property tests in that group (`generator-p6`, `table-format-p1`, `table-format-p2`) did not kill any of these mutants. All property kills after come from `widget-health-states-p*`.
- For the after run I removed, in the scratch copy only, tests that other sessions were adding at the same time (`chart-options-*`, `kpi-alerts-and-status-colours-*`, `theme-contrast-*`), so the comparison with the before run is like for like. Two of them were failing for reasons outside this area. Those files are untouched in the repository.
- The new functions (`keepLastRows`, `findMissingField`, `widgetHealth`) have no mutants in the file. The 12 mutants are the same before and after, as asked.
