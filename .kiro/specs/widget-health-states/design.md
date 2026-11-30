# Design Document: Widget Health States

## Overview

`widget-render.js` decides, in `renderData`, what a data widget shows. That decision was spread across an async DOM function, which Node can't import. This design pulls the decision into pure functions in `quiet.js` so it can be property-tested. `widget-render.js` keeps the DOM work: the skeleton, the problem message, the ghost badge and the retry button.

Behaviour stays the same except the timestamp fix in Requirement 1.3.

## Architecture

```mermaid
flowchart TD
  L[loadRows: registry.rows per binding] -->|ok| H
  L -->|throws| K[keepLastRows]
  K -->|every binding has last rows| H
  K -->|else| E[error]
  H[widgetHealth] --> S{state}
  E --> S
  S -->|error| P1[problem: Couldn't load]
  S -->|empty| P2[problem: No rows yet]
  S -->|missing| P3[problem: No column]
  S -->|ready| R[render widget, then mark quiet if any]
```

## Components

### `quiet.js` (pure, no imports)

Existing: `parseTime`, `findTimeField`, `lastSeen`, `normalizeQuietConfig`, `staleState`, `ageText`, `quietText`.

New:

```js
keepLastRows(error, kept)
// kept: ({ rows, at } | null)[], one per binding
// -> { rowSets, unreachable } when every entry is set, else { error }

findMissingField(needed, rowSets)
// needed: string[][], the fields each binding reads
// -> { index, field } | null

widgetHealth({ error, rowSets, needed, unreachable, config })
// -> { state: 'error' | 'empty' | 'missing' | 'ready', missing, quiet }
// quiet: null | { reason: 'unreachable' | 'stale', seenAt }
```

`parseTime` gets a calendar check: after the ISO or nginx pattern matches, month, day, hour, minute and second are range-checked and the day is checked against the month length (leap years included). Out of range gives `null`. `24:00` stays valid for ISO, because ISO 8601 allows it and `Date.parse` reads it.

### `widget-render.js`

`loadRows` calls `keepLastRows` in its catch. `renderData` builds `needed` from `neededFields` (it needs `WIDGET_TYPES`, so it stays here) and calls `widgetHealth` for the order of checks, then draws. `markQuiet` is unchanged.

## Error handling

`widgetHealth` does not throw on odd input: a `rowSets` entry that is not an array counts as empty, and rows that are not objects are skipped.

## Correctness Properties

### Property 1: Timestamps round-trip
For any instant from 2001 to 2099, writing it as ISO (with `Z` or a numeric offset, with and without a fraction), as nginx text, or as epoch seconds or milliseconds (number or string) and parsing it gives the instant back. The boundaries 1e9, 1e12 and 1e14 are included.
**Validates: Requirements 1.1, 1.5**

### Property 2: Parsing is total and refuses impossible dates
`parseTime` never throws and returns a finite number or `null` for any input. Text with no date, or with a day, month, hour, minute or second that does not exist, gives `null`.
**Validates: Requirements 1.2, 1.3, 1.4**

### Property 3: Quiet exactly past the window
For any rows, window and now, `staleState(...).quiet` is true if and only if the window is on and now minus the newest time is greater than the window in ms. This holds at the window, one ms before and one ms after it, for any row order, and never for future times.
**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 4: Which column is used
With no parseable time in the quiet field, or no rows, the result is not quiet with `lastSeen` null. A set `quietField` is used even when another column parses better, with no fallback. With no set field, the column is the one `findTimeField` returns, which has at least 80% parseable values.
**Validates: Requirements 2.5, 2.6, 2.7, 2.8**

### Property 5: Wording
`ageText` follows the unit boundaries, rounds down, never decreases as age grows, and treats negatives as zero. `quietText` has the right title, prefix and `last heard` or `no word yet` ending.
**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

### Property 6: One state, worst first
For any inputs `widgetHealth` returns exactly one state, chosen in the order error, empty, missing, ready. Quiet is only set when the state is ready, unreachable beats stale, the time shown is as in Requirements 4.6 and 4.7, and reversing the rows changes nothing.
**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**

### Property 7: A failed refresh keeps the last rows
`keepLastRows` returns the kept row arrays (same references, same order) and the smallest `at` when every binding has kept rows, and the original error otherwise.
**Validates: Requirements 5.1, 5.2, 5.3**

## Testing Strategy

Property tests use `fast-check`, with arbitraries that include the exact limits (`fc.oneof` with the boundary values). Requirement 6 (message wording, the retry button, `role="alert"`) lives in DOM code that Node can't import, so it has no test. It was checked by reading `widget-render.js` only. Mutation testing runs 12 hand-written mutants of `quiet.js` before and after the property tests.
