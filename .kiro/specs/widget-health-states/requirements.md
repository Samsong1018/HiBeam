# Requirements Document

> **Retroactive spec.** The "gone quiet" ghost and the per-widget health states were first built with Claude Code, before this spec existed (see `docs/KIRO.md`, "Other AI tools we used"). This document states the behaviour the code is meant to have. The tasks in `tasks.md` are the Kiro work done against it: extracting the state decision into pure functions, property tests, a mutation baseline, and a fix for what the properties found.

## Introduction

A data widget (chart, KPI, gauge, status strip, table) can be in one of several states besides "showing numbers". It can be loading, it can have failed to load, its source can be empty, a column it needs can be gone, or its source can have stopped reporting ("gone quiet"). This feature defines which state a widget shows and what the text says. The logic lives in `quiet.js` (pure) and `widget-render.js` (DOM).

Out of scope: the uptime strip's slot logic in `status-strip.js` (covered by `tests/gauge-status.test.mjs`, not a health state), KPI captions and table formatting, the source registries' fetching, and the inspector controls for `quietAfter`.

## Glossary

- **Rows**: the array of row objects a source returns for one binding.
- **Window**: `config.quietAfter`, in minutes. One of 0 (off), 5, 15, 60, 1440, 10080, 44640.
- **Quiet field**: `config.quietField`, the timestamp column. Empty means "find one in the rows".
- **Newest time**: the largest parseable time in the quiet field across all rows, in epoch ms.
- **Stale**: the newest time is more than the window before now.
- **Unreachable**: a refresh failed and the widget shows the last rows that did load.
- **Health state**: one of `error`, `empty`, `missing`, `ready`.

## Requirements

### Requirement 1: Reading a timestamp

**User Story:** As a board builder, I want the quiet check to read the timestamps my logs and APIs actually produce, so a widget isn't marked quiet or alive by mistake.

#### Acceptance Criteria
1.1 `parseTime` SHALL return epoch milliseconds for ISO 8601 date-times (with `T` or a space, optional seconds, fraction and `Z` or numeric offset), for a date alone, for nginx/Apache `24/Nov/2026:10:04:31 +0000` times, and for epoch numbers or numeric strings in seconds (1e9 up to but not including 1e12) or milliseconds (1e12 up to but not including 1e14).
1.2 `parseTime` SHALL return `null` for anything that has no full date: clock-only text such as `14:05`, small numbers, empty or blank text, `null`, booleans, objects and text that is not a timestamp.
1.3 `parseTime` SHALL return `null` for a timestamp whose parts do not exist: a day that is not in its month (`2026-02-31`, `31/Feb/2026:10:00:00`), a month above 12, an hour above 23, or a minute or second above 59. It SHALL NOT roll them over into another date.
1.4 `parseTime` SHALL NOT throw for any input.
1.5 A numeric offset or nginx zone SHALL move the result so the same instant written in different zones gives the same value.

### Requirement 2: When a widget is quiet by age

**User Story:** As a homelabber, I want a widget to fade when its newest row is older than I chose, so I can see at a glance that a source stopped.

#### Acceptance Criteria
2.1 WHEN the window is 0 or not one of the offered values THEN `staleState` SHALL report not quiet.
2.2 WHEN the window is on and the newest time is more than `window x 60000` ms before now THEN `staleState` SHALL report quiet. Exactly at the window it SHALL report not quiet.
2.3 THE newest time SHALL NOT depend on row order. Newest-first and oldest-first rows give the same result.
2.4 A timestamp in the future SHALL NOT make a widget quiet.
2.5 WHEN no row has a parseable time in the quiet field (rows empty, field missing from every row, or no value parses) THEN `staleState` SHALL report not quiet with `lastSeen` null. A board without dates is not stale.
2.6 WHEN `quietField` is set THEN that column SHALL be used, even if another column looks more like a time. A set column that is missing or unparseable SHALL NOT fall back to another column.
2.7 WHEN `quietField` is empty THEN `staleState` SHALL use the column `findTimeField` finds: the first column, in first-seen order, where at least 80% of the non-blank values among the first 25 rows parse as full times. If there is none, the widget is not quiet.
2.8 `normalizeQuietConfig` SHALL return only an offered window (else 0) and a string field of at most 120 characters (else `''`), and applying it twice SHALL give the same result as once.

### Requirement 3: The "last heard" text

**User Story:** As a reader, I want the ghost badge to say how long ago the source last spoke, in words I can scan.

#### Acceptance Criteria
3.1 `ageText` SHALL print `under a minute` below 1 minute, whole minutes as `N min` below 60 minutes, whole hours as `N h` below 48 hours, and whole days as `N days` from 48 hours. It SHALL round down and SHALL treat a negative age as zero.
3.2 `ageText` SHALL NOT shrink as the age grows.
3.3 `quietText` SHALL always give the title `Gone quiet`.
3.4 WHEN the reason is `unreachable` THEN the detail SHALL start with `Can't reach the source`. For any other reason it SHALL start with `No new rows`.
3.5 WHEN a time is given THEN the detail SHALL end with `last heard <age> ago`, where the age is now minus that time. WHEN there is none THEN it SHALL end with `no word yet`.

### Requirement 4: Which state a widget shows

**User Story:** As a reader, I want one clear message when something is wrong, and the worst problem shown first.

#### Acceptance Criteria
4.1 WHEN loading failed and there are no last rows for every binding THEN the state SHALL be `error`, whatever else is true.
4.2 WHEN the load worked or the last rows were kept, and every binding's rows are empty THEN the state SHALL be `empty` ("No rows yet").
4.3 WHEN some binding has rows and a field it needs (its x field, or its y field unless the aggregate is count) is in none of that binding's rows THEN the state SHALL be `missing` and name the first such field in binding order. A binding with no rows SHALL be skipped. A field present with a null value counts as present.
4.4 OTHERWISE the state SHALL be `ready`.
4.5 `error`, `empty` and `missing` SHALL win over any quiet marking. Only a `ready` widget is marked quiet.
4.6 WHEN a `ready` widget is showing last rows after a failed refresh THEN it SHALL be marked quiet with reason `unreachable`, and that SHALL win over `stale`. The time shown SHALL be the oldest load time among its bindings.
4.7 WHEN a `ready` widget loaded normally THEN it SHALL be marked `stale` only if some binding is stale by Requirement 2, and the time shown SHALL be the newest among the stale bindings' newest times.
4.8 Reversing a widget's rows (`reverseData`) SHALL NOT change its health state.

### Requirement 5: A failed refresh keeps the last rows

**User Story:** As a viewer of a shared board, I want the numbers to stay on screen when the source blips, with a clear sign that they are old.

#### Acceptance Criteria
5.1 WHEN a load fails and every binding has last-good rows THEN the widget SHALL use those rows unchanged, and the unreachable time SHALL be the smallest `at` among them.
5.2 WHEN a load fails and any binding has no last-good rows THEN the widget SHALL report the error it got, and keep none of the rows.
5.3 Keeping the rows SHALL NOT change them. It SHALL NOT copy, sort or drop rows.

### Requirement 6: Messages and retry

**User Story:** As a board owner, I want the error to say what to do, and a button to try again.

#### Acceptance Criteria
6.1 THE `error` state SHALL show "Couldn't load this source" with the server's message when it has one other than "Source unavailable", else a hint (the viewer's hint says it will retry on the next refresh).
6.2 THE `error` and `empty` states SHALL show a "Try again" button when the caller gave a retry function. THE `missing` state SHALL NOT.
6.3 THE `error` state SHALL use `role="alert"`.
