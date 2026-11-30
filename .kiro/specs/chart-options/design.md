# Design Document: Chart Options

## Overview

No new modules. This spec describes the existing code and the checks around it. All logic under test is pure and runs in `node:test` without a DOM.

| Concern | Module | Functions |
|---|---|---|
| Axis units, sort, top N, pie fold, time buckets | `Web/frontend/scripts/editor/data.js` | `formatAxisValue`, `sortBars`, `foldPieSlices`, `bucketSeries`, `mergeTimeSeries`, `normalizeThresholds`, `thresholdBounds` |
| Combo bar + line | `combo.js` | `seriesKind`, `comboDatasetOptions`, `comboAllowed`, `normalizeSeriesKind` |
| Gauge | `gauge.js` | `gaugeFraction`, `gaugeTone`, `normalizeGaugeConfig` |
| Uptime strip | `status-strip.js` | `statusStrips`, `uptimeText` |
| KPI sparkline | `kpi.js` | `sparklinePoints` |
| Chart.js and DOM output | `charts.js`, `render-gauge-status.js` | `createChart`, `createGaugeChart`, `renderGauge`, `renderStatus` |

`charts.js` reads `document` and `window` when it loads, so it is only tested through a small stub (`tests/chart-options-adapter.test.mjs`): the zero baseline, the tick callback, combo dataset options and `spanGaps` on a bucketed axis.

`status-strip.js` and `kpi.js` are outside the files this round may edit. A fix there is written up in `results.md` instead of made.

## How the data flows

`widget-render.js` builds chart data, then applies `sortBars` (bar) or `foldPieSlices` (pie), or `mergeTimeSeries` when a bucket is set. `createChart` draws it. The combo `as` flag is read only in `charts.js`, so sort, top N and buckets treat a line series like any other series.

## Correctness Properties

Each property is one `fast-check` test file. Generators include the boundaries on purpose (step edges such as 999, 999999, 1000; `topN` of 0, 1, `length - 1`, `length`; spans equal to the cap and one past it; values equal to `min` and `max`; 99 percent).

**Property 1: Compact axis values keep their magnitude.** For any finite number and any prefix and suffix, `formatAxisValue(n, { prefix, suffix, compact: true })` is `sign + prefix + body + suffix`. The body, read back with its step letter, is within 0.05 of one step unit of `abs(n)`, uses the step the size calls for, never shows 1000 of a step below `T`, and a result that prints as zero has no minus sign. Without compact there is no step letter. _Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6._

**Property 2: Sort and top N order bars correctly.** For any chart data (several series, repeated values, `null`s), any `sort` and any `topN`: the kept labels are the N largest by the first series, `asc` and `desc` are monotone with missing values last, ties keep input order, every series stays aligned to its label and as long as `labels`, `none` keeps the original order, and the input is not mutated. _Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5._

**Property 3: Folding a pie keeps the total.** For any slices and `topN`, the folded values sum to the input sum, the kept slices are the largest and in descending order, `otherIndex` points at the extra slice (or is -1 when `topN` is 0 or at least `length - 1`), and the folded label differs from every kept label. _Validates: Requirements 4.1, 4.2, 4.3, 4.4._

**Property 4: The time axis is ordered, contiguous and capped, and gaps are null.** For any bucketed series, `mergeTimeSeries` returns unique ascending keys that hold every real key. With fill and a span within the cap, each key in the span is present and follows the one before by `nextBucket`. With a span past the cap, only real keys appear. A bucket a series lacks is `null`, a bucket it has keeps its value. Spans are generated at `cap - 1`, `cap`, `cap + 1`. _Validates: Requirements 5.3, 5.4, 5.5, 5.6._

**Property 5: Bucketing neither loses nor invents rows.** For any rows and bucket size, `bucketSeries` keys are unique, ascending and bucket starts, `sum` adds up to the numeric y of the rows whose x parses, `count` adds up to their number, and `last` is the newest row's y. _Validates: Requirements 5.1, 5.2._

**Property 6: The gauge fraction is the clamped ratio.** For any value and range within ±1e15, `gaugeFraction` is `null` for a non-numeric value or a range with `max <= min`, otherwise the clamped ratio in 0..1, 0 at or below `min`, 1 at or above `max`, and never decreasing in the value. `normalizeGaugeConfig` always returns `max > min` and is idempotent. _Validates: Requirements 6.1, 6.2, 6.3._

**Property 7: The gauge tone matches the thresholds.** For any value, `warnAt`, `alertAt` and `higherIs`, `gaugeTone` equals an independent reading of the rules in 6.4, on the unclamped value, with `null` for no threshold or a non-numeric value. _Validates: Requirements 6.4._

**Property 8: The uptime strip keeps the newest N checks and counts them right.** For any feed of services and statuses (rows shuffled when a time column is set), each strip has exactly `slots` entries, holds the last `slots` checks of its service in time order, `ok`, `filled` and `uptime` match a count done by hand, strips are in first-seen order, and `uptimeText` of `ok / filled` equals the exact floor percent (`100%` only when every check is OK). _Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5._

**Property 9: Combo lines share the bars' categories.** For any widget and series count, a series is a line only for a vertical bar chart with two or more series and `as: line`, line stacks are distinct per series, a line is ordered above the bars, and after `sortBars` every series (bar or line) still has one value per kept label. _Validates: Requirements 10.1, 10.2, 10.3._

Sparklines (8.1) and reference lines (9.1, 9.2) already have property tests in `tests/sparkline-thresholds.test.mjs`. Requirements 2 and 10.4 are covered by example tests through the stubbed adapter.

## Mutation testing

`tools/mutants/chart-options.json` holds 12 mutants over `data.js`, `gauge.js`, `combo.js` and `status-strip.js`. It is run with `tools/mutation-experiment.mjs` on a scratch copy of the tree, before the new tests and after. `results.md` has both tables.

## Testing Strategy

`node:test` and `fast-check`, no database, no DOM. Time tests build dates with the local `Date` constructor, like `tests/time-bucket.test.mjs`, so they hold in any time zone, including one with daylight saving.
