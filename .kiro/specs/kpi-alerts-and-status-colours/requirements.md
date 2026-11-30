# Requirements Document

> **Retroactive spec.** This feature was first built with Claude Code while our Kiro credits ran low, before any spec existed (see `docs/KIRO.md`, "Other AI tools we used"). This spec states the intended behaviour, read from the code, its tests and its git history (`73ca952`, `1167ba2`). The tasks are the Kiro work done against it: property tests, mutation testing, and fixes for what the properties found.

## Introduction

Four small pieces of the skeleton decide what a board's numbers and labels look like at a glance:

- **KPI thresholds.** A Number widget can turn warn or alert when its value reaches `warnAt` or `alertAt`.
- **Change since the previous row.** A Number widget can show how far its value moved when the newest row arrived (`showDelta`), and whether that move is good or bad.
- **Semantic tones.** Status words (`dead`, `healthy`) and HTTP codes (`503`) are coloured ok, info, warn or danger by meaning. Unknown values stay uncoloured.
- **Whole-row tables.** A table or uptime list shows only rows that fit whole, plus a "+N more rows" button, so exports never cut a row in half.

All of it is general skeleton code in `Web/frontend/scripts/editor/` (`kpi.js`, `semantic.js`, `fit-rows.js`). No board, and no app, is named in it.

Out of scope: the sparkline (covered by `tests/sparkline-thresholds.test.mjs`), the gauge and status-strip rendering, colours and CSS, and the inspector controls.

## Glossary

- **Threshold**: `warnAt` or `alertAt`, a number or `null` (not set).
- **Past a threshold**: with `higherIs: 'bad'` the value is greater than or equal to the threshold. With `higherIs: 'good'` it is less than or equal to it.
- **Status**: `'alert'`, `'warn'`, `'ok'`, or `null` (no status).
- **Delta**: the aggregate of all rows minus the aggregate of all rows except the newest.
- **Tone**: `'ok'`, `'info'`, `'warn'` or `'danger'`.
- **Tone field**: a field whose name ends in `status`, `state`, `health`, `level`, `result`, `outcome` or `alive` (any case).
- **Code field**: a field whose name ends in `status` or `code` (any case).
- **Whole row**: a row that fits inside the box height, after the header, without being cut.

## Requirements

### Requirement 1: Thresholds give a status

**User Story:** As a homelabber, I want the CPU number to turn amber and then red, and as a spreadsheet person I want my savings to turn red when they fall too low.

#### Acceptance Criteria
1.1 `normalizeKpiConfig` SHALL turn `warnAt` and `alertAt` into a finite number or `null`. A finite number or a numeric string such as `"70"` or `"$1,000"` becomes a number. `null`, `undefined`, `""`, text that is not a number, `NaN`, `Infinity`, booleans, objects and arrays become `null`.
1.2 `normalizeKpiConfig` SHALL set `higherIs` to `'good'` only when it is exactly `'good'`, and to `'bad'` otherwise. It SHALL set `showDelta` and `sparkline` to `true` only when they are exactly `true`.
1.3 `normalizeKpiConfig` SHALL NOT throw for any input, including `undefined`, and SHALL be idempotent.
1.4 WHEN the value is not a number (`null`, `""`, `"n/a"`, `NaN`, `Infinity`) THE `kpiStatus` SHALL be `null`.
1.5 WHEN neither threshold is set THE `kpiStatus` SHALL be `null`.
1.6 WHEN `higherIs` is `'bad'` THE value SHALL be past a threshold when it is greater than or equal to it. WHEN `higherIs` is `'good'` it SHALL be past when it is less than or equal to it. A value exactly equal to a threshold trips it in both modes.
1.7 THE `kpiStatus` SHALL be `'alert'` WHEN the value is past `alertAt`, otherwise `'warn'` WHEN it is past `warnAt`, otherwise `'ok'`. A threshold that is `null` is never passed.
1.8 `alertAt` MAY sit on the "good" side of `warnAt` (for example `higherIs: 'bad'`, `warnAt: 80`, `alertAt: 50`). THE alert rule SHALL still win: the value 60 is `'alert'`. The code does not reorder or reject the thresholds.
1.9 WHEN the value moves in the worse direction (up for `'bad'`, down for `'good'`) THE severity (`ok` < `warn` < `alert`) SHALL NOT go down, for any thresholds in any order.
1.10 THE value SHALL be read the same way as KPI numbers elsewhere: numeric strings such as `"85%"` count as numbers.

### Requirement 2: Change since the previous row

**User Story:** As a reader, I want to see whether the number went up or down since the last row, and whether that is good news.

#### Acceptance Criteria
2.1 `kpiDelta(values, agg)` SHALL return `aggregate(values, agg) - aggregate(values without the newest row, agg)`.
2.2 THE `kpiDelta` SHALL return `null` WHEN `values` is not an array, WHEN `agg` is `'count'`, WHEN fewer than two values are numeric, or WHEN the result is not a finite number.
2.3 FOR `agg` `'last'` and all rows numeric THE delta SHALL be the newest value minus the one before it. FOR `'sum'` it SHALL be the newest value.
2.4 `values` SHALL be treated in order, oldest first. THE function SHALL NOT change `values`.
2.5 `deltaTone(delta, config)` SHALL be `'flat'` WHEN `delta` is `null`, `0`, or not a finite number.
2.6 OTHERWISE `deltaTone` SHALL be `'good'` WHEN the delta moves toward better (up for `higherIs: 'good'`, down for `'bad'`), and `'bad'` WHEN it moves toward worse. Changing `higherIs` SHALL swap `'good'` and `'bad'`.
2.7 THE default `higherIs` SHALL be `'bad'`, so a drop in an unconfigured KPI is `'good'`.

### Requirement 3: Status words and HTTP codes get a tone

**User Story:** As a homelabber, I want `dead` and `503` to look bad and `alive` and `200` to look good, without setting colours by hand.

#### Acceptance Criteria
3.1 `toneOf(value, fieldName)` SHALL read the text of the value with surrounding whitespace removed, ignoring case.
3.2 THE words `alive up ok okay active running healthy online success succeeded passed pass green yes true enabled` SHALL give `'ok'`.
3.3 THE words `warn warning degraded pending unknown restarting activating reloading slow amber yellow partial` SHALL give `'warn'`.
3.4 THE words `dead down failed failing fail error errored critical crit fatal offline inactive unhealthy stopped crashed red no false disabled` SHALL give `'danger'`.
3.5 WHEN the field is a code field AND the value is exactly three digits (spaces around are fine) from 100 to 599, THE tone SHALL be `'ok'` for 100 to 299, `'info'` for 300 to 399, `'warn'` for 400 to 499 and `'danger'` for 500 to 599.
3.6 HTTP codes SHALL NOT count on a field that is not a code field. `toneOf(200, 'bytes')` and `toneOf(200)` are `null`.
3.7 Anything else SHALL give `null`: unknown words, `""`, whitespace, `null`, `undefined`, numbers outside 100 to 599, four-digit numbers, text such as `"20x"` or `"2.5"`.
3.8 `toneOf` SHALL NOT throw for any JSON value (string, number, boolean, `null`, array, plain object). It returns one of the four tones or `null`.
3.9 `axisTones(labels, fieldName)` SHALL return `null` for a non-array or an empty array. It SHALL return one tone per label WHEN every label has a tone, and `null` WHEN any label has none.
3.10 `isToneColumn(fieldName)` SHALL be true exactly for tone fields, and false for other names, `null` and `undefined`.
3.11 `TONE_TOKENS` SHALL have an entry for each of the four tones.

### Requirement 4: Tables show whole rows

**User Story:** As a viewer exporting a board to PNG or PDF, I want no row cut in half, and I want to know how many rows are not shown.

#### Acceptance Criteria
4.1 `fitRows(wrap, more, opts)` SHALL show the longest run of rows from the top whose heights add up to no more than the wrap height minus the header height. A row that exactly fills the remaining room is shown.
4.2 THE first row SHALL always be shown, even when it is taller than the room.
4.3 WHEN every row is shown THE button SHALL be hidden and no row SHALL be hidden.
4.4 WHEN some rows are hidden THE button SHALL be visible and say `+N more rows`, where N is the number of hidden rows, written with `toLocaleString()`. FOR exactly one hidden row it SHALL say `+1 more row`. THE noun comes from `opts.noun`.
4.5 THE button takes space from the wrap. THE fit SHALL be measured again with the button showing, and the rows shown SHALL still fit whole in that smaller room (the first row excepted, 4.2).
4.6 Hidden rows SHALL be the rows after the shown ones, never a row in the middle.
4.7 WHEN the button is clicked THE wrap SHALL get `is-expanded`, every row SHALL be visible and the button SHALL be hidden. A later resize SHALL NOT hide rows again.
4.8 THE returned cleanup function SHALL disconnect the resize observer.
4.9 FOR a wrap with no rows THE button SHALL stay hidden.
