# Design Document

## Overview

Nothing new is built here. The design describes the three existing modules and the properties they must keep. All of it is frontend code with no build step. `kpi.js` and `semantic.js` are pure (no DOM). `fit-rows.js` uses the DOM, so its tests give it a small fake box.

## Components

### `Web/frontend/scripts/editor/kpi.js`
- `normalizeKpiConfig(config)` cleans `warnAt`, `alertAt`, `higherIs`, `showDelta`, `sparkline` with a private `finite()` that uses `toNumber` from `data.js`.
- `kpiStatus(value, config)` returns `'alert' | 'warn' | 'ok' | null`. Alert is checked before warn.
- `kpiDelta(values, agg)` is `aggregate(all) - aggregate(all but newest)`.
- `deltaTone(delta, config)` returns `'good' | 'bad' | 'flat'`.
- `sparklinePoints` is in the same file but out of scope here.

Used by `widget-render.js` (`renderKpi`), `gauge.js` and `render-gauge-status.js`.

### `Web/frontend/scripts/editor/semantic.js`
- Three case-insensitive word lists (ok, warn, danger), `httpTone`, `toneOf`, `axisTones`, `isToneColumn`, `TONE_TOKENS`.
- HTTP codes are tried first on code fields, then the word lists.

Used by `widget-render.js` (table cells), `status-strip.js`, `charts.js` and `inspector-extra.js`.

### `Web/frontend/scripts/editor/fit-rows.js`
- `fitRows(wrap, more, { rows, head, noun })` hides rows that do not fit whole, labels the button, and switches to scrolling when the button is clicked. It is driven by a `ResizeObserver`.
- It reads `wrap.clientHeight`, each row's `offsetHeight` and the header's `offsetHeight`.

Used by `renderTable` (rows `tbody tr`, head `thead`) and `renderStatus` (rows `.status-row`, no head).

## Testing approach

- `kpi.js` and `semantic.js`: `fast-check` properties against the rules in the requirements, with boundary values mixed in on purpose (`fc.oneof` with the exact thresholds and with 99/100/299/300/399/400/499/500/599/600).
- `fit-rows.js`: the test installs fake `ResizeObserver` and `requestAnimationFrame`, builds a fake `wrap` and `more` with the few members `fitRows` touches, and re-measures the way a browser does (the wrap shrinks by the button height while the button is visible).
- The fake box is a model, not a browser. It does not prove pixel layout. It proves the counting and labelling logic.

## Correctness Properties

**Property 1: Status follows the threshold rules.** For any numeric value, any `higherIs`, and thresholds that are numbers, numeric strings or unset, with the value drawn from exactly on, just below and just above each threshold, `kpiStatus` is `null` when no threshold is set, `'alert'` when the value is past `alertAt`, otherwise `'warn'` when past `warnAt`, otherwise `'ok'`. Past means `>=` for `'bad'` and `<=` for `'good'`. A non-number value gives `null`. _Validates: Requirements 1.4, 1.5, 1.6, 1.7, 1.8, 1.10_

**Property 2: Severity never drops when the value gets worse.** For any thresholds in any order (alert below warn included), either `higherIs`, and any two values, if the second is worse than the first (greater for `'bad'`, smaller for `'good'`) then the severity of the second is at least that of the first. _Validates: Requirements 1.9_

**Property 3: Config cleaning is total, idempotent and strict.** For arbitrary input, `normalizeKpiConfig` does not throw, gives thresholds that are finite or `null`, gives `higherIs` `'good'` only for exactly `'good'`, gives `showDelta` and `sparkline` `true` only for exactly `true`, and cleaning twice equals cleaning once. Numeric strings parse. _Validates: Requirements 1.1, 1.2, 1.3_

**Property 4: Delta is the aggregate difference.** For any list of values (numbers, numeric strings, junk, `null`) and any aggregation, `kpiDelta` is `null` for `'count'`, for fewer than two numeric values, and for a non-finite result. Otherwise it equals `aggregate(values) - aggregate(values.slice(0, -1))`. For all-numeric input, `'last'` gives newest minus previous and `'sum'` gives the newest. The input is not changed. A non-array gives `null`. _Validates: Requirements 2.1, 2.2, 2.3, 2.4_

**Property 5: Delta tone is the direction of the move, mirrored by `higherIs`.** For any delta (numbers, `0`, `-0`, `null`, `NaN`, `Infinity`, `undefined`) and any config, the tone is `'flat'` for `null`, `0` and non-finite deltas. For a finite non-zero delta it is `'good'` when the move matches `higherIs`, and flipping `higherIs` swaps `'good'` and `'bad'`. An unset `higherIs` is `'bad'`. _Validates: Requirements 2.5, 2.6, 2.7_

**Property 6: Words and codes map to their tone.** For every listed word in any letter case and with any surrounding whitespace, `toneOf` gives the tone of its list, on any field name. For any integer 100 to 599 (boundaries 100, 299, 300, 399, 400, 499, 500, 599 included), as a number or a padded string, on a field whose name ends in `status` or `code`, `toneOf` gives ok, info, warn or danger by hundreds. _Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5_

**Property 7: Unknown stays uncoloured.** For any value that is not a listed word and not a three-digit code, `toneOf` is `null`. A code on a field that is not a code field is `null`. Empty, whitespace, `null` and `undefined` are `null`. `toneOf` never throws for JSON values. `axisTones` is `null` for empty input and for any axis with one unknown label, and otherwise returns one tone per label equal to `toneOf` of that label. `isToneColumn` is true exactly for names ending in a tone word. _Validates: Requirements 3.6, 3.7, 3.8, 3.9, 3.10, 3.11_

**Property 8: Only whole rows are shown.** For any row heights, box height, header height and button height, after `fitRows` runs the shown rows are a prefix of the rows, their heights add up to at most the room left (measured with the button visible when it is), the first row is shown even if it is too tall, one more row would not have fitted, and the button is visible exactly when some row is hidden. With no rows the button is hidden. _Validates: Requirements 4.1, 4.2, 4.3, 4.5, 4.6, 4.9_

**Property 9: The button says how many rows are hidden.** For any count of hidden rows N above zero and any noun, the button text is `+` plus `N.toLocaleString()`, then ` more `, then the noun, with an `s` unless N is 1. _Validates: Requirements 4.4_

**Property 10: Expanding is permanent.** For any rows, after a click every row is visible, the wrap has `is-expanded`, the button is hidden, and any number of later resizes with any new box height leave it that way. The returned cleanup disconnects the observer. _Validates: Requirements 4.7, 4.8_

## What is deliberately not here

- Rendering, colours and the inspector are not tested here. The tone tokens are only checked to exist.
- No change to behaviour that no property contradicts. Where a property shows the code is wrong, the fix is a task and is recorded in `results.md`.
