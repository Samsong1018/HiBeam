# Design Document: KPI Sparklines and Reference Lines

## Overview

No new modules and no new settings. This spec states the intended behaviour of three existing pure functions, adds property tests with adversarial generators, and fixes what those tests find. The code was built before this spec existed. The work here is checking it and tightening it.

| Concern | Module | Functions |
|---|---|---|
| KPI sparkline | `Web/frontend/scripts/editor/kpi.js` | `sparklinePoints`, `SPARK_MAX_POINTS` |
| Reference line cleaning and bounds | `Web/frontend/scripts/editor/data.js` | `normalizeThresholds`, `thresholdBounds`, `toNumber`, `MAX_THRESHOLDS`, `MAX_THRESHOLD_LABEL`, `THRESHOLD_TONES` |
| Reference line drawing | `Web/frontend/scripts/editor/charts.js` | `thresholdPlugin`, and the `createChart` lines that call `normalizeThresholds` and `thresholdBounds` |

`kpi.js` and `data.js` have no DOM, so `node:test` imports them directly. `charts.js` reads `document` and `window` when it loads and builds charts with the global `Chart`, so it is tested through the stub used in `tests/chart-options-adapter.test.mjs`.

The `chart-options` spec already covers the basic cases (its requirements 8.1, 9.1 and 9.2, and the tests in `tests/sparkline-thresholds.test.mjs`). This spec does not repeat them. It adds hostile inputs: values near `Number.MAX_VALUE`, ranges that overflow when subtracted, non-finite sizes, odd types, surrogate pairs and prototype keys.

## Architecture

```
KPI widget rows ─▶ widget-render.js sparkline(values, color)
                      └─▶ sparklinePoints(values, SPARK_W, SPARK_H)
                            toNumber each value, drop non-numeric
                            thin to maxPoints, keep first and last
                            scale into [inset, height - inset]
                            ─▶ "x,y x,y ..." or null  ─▶ <polyline points>

line widget config.thresholds (untrusted JSON)
   └─▶ createChart (type is 'line' only)
         normalizeThresholds(config.thresholds) ─▶ [{ value, label, tone }]  (at most 3)
         thresholdBounds(list) ─▶ { suggestedMin, suggestedMax } | null
              └─ not null: Object.assign(options.scales.y, bounds)
         list not empty: plugins: [thresholdPlugin(list, units)] draws dashed lines
```

`createChart` only reads `config.thresholds` for a `line` chart. For any other type the list is `[]`, the bounds are `null`, and the plugin list is empty.

## Components and Interfaces

### `sparklinePoints(values, width, height, { maxPoints, pad })`
1. `null` unless `values` is an array, `width` and `height` are finite and above 0, and at least two values pass `toNumber`.
2. Numeric values keep their input order. `toNumber` accepts finite numbers and strings that are finite once `,`, `$`, `%` and whitespace are removed.
3. If there are more numeric values than the limit, it picks `limit` of them at index `round(i * (n - 1) / (limit - 1))`. That is a subsequence that includes the first and the last.
4. x is `i / last * width`. y is `inset + (1 - (n - lo) / (hi - lo)) * span`, or `height / 2` when `hi === lo`. Both are rounded to two decimals.
5. `inset` is `pad` clamped to 0 through `height / 2`.

### `normalizeThresholds(list)` and `thresholdBounds(list)`
- `normalizeThresholds` keeps object entries, reads `value` (number, or non-blank string through `Number`), cuts `label` to 24 units, whitelists `tone`, drops entries whose value is not finite, then keeps the first 3.
- `thresholdBounds` takes the finite number values, pads the range by 5 percent, and refuses to push an all-nonnegative set below 0 or an all-nonpositive set above 0.

### Plugin and chart wiring (`charts.js`)
`thresholdPlugin` is registered only when the cleaned list is not empty. Bounds are assigned only when not `null`.

## Data Models

Nothing is stored. The only data shapes are these.

- **Sparkline input:** an array of anything. Output is an SVG `points` string or `null`.
- **Reference line setting:** `config.thresholds`, a JSON array of `{ value, label, tone }` on a `line` widget, at most 3 after cleaning. `value` is a finite number, `label` a string of at most 24 units, `tone` one of `warn`, `danger`, `ok`.
- **Bounds:** `{ suggestedMin, suggestedMax }`, both finite, or `null`.

## Fixes

The property tests found these defects, and each fix has a unit test that pins the shrunk counterexample (requirement 6.3). Fixes stay inside `sparklinePoints`, the reference line section of `data.js`, and the plugin in `charts.js` (the plugin was not changed). `Web/` outside those, and the apps, are not touched.

| Defect | Fix |
|---|---|
| Sparkline gives `NaN` when `hi - lo` overflows (for example -1e308 and 1e308) | Scale with halves: `(n / 2 - lo / 2) / (hi / 2 - lo / 2)`. Both halves are finite for any finite input, and the ratio is the same as before. |
| Sparkline prints `Infinity` or `NaN` for an infinite or non-number `width` or `height`, or a `NaN` or infinite `pad` | Return `null` unless `width` and `height` are finite numbers above 0. Use the default 1.5 when `pad` is not a finite number. |
| `maxPoints` of `Infinity`, a negative number or `0.5` does not match requirement 2.1 | A `maxPoints` that is not a finite number of at least 1 falls back to `SPARK_MAX_POINTS`. Otherwise it is `Math.max(2, Math.floor(maxPoints))`. |
| A box near the largest double prints `Infinity` because `round2` overflows | `round2` keeps the unrounded number when the rounded result is not finite. |
| `thresholdBounds` returns an infinite bound when `hi - lo` overflows or `hi + pad` passes `Number.MAX_VALUE` | Use the largest double as the span when it overflows, and clamp both bounds to `-Number.MAX_VALUE` and `Number.MAX_VALUE`. |
| A `-0` value is kept as `-0`, and a label cut at 24 units can leave a lone high surrogate | Store `value === 0 ? 0 : value`. After the cut, drop a trailing high surrogate. |

**Decision on `maxPoints`:** the code matches requirement 2.1 as written, so the requirement did not change. A `maxPoints` that is not a finite number of at least 1 (`Infinity`, `NaN`, negatives, `0`, `0.5`) falls back to `SPARK_MAX_POINTS`, and `1` becomes 2. No caller passes `maxPoints` today, so no board changes.

The plugin is only changed if a test shows a problem. The existing `Number.isFinite(py)` guard already skips a line whose pixel position is not finite.

## Correctness Properties

Each property is one `fast-check` test file, written by the `pbt-writer` agent, at least 100 runs, tagged with the header from the `testing` rule. The files share generators in `tests/kpi-sparklines-and-reference-lines-arbitraries.mjs`. It is not named `*.test.mjs`, so `npm test` does not run it as a test.

**Generators**

Boundaries are in on purpose, mixed with random values through `fc.oneof`:

- **Numbers:** `0`, `-0`, `1`, `2`, `5e-324`, `Number.MAX_VALUE`, `-Number.MAX_VALUE`, `1e308`, `-1e308`, plus `fc.double` and small integers.
- **Numeric strings:** `"12"`, `" 5 "`, `"1,234"`, `"$9.50"`, `"7%"`, `"1e400"`, `""`, `"   "`, `"abc"`.
- **Other values:** `null`, `undefined`, `NaN`, `Infinity`, booleans, arrays, objects.
- **Series length:** `0`, `1`, `2`, `SPARK_MAX_POINTS - 1`, `SPARK_MAX_POINTS`, `SPARK_MAX_POINTS + 1`, and a few hundred.
- **`maxPoints`:** `1`, `2`, `3`, `SPARK_MAX_POINTS`, `0`, `-5`, `0.5`, `Infinity`, `NaN`, `undefined`.
- **`width`, `height`, `pad`:** `1`, `2`, `100`, `0`, `-1`, `Infinity`, `NaN`, and `pad` of `0`, `1.5`, `height / 2`, `height`, `-3`, `Infinity`, `NaN`.
- **Reference line entries:** value, label and tone each drawn from valid values and bad ones. Entry counts of `0`, `1`, `3`, `4`, `7`.
- **Labels:** lengths `0`, `3`, `4`, `24` and `25`, and a string where an emoji (a surrogate pair) has its high half at index 23 and its low half at index 24.
- **Crafted objects:** `{ toString: {} }` as a label, `"__proto__"` and `"constructor"` as tones, and `JSON.parse('{"__proto__":{"x":1},"value":5}')` for the `__proto__` key. A plain object literal would set the prototype instead of an own key.

### Property 1: Sparkline box and count

Test file topic: `box`.

For any numeric series, `width` from 1 up, `height`, `maxPoints` and `pad`, a result that is not `null` has at most the effective `maxPoints` points. The first x is 0, the last x is `width`, and x strictly increases. Every y is within `[inset, height - inset]` plus or minus 0.005 for rounding. The first and last numeric values are kept. Width starts at 1 so that the step between points is always at least 1/59, which survives two-decimal rounding.

**Validates: Requirements 2.1, 2.3, 2.4, 2.2**

### Property 2: Sparkline order

Test file topic: `order`.

For any mixed series of numbers, numeric strings and non-numeric values, the values the sparkline draws are a subsequence, in order, of the numeric input, with non-numeric values dropped. A numeric string draws the same y as the number it parses to. For any two kept values `a <= b`, y of `a` is at least y of `b`. The test recovers the values from the points by running the builder on the same series with a one-to-one map, so it does not depend on the layout code.

**Validates: Requirements 1.2, 2.2, 2.5**

### Property 3: Sparkline totality

Test file topic: `total`.

For any input, including huge values, ranges that overflow, non-finite `width`, `height`, `pad` and `maxPoints`, and `-0`, the builder does not throw and returns `null` or a string with no `NaN` and no `Infinity`. It returns `null` for a non-array, a non-finite or non-positive size, or fewer than two numeric values. A flat series puts every point at `height / 2`. A non-finite `pad` gives the same output as the default 1.5.

**Validates: Requirements 1.1, 2.6, 3.1, 3.2, 2.4**

### Property 4: Reference line shape and safety

Test file topic: `clean-shape`.

For any input (arrays of entries of any shape, `__proto__` keys built with `JSON.parse`, crafted labels and tones), every output entry has exactly the own keys `value`, `label` and `tone`. The label is a string of at most 24 units with no lone surrogate at either end, and it is `''` for a non-string. The tone is one of the three tones. Nothing from the input leaks into an output entry, `Object.prototype` is unchanged, a `-0` value comes out as `0` (checked with `Object.is`), cleaning the output again returns an equal list, and the input is deep-equal to a copy taken before the call.

**Validates: Requirements 4.4, 4.5, 4.6, 4.7, 4.8, 4.9**

### Property 5: Reference line selection

Test file topic: `clean-select`.

For any input, the output values are exactly the first 3 valid entries in input order, where validity is an independent reading of requirement 4.2: a finite number, or a non-blank string that parses to a finite number. Booleans, arrays, objects, `null`, `undefined`, `""`, whitespace-only strings and `"1e400"` are not valid. An invalid entry does not use up a place in the cap. A non-array input gives `[]`.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 6: Axis bounds

Test file topic: `bounds`.

For any list of reference lines, `thresholdBounds` is `null` exactly when no entry has a finite number value, and the input is an array. Otherwise its own keys are exactly `suggestedMin` and `suggestedMax`, both finite. `suggestedMin` is at most every value and `suggestedMax` is at least every value. For an all-nonnegative set `suggestedMin` is at least 0, and for an all-nonpositive set `suggestedMax` is at most 0. Values near `Number.MAX_VALUE` and `-Number.MAX_VALUE`, and spreads such as -1e308 with 1e308, are generated.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

**Requirements checked by example tests, not properties**
Requirements 5.5 and 5.6 depend on `charts.js`, which needs a `Chart` global, so they are example tests in `tests/kpi-sparklines-and-reference-lines.test.mjs`. They use the same stub approach as `tests/chart-options-adapter.test.mjs` (a fake `Chart` class that records its config). The tests check that:
- a line chart with no reference lines leaves `options.scales.y` as `applyValueAxis` set it, with no `suggestedMin` or `suggestedMax`, and registers no plugin;
- a line chart with a reference line gets the bounds on `options.scales.y` and one plugin with id `hibeamThresholds`;
- a bar chart and a pie chart given a `thresholds` setting get no bounds and no plugin.

Requirement 6 is checked by the mutation experiment and by `npm run check && npm test`.

## Mutation testing

`tools/mutants/kpi-sparklines-and-reference-lines-before.json` holds the before list, 12 mutants over `kpi.js` and `data.js`, in the format `tools/mutation-experiment.mjs` reads (`file`, `find`, `replace`, `note`). The `find` text must match once. It is run on a scratch copy of the tree, twice: before the new tests and fixes, and after. The table below describes the main mutations of the before list. The after list, `tools/mutants/kpi-sparklines-and-reference-lines.json`, has 14 mutants: six of the 12 rewritten against the fixed code and two added (`-0`, non-finite `pad`). `results.md` in this spec folder has both tables.

| # | File | Mutation |
|---|---|---|
| 1 | `kpi.js` | the first and last picked indexes are no longer pinned (`limit - 1` becomes `limit`) |
| 2 | `kpi.js` | the minimum `maxPoints` of 2 becomes 1 |
| 3 | `kpi.js` | y is not flipped, so a higher value sits lower |
| 4 | `kpi.js` | the flat-series y becomes 0 instead of `height / 2` |
| 5 | `kpi.js` | the inset clamp to `height / 2` is removed |
| 6 | `data.js` | `MAX_THRESHOLDS` slice moves before the finite filter, so invalid entries use up the cap |
| 7 | `data.js` | the tone whitelist check becomes a lookup that accepts `constructor` |
| 8 | `data.js` | the label cut limit of 24 becomes 25 |
| 9 | `data.js` | the all-nonnegative clamp on `suggestedMin` is removed |
| 10 | `data.js` | `suggestedMax` uses `hi - pad`, so a line can sit outside the bounds |

The before mutants are written against the code as it was before the fixes. A mutant whose `find` text no longer matched after a fix was rewritten against the fixed code for the second run, and the change is noted in `results.md`.

## Error Handling

All three functions are total. They never throw and never return `NaN` or `Infinity`.

- `sparklinePoints` returns `null` for a bad input. The caller (`sparkline` in `widget-render.js`) already draws nothing for `null`.
- `normalizeThresholds` returns `[]` for a non-array and drops bad entries. `thresholdBounds` returns `null` for no usable line, and `createChart` already skips assigning `null`.
- `thresholdPlugin` skips a line whose pixel position is not finite or is outside the plot.

## Testing Strategy

`node:test` with `node:assert/strict`, and `fast-check` at 100 runs or more per property. No database, no network, no DOM except the `charts.js` stub.

- **Property tests:** six files, `tests/kpi-sparklines-and-reference-lines-p1-box.test.mjs`, `p2-order`, `p3-total`, `p4-clean-shape`, `p5-clean-select` and `p6-bounds`. Each opens with the `Feature` and `Validates` header and tags the property it implements.
- **Example tests:** `tests/kpi-sparklines-and-reference-lines.test.mjs` holds the chart wiring checks for 5.5 and 5.6, plus one unit test for each counterexample a property finds (requirement 6.3). The existing `tests/sparkline-thresholds.test.mjs` is kept as it is.
- **Fixtures:** the generators do not need the app fixtures. The sparkline rows are plain numbers, and the reference lines are config, so there is nothing to take from `APP1/agent/simulate.mjs` or the APP2 workbook.
- **Done when:** `npm run check && npm test` pass, and `results.md` shows the scores before and after.
