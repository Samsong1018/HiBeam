# Requirements Document

> **Retroactive spec.** The chart options below were first built with Claude Code while our Kiro credits ran low, before any spec existed (see `docs/KIRO.md`). This spec states the behaviour the code is meant to have. The tasks in `tasks.md` are the Kiro work done against it: property tests, a mutation baseline, and fixes for the bugs the properties found.

## Introduction

Line, bar, pie, Number, Gauge and Uptime strip widgets share a set of display options: axis units and short numbers, a zero baseline, bar sort and top N, a pie "Other" slice, time bucketing with gaps, KPI sparklines, line reference lines, combo bar+line charts, the gauge, and the uptime strip. Their logic is pure and lives in `data.js`, `combo.js`, `gauge.js`, `kpi.js` and `status-strip.js`. `charts.js` and `render-gauge-status.js` turn it into Chart.js and DOM output.

This spec keeps the current behaviour. It changes code only where a property shows the behaviour is wrong.

Out of scope: the table number formats (own spec), the dashboard generator, the lint rule that stops `sum` on identifiers (`lint.js`), and the editor inspector.

## Glossary

- **Chart data**: `{ labels, series: [{ label, values }] }`. `values[i]` belongs to `labels[i]`.
- **Compact**: the axis option that shortens `60000` to `60k`.
- **Bucket**: one time period (minute, hour, day, week from Monday, month) in local time, named by its start in epoch ms.
- **Gap**: a bucket with no rows. It is `null` in the data, never `0`.
- **Cap**: `MAX_FILLED_BUCKETS` (500), the most buckets gap filling will create.
- **Slot**: one check in an uptime strip. A strip has a fixed number of slots, oldest on the left.

## Requirements

### Requirement 1: Axis units and short numbers

**User Story:** As a board builder, I want `$60k` or `42%` on an axis, so the chart reads without a legend.

#### Acceptance Criteria
1.1 `formatAxisValue` SHALL print `sign`, `prefix`, number, `suffix` in that order, so a negative value reads `-$5k`.
1.2 WHEN `compact` is on THE number SHALL use the step `k`, `M`, `B` or `T` for the largest size not above the value, with at most one decimal.
1.3 WHEN compact is on THE printed number times its step SHALL be within half a decimal of the step (0.05 of one step unit) of the absolute value, so the magnitude is never wrong. A value that rounds up to 1000 of one step SHALL be shown in the next step (`999999` is `1M`).
1.4 WHEN compact is off THE number SHALL keep up to 2 decimals and no step letter.
1.5 A value that prints as zero SHALL NOT carry a minus sign (`0`, never `-0`).
1.6 A value that is not numeric SHALL print `—`.

### Requirement 2: Start at zero

**User Story:** As a board builder, I want charts to start at zero by default, so bar heights are not misleading.

#### Acceptance Criteria

2.1 THE value axis of a line or bar chart SHALL start at zero unless the widget sets `zeroBased: false`. A missing `zeroBased` SHALL mean on.
2.2 WHEN a widget has no prefix, suffix or compact setting THE axis SHALL keep the Chart.js default ticks and tooltips.

### Requirement 3: Bar sort and top N

**User Story:** As a viewer, I want bars sorted or cut to the top few, so the biggest values stand out.

#### Acceptance Criteria

3.1 `sortBars` with `sort` `asc` or `desc` SHALL order the bars by the first series, ties in their original order (stable), missing or non-numeric values last in both directions.
3.2 `topN` SHALL keep the N largest bars by the first series. Ties at the cut keep the earlier bar. With `sort` `none` THE kept bars SHALL stay in their original order.
3.3 EVERY series SHALL be reordered the same way: for every kept label, each series holds the value that label had in the input. All series keep the length of `labels`.
3.4 `sort` `none` with `topN` 0 or at least the bar count SHALL return the input unchanged.
3.5 THE input SHALL NOT be mutated.

### Requirement 4: Pie "Other"

**User Story:** As a viewer, I want the small slices folded into one "Other" slice, so a pie stays readable and still adds up.

#### Acceptance Criteria

4.1 `foldPieSlices` SHALL keep the N largest slices, largest first, and add one slice holding the rest. THE sum of all slice values SHALL equal the sum of the input values. A non-numeric value counts as 0.
4.2 `otherIndex` SHALL be the index of the folded slice, and -1 when nothing is folded.
4.3 `topN` 0, or at least the slice count minus one, SHALL fold nothing, because folding one slice only hides its name.
4.4 THE folded slice's label SHALL differ from every kept label.

### Requirement 5: Time buckets and gaps

**User Story:** As a homelabber, I want an outage to show as a gap in a time chart, so silence is not read as zero.

#### Acceptance Criteria

5.1 `bucketSeries` SHALL put each row whose x parses in the bucket that holds its time. Keys SHALL be unique, ascending, and each SHALL be a bucket start. Rows whose x does not parse SHALL be dropped.
5.2 WITH `sum`, THE bucket values SHALL add up to the numeric y values of the kept rows. WITH `count`, THE bucket values SHALL add up to the number of kept rows. WITH `last`, a bucket's value SHALL be the y of its newest row.
5.3 `mergeTimeSeries` SHALL return keys that are unique and ascending, and that include every key any series has.
5.4 WITH `fill`, WHEN the span from the first to the last bucket needs no more than the cap buckets, EVERY bucket in the span SHALL be present, one `nextBucket` step after the other, apart from the extra real keys a daylight saving shift can add.
5.5 WHEN the span needs more than the cap, THE axis SHALL hold only the real buckets. Gap filling SHALL never add buckets beyond the cap.
5.6 A bucket where a series has no rows SHALL be `null` in that series, never `0`. A bucket where it has rows SHALL hold its value unchanged.

### Requirement 6: Gauge

**User Story:** As a homelabber, I want a gauge that fills to the right level and changes colour at my limits.

#### Acceptance Criteria

6.1 `gaugeFraction` SHALL return `(value - min) / (max - min)` clamped to 0..1, and `null` when the value is not numeric or the range is empty or backwards. A value at or below `min` is 0, at or above `max` is 1. Values and ends are within ±1e15.
6.2 `gaugeFraction` SHALL not decrease when the value grows.
6.3 `normalizeGaugeConfig` SHALL always return `max > min`, falling back to 0 and 100, and SHALL be idempotent.
6.4 `gaugeTone` SHALL use the real, unclamped value. WITH `higherIs: bad`, a value at or above `alertAt` is `danger`, else at or above `warnAt` is `warn`, else `ok`. WITH `good` the comparisons go the other way (at or below). It SHALL return `null` when neither threshold is set or the value is not numeric.

### Requirement 7: Uptime strip

**User Story:** As a homelabber, I want an uptime strip per service, so I can see the last checks and the uptime at a glance.

#### Acceptance Criteria

7.1 `statusStrips` SHALL return one strip per distinct service in first-seen order, and every strip SHALL have exactly `slots` entries, oldest first, padded with `null` on the left.
7.2 EACH strip SHALL hold the newest `slots` checks of its service, in time order when a time column is set and parses. An older check never replaces a newer one.
7.3 `ok` SHALL count slots with tone `ok` or `info`, `filled` the slots that are not empty, and `uptime` SHALL be `ok / filled`, `null` when nothing is filled.
7.4 `uptimeText` SHALL show a whole or one-decimal percent that is never above the true percent, shows `100%` only when uptime is 1, and is the exact floor of the percent: 57 OK of 100 reads `57%`, not `56%`.
7.5 AT most `MAX_SERVICES` strips SHALL be returned.

### Requirement 8: KPI sparklines

**User Story:** As a viewer, I want a small trend line under a KPI number.

#### Acceptance Criteria

8.1 `sparklinePoints` SHALL return at most `maxPoints` points, all inside the box, with x never going backwards, keeping the first and the newest value, and `null` with fewer than two numbers.

### Requirement 9: Line reference lines

**User Story:** As a board builder, I want dashed reference lines on a line chart, such as a limit.

#### Acceptance Criteria

9.1 `normalizeThresholds` SHALL keep at most 3 entries with a finite value, labels of at most 24 characters, and tone `warn` when unknown.
9.2 `thresholdBounds` SHALL include every line, and SHALL NOT move an all-positive (or all-negative) set across zero.

### Requirement 10: Combo bar + line

**User Story:** As a board builder, I want some series drawn as a line over bars, such as actual against budget.

#### Acceptance Criteria

10.1 A series SHALL draw as a line only on a vertical bar chart with at least two series whose binding says `as: line`. Everything else draws as bars.
10.2 THE bars and lines of one chart SHALL share the same categories: every series keeps one value per label, so a combo line sits on the bars' categories.
10.3 A combo line SHALL draw above the bars, unfilled, in a stack of its own.
10.4 ON a bucketed axis a `null` SHALL stay a visible gap in a line (`spanGaps` off).

### Requirement 11: Verification

**User Story:** As the maintainer, I want the behaviour checked by properties and mutants, not only examples.

#### Acceptance Criteria

11.1 EACH correctness property in `design.md` SHALL have one property test, `tests/chart-options-p<N>-*.test.mjs`.
11.2 THE mutation baseline and the result after the tests SHALL be recorded in `results.md`.
