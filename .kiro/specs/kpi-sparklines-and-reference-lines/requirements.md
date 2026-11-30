# Requirements Document

## Introduction

**Retroactive spec.** This feature was first built with Claude Code before this spec existed (see `docs/KIRO.md`). This spec states the intended behaviour. The tasks are the Kiro work done against it.

Two small pieces of the chart options round are covered here:

- **KPI sparklines.** A Number widget can draw its rows as a tiny trend line. The pure function `sparklinePoints` in `Web/frontend/scripts/editor/kpi.js` turns values into SVG `points`.
- **Line chart reference lines.** A line chart can draw up to three dashed horizontal lines, such as a limit. `normalizeThresholds` and `thresholdBounds` in `Web/frontend/scripts/editor/data.js` clean the setting and compute axis bounds. `charts.js` draws the lines and assigns the bounds.

The `chart-options` spec already covers the basics in requirements 8.1, 9.1 and 9.2: points count, box, first and last value and null; three finite entries, 24-character labels and tone `warn`; bounds that include every line and do not cross zero. This spec does not repeat them. It deepens them with adversarial inputs: huge values, non-finite sizes, odd types, surrogate pairs and prototype keys.

Existing tests are in `tests/sparkline-thresholds.test.mjs`.

Out of scope: how the sparkline is styled, how the inspector edits reference lines, the KPI delta, and thresholds on chart types other than `line`.

## Glossary

- **Sparkline_Builder**: the function `sparklinePoints(values, width, height, { maxPoints, pad })`. It returns an SVG `points` string or `null`.
- **Threshold_Cleaner**: the function `normalizeThresholds(list)`. It returns a list of `{ value, label, tone }`.
- **Bounds_Calculator**: the function `thresholdBounds(thresholds)`. It returns `{ suggestedMin, suggestedMax }` or `null`.
- **Line_Chart**: the `line` branch of `createChart` in `charts.js`. It assigns the bounds to `options.scales.y` with `Object.assign` and draws the reference lines with a plugin.
- **Numeric**: accepted by `toNumber` in `data.js`. That means a finite number, or a non-blank string that is a finite number once `,`, `$`, `%` and whitespace are removed. Everything else is non-numeric.
- **Inset**: `pad` clamped to the range 0 to `height / 2`. The default `pad` is 1.5.
- **Kept value**: a numeric value that remains after thinning, in the order it had in the input.
- **Reference line**: one entry of a line chart's `thresholds` setting.
- **Own keys**: the keys returned by `Object.keys`.
- **Cap**: `MAX_THRESHOLDS`, which is 3.
- **Label limit**: `MAX_THRESHOLD_LABEL`, which is 24 UTF-16 code units.
- **Tones**: `THRESHOLD_TONES`, which is `warn`, `danger`, `ok`.

## Requirements

### Requirement 1: Sparkline input

**User Story:** As a viewer, I want a sparkline only when there is a real trend to draw, so a board never shows a broken line.

#### Acceptance Criteria
1.1 IF `values` is not an array, OR `width` or `height` is not a finite number above 0, OR fewer than two values are numeric, THEN THE Sparkline_Builder SHALL return `null`.
1.2 THE Sparkline_Builder SHALL drop every non-numeric value and SHALL keep the remaining values in their input order.

### Requirement 2: Sparkline shape

**User Story:** As a viewer, I want the line to follow the data and stay inside its box.

#### Acceptance Criteria
2.1 THE Sparkline_Builder SHALL return at most `maxPoints` points. `maxPoints` SHALL be floored and SHALL be at least 2. IF `maxPoints` is not a finite number above 0, THEN THE Sparkline_Builder SHALL use `SPARK_MAX_POINTS`, which is 60.
2.2 THE Sparkline_Builder SHALL keep the first and the last numeric value. WHEN the series is thinned, THE points SHALL be a subsequence of the numeric input in the same order.
2.3 THE first point SHALL have x equal to 0, THE last point SHALL have x equal to `width`, and x SHALL strictly increase from point to point.
2.4 EVERY y SHALL lie between Inset and `height` minus Inset, allowing for rounding to two decimals. IF `pad` is not a finite number, THEN THE Sparkline_Builder SHALL use the default 1.5.
2.5 FOR any two kept values `a <= b` in one sparkline, THE y of `a` SHALL be greater than or equal to THE y of `b`. A higher value SHALL never sit lower on screen.
2.6 WHEN every kept value is equal, THE Sparkline_Builder SHALL place every point at y equal to `height / 2`.

### Requirement 3: Sparkline totality

**User Story:** As a viewer, I want a bad value to never put `NaN` into the page.

#### Acceptance Criteria
3.1 FOR any input, THE string returned by THE Sparkline_Builder SHALL NOT contain `NaN` or `Infinity`. The input includes values near `Number.MAX_VALUE`, ranges that overflow when one end is subtracted from the other (such as -1e308 and 1e308), a non-finite `pad`, a non-finite `width` or `height`, `-0`, and numeric strings with separators.
3.2 FOR any input, THE Sparkline_Builder SHALL return a string or `null` and SHALL NOT throw.

### Requirement 4: Reference line cleaning

**User Story:** As the operator, I want a saved board with a bad `thresholds` value to load safely, since server data is untrusted.

#### Acceptance Criteria
4.1 IF the input is not an array, THEN THE Threshold_Cleaner SHALL return `[]`. THE Threshold_Cleaner SHALL drop every entry that is not an object.
4.2 THE Threshold_Cleaner SHALL keep an entry only when its `value` is a finite number, or a non-blank string that parses to a finite number. It SHALL drop booleans, arrays, objects, `null`, `undefined`, the empty string, whitespace-only strings and strings such as `"1e400"` that parse to a non-finite number.
4.3 THE Threshold_Cleaner SHALL keep at most the Cap of entries. They SHALL be the first valid entries in input order. An invalid entry SHALL NOT use up part of the Cap.
4.4 THE Threshold_Cleaner SHALL keep a `label` only when it is a string. It SHALL cut the label to at most the Label limit and SHALL NOT leave half of a surrogate pair at the end. For any other `label`, including an object such as `{"toString":{}}`, the label SHALL be `''`.
4.5 THE Threshold_Cleaner SHALL keep a `tone` only when it is one of the Tones. For any other `tone`, including `"__proto__"`, `"constructor"` and non-strings, the tone SHALL be `warn`.
4.6 EVERY output entry SHALL have exactly the own keys `value`, `label` and `tone`. Nothing else from the input SHALL reach the output, and a `__proto__` key in the input SHALL NOT change the output or `Object.prototype`.
4.7 WHEN an entry's value is `-0`, THE Threshold_Cleaner SHALL store it as `0`.
4.8 FOR any input, cleaning the output again SHALL return an equal list (idempotence).
4.9 THE Threshold_Cleaner SHALL NOT mutate its input.

### Requirement 5: Axis bounds

**User Story:** As a board builder, I want every reference line to be on the chart without hiding any data.

#### Acceptance Criteria
5.1 IF no entry has a finite numeric `value`, OR the input is not an array, THEN THE Bounds_Calculator SHALL return `null`. OTHERWISE THE Bounds_Calculator SHALL return an object whose only keys are `suggestedMin` and `suggestedMax`. It SHALL NOT return `min` or `max`, so the data range is never cut off. Line_Chart assigns the result onto `options.scales.y` with `Object.assign`.
5.2 THE Bounds_Calculator SHALL return finite `suggestedMin` and `suggestedMax` for any finite line values, including values near `Number.MAX_VALUE` and `-Number.MAX_VALUE`.
5.3 THE `suggestedMin` SHALL be less than or equal to every kept line value, and THE `suggestedMax` SHALL be greater than or equal to every kept line value.
5.4 WHILE every line value is 0 or above, THE `suggestedMin` SHALL NOT be below 0. WHILE every line value is 0 or below, THE `suggestedMax` SHALL NOT be above 0.
5.5 WHEN Line_Chart has no reference lines, THE chart's `options.scales.y` SHALL be left as `applyValueAxis` set it, because `charts.js` assigns the bounds only when they are not `null`.
5.6 WHERE the chart type is not `line`, THE Line_Chart code SHALL NOT clean, draw or bound any reference line.

### Requirement 6: Verification

**User Story:** As the team, we want evidence that the tests can catch a wrong implementation, not only that they pass.

#### Acceptance Criteria
6.1 EACH of requirements 2, 3, 4 and 5 SHALL have at least one property test, named `tests/kpi-sparklines-and-reference-lines-p<N>-<topic>.test.mjs` and opened with the header from the `testing` rule. The `pbt-writer` agent SHALL write them.
6.2 A mutation experiment SHALL run before and after the property tests are added, over `sparklinePoints`, `normalizeThresholds` and `thresholdBounds`. THE scores SHALL be written to `.kiro/specs/kpi-sparklines-and-reference-lines/results.md`.
6.3 EACH finding SHALL be fixed through a spec task and SHALL have a unit test that pins the counterexample.
6.4 `npm run check && npm test` SHALL pass.
