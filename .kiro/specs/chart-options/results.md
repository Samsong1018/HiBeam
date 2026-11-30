# Results: Chart Options

Retroactive spec, written after the code existed. Nine properties, one extra example file for the Chart.js adapter, 12 mutants.

## Properties

| # | Property | File | Result |
|---|---|---|---|
| 1 | Compact axis values keep their magnitude | `tests/chart-options-p1-axis-compact.test.mjs` | found a bug, fixed |
| 2 | Sort and top N order bars correctly | `tests/chart-options-p2-bar-sort.test.mjs` | null, passes |
| 3 | Folding a pie keeps the total | `tests/chart-options-p3-pie-fold.test.mjs` | found a bug (label), fixed. The total held. |
| 4 | Time axis ordered, contiguous, capped, gaps null | `tests/chart-options-p4-time-axis.test.mjs` | null, passes |
| 5 | Bucketing neither loses nor invents rows | `tests/chart-options-p5-bucket-rows.test.mjs` | null, passes |
| 6 | Gauge fraction is the clamped ratio | `tests/chart-options-p6-gauge-fraction.test.mjs` | found a bug (tiny range), fixed |
| 7 | Gauge tone matches the thresholds | `tests/chart-options-p7-gauge-tone.test.mjs` | null, passes |
| 8 | Uptime strip keeps the newest N and counts right | `tests/chart-options-p8-uptime-strip.test.mjs` | strip logic null. `uptimeText` bug found, fixed in the final pass. |
| 9 | Combo lines share the bars' categories | `tests/chart-options-p9-combo-categories.test.mjs` | null, passes |

`tests/chart-options-adapter.test.mjs` holds example tests through a stubbed `Chart`: zero baseline, tick and tooltip units, combo dataset options, `spanGaps` on a bucketed axis, reference lines, the pie "Other" colour. All pass on the unchanged `charts.js`.

Sparklines and reference lines (requirements 8 and 9) were not given new properties. `tests/sparkline-thresholds.test.mjs` already has a property for each.

The requirement "aggregation never sums ids or status codes" is enforced by `lint.js` (rule `sum-id-or-code`), not by the chart code. It is out of scope here. `aggregate` with `count` counts rows, not numeric values, and `tests/time-bucket.test.mjs` and property 5 check that.

## Bugs found

1. **`formatAxisValue` printed `-0` for a small negative.** Counterexample, shrunk: `-5e-324`. A realistic one is `-0.004` with a `$` prefix, which printed `-$0`. The sign was chosen before the number was rounded. Fix in `data.js`: the sign is added only when the printed number has a non-zero digit. Same rule as requirement 2.6 of table-number-formats. Pinned in `tests/chart-options.test.mjs`.
2. **`foldPieSlices` could name the folded slice like a kept slice.** Counterexample, shrunk: labels `["h","All other","Other","f","c","b"]` with `topN` 4. `Other` was kept, so the fold used `All other`, which was also kept: two slices with the same name. The old code tried only one alternative. Fix in `data.js`: `Other`, then `All other`, then `All other (2)` and so on. The totals were always right. Pinned in `tests/chart-options.test.mjs`.
3. **`gaugeFraction` returned `null` for a value below a tiny range.** Counterexample, shrunk: value `-1`, range `0` to `5e-324`. The division overflowed to `-Infinity` before the clamp. A range that small is not realistic, but requirement 6.1 says a value at or below `min` is 0. Fix in `gauge.js`: return 0 or 1 before dividing. Pinned in `tests/gauge-status.test.mjs`.
4. **`uptimeText` understates the percent by one.** Counterexample, shrunk: 116 OK of 400 (`0.29`) prints `28%`; 57 of 100 prints `56%`. `uptime * 100` is `56.99999999999999`, and the floor drops it. This is the opposite of the "never rounds up" intent: it is a miss of one point in the wrong direction. **Fixed** in the final pass. In `status-strip.js`, `uptimeText` now uses `const pct = uptime * 100 + 1e-9;`, so the `>= 99` branch and the final floor both see the exact value. `uptimeText` receives only the float, not the counts, so an epsilon is the smaller change. The gap between two different percents for any realistic check count is far larger than `1e-9`. The `todo` markers on the property and on the unit test in `tests/gauge-status.test.mjs` are removed and both run.

## Mutation scores

12 mutants over `data.js`, `gauge.js`, `combo.js` and `status-strip.js` (`tools/mutants/chart-options.json`), run with `tools/mutation-experiment.mjs` on scratch copies of the tree. "Property suite" means the `-p<N>-` tests that reference the file. "Example suite" means the other tests that reference it.

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 0 |
| Killed by example tests only | 12 | 0 |
| Killed by both | 0 | 11 |
| Killed by neither | 0 | 1 |

Before: the property suite for these files held only the generator, lint and table-format properties, which do not exercise the chart options, so none of the 12 was caught by it. The existing examples killed all 12.

After: 11 are killed by both suites. The 12th (mutant 10, "gauge fraction no longer clamped at 1") survives both, and it is an equivalent mutant after fix 3: the fraction returns 1 before the clamp it removes, so the code cannot behave differently. Three extra mutants written against the new code (`tools/mutants` not changed, run from a scratch file) were all killed by both suites:
removing the early return for values below min, bringing back the `-0` sign, and limiting the Other label to one alternative.

What this says: these 12 mutants were easy for the existing examples, so the properties add no kills over them. The value of the properties here is the four bugs. The first draft of property 5 let the "weeks start on Sunday" mutant survive, because it used `bucketStart` as its own oracle. It now reads the weekday and the first day of the month off the calendar, and that mutant is killed.

## Things to know

- The tool reported "baseline suite is red" for the `data.js` mutants on three of six runs. One was another session's new test, `layout-templates-p8-hostile-import`, failing on a hostile-import case outside this area; I removed that file from the scratch copy. The other two I could not explain: the same suites, run again on the same copy, passed each time (about ten repeats). I reran until the baseline was green.
- Property 1 and the combo and gauge examples assume the default locale formats numbers like `en-US` (comma thousands separators, dot decimals), as the existing tests do.
- Time tests use the machine's local zone. They were run in `America/Los_Angeles` (the machine's zone, with daylight saving) and the bases sit on the 2026 changes. They were not run in another zone.
