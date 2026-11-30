# Design Document

## Overview

**Retroactive design.** The code described here already exists. This document says how it works today, which parts the properties will check, and which suspected defects the properties may expose. Items marked as suspicions come from reading the code. They were checked afterwards by the property tests, see `results.md`.

A layout file is an ordinary board definition whose binding `sourceId` values are placeholders such as `{{metrics}}`. All the logic is in one pure module, `Web/frontend/scripts/editor/template.js`. Three thin DOM files call it.

```
export:  view/main.js ──▶ toTemplate(dash, nameOf).definition ──▶ export.js DownloadLayout ──▶ <name>.template.json
import:  file ──▶ parseTemplate ──▶ normalizeDashboard ──▶ templateSlots ──▶ (dialog: suggestMapping, owner picks)
              ──▶ fillTemplate ──▶ normalizeDashboard ──▶ POST /api/dashboards ──▶ /edit/<id>
```

No server change. The server sees a normal dashboard create call, so no route, query or stored column belongs to this feature.

## Architecture

The split is pure logic and DOM.

- `template.js` has no DOM and no network. Tests import it directly.
- `home/import.js` holds the dialog state (`sources`, `pending`) and calls the pure functions.
- `view/export.js` and `view/main.js` build the download. They hold no template rules.

## Components and Interfaces

### `Web/frontend/scripts/editor/template.js` (pure)

- `MAX_TEMPLATE_BYTES` is 1048576.
- `slugify(name)` lowercases, turns each run of characters outside `a-z0-9` into one `-`, trims `-` from both ends, cuts to 40 characters, and returns `source` when nothing is left. A non-string is turned into a string first, and `null` or `undefined` becomes `''`.
- `placeholderName(sourceId)` returns the name inside `{{ name }}` when it matches `^\{\{\s*([A-Za-z0-9_.-]{1,40})\s*\}\}$`, else `null`.
- `templateSlots(def, knownIds)` walks every binding of every widget whose `config.bindings` is an array. It skips ids that are empty, not strings, or known. It returns `[{ key, label, placeholder, widgets, fields }]` in first-use order. `widgets` counts distinct widget ids. `fields` comes from the binding (`xField`, and `yField` unless `agg` is `count`), the table `columns`, the status `timeField`, and `quietField` when `quietAfter` is above 0.
- `fillTemplate(def, mapping, knownIds)` returns a new definition. For each binding it keeps a known or empty id, uses `mapping[id]` when that is a string, and otherwise writes `''`. Widgets without a `config.bindings` array are returned as they are.
- `suggestMapping(slots, sources)` maps a slot to the first unused source whose `slugify(name)` equals `slugify(slot.label)`.
- `toTemplate(def, nameOf)` gives each distinct non-empty id a slug from its name, or `source-N` when the name is missing. It keeps a `taken` count per base slug and adds `-2`, `-3` for repeats. Ids that are already placeholders keep their placeholder name. It then calls `fillTemplate` with the id to `{{slug}}` mapping. It returns `{ definition, sources }`.
- `TemplateError` and `parseTemplate(text)`. The parser rejects non-strings and blank text, text longer than `MAX_TEMPLATE_BYTES`, invalid JSON, and JSON with no `widgets` array. It accepts a bare definition or `{ definition }`. Every error it throws is a `TemplateError` with a sentence for the page.

### `Web/frontend/scripts/home/import.js` (DOM)

- On file choice it checks `file.size` against `MAX_TEMPLATE_BYTES` before reading the file. Then it runs `parseTemplate`, `normalizeDashboard` and `templateSlots`.
- `dropped` is `raw.widgets.length - dash.widgets.length`. When it is above 0 the dialog says how many items are left out and lists `Object.keys(WIDGET_TYPES)`. The count also includes widgets cut by the widget cap.
- Each slot is a `<select>` with a first option "Leave empty for now" and one option per account source. The picked value starts from `suggestMapping`.
- On submit it builds the mapping from the selects, caps the name at 80 characters, falls back to the file's board name, calls `fillTemplate` then `normalizeDashboard`, and posts the result.
- A 401 from the source list or from create redirects to `/login`. Other errors show a message in the dialog.
- File text reaches the page through `h()` and `textContent`. I found no `innerHTML` in the file.

### `Web/frontend/scripts/view/main.js` and `view/export.js` (DOM)

- `main.js` passes a `GetLayout` function to `WireExportButton`. It returns `toTemplate(dash, (id) => registry.byId(id)?.name || null).definition`. The call is a lookup by id. I did not read `public-registry.js`, so "no network request" (9.8) is not confirmed here.
- `export.js` adds a "Layout as JSON" menu item when `GetLayout` is given. `DownloadLayout` stringifies the layout, downloads it as `<SafeName>.template.json`, and shows a toast. `SafeName` replaces `/ \ : * ? " < > |` with `-`.
- `DownloadLayout` is not changed unless a defect is found in it.

### Files the fixes would touch

`Web/frontend/scripts/editor/template.js`, and one line in `Web/frontend/scripts/home/import.js` (read the suggested mapping by own key). `export.js` and `main.js` needed no change. Tests go in `tests/`.

## Data Models

A template is a dashboard definition with widgets of the existing shape. The one rule is that each non-empty `config.bindings[].sourceId` is a placeholder.

```json
{ "name": "Homelab", "widgets": [
  { "id": "w1", "type": "line", "config": { "bindings": [ { "sourceId": "{{metrics}}", "xField": "ts", "yField": "cpu", "agg": "avg" } ] } }
] }
```

`templateSlots` returns:

| Field | Meaning |
|---|---|
| `key` | the raw `sourceId` string, so `{{ m }}` and `{{m}}` are two slots |
| `label` | the placeholder name, or the raw id when it is not a placeholder |
| `placeholder` | true when `key` is a placeholder |
| `widgets` | count of distinct widget ids that use the slot |
| `fields` | field names those widgets read through the slot |

`normalizeDashboard` in `model.js` caps `sourceId` at 64 characters and widgets at 200 (`MAX_WIDGETS`). It builds a new object from known keys, so unknown keys such as `__proto__` are not copied by it.

## Gaps found by reading the code, confirmed by the properties (see results.md)

These started as suspicions. The properties confirmed them, see `results.md`.

**(a) Suffix collisions in `toTemplate`.** The counter is per base slug, and the suffixed name is never checked against other names. Sources named `Metrics`, `Metrics` and `Metrics 2` would give `metrics`, `metrics-2` and then `metrics-2` again. The `source-N` fallback and a source literally named `source 2` could collide the same way. Placeholders that were already in the board are also not entered into `taken`, so a new slug may equal one of them. Intended fix: keep a set of used slugs and try `-2`, `-3` until one is free, cutting the base so that slug plus suffix is at most 40 characters.

**(b) Over-long suffixed slugs.** `slugify` can return 40 characters, and `-2` makes 42. `placeholderName` only accepts 1 to 40, so the importer would treat that placeholder as an unknown source. Intended fix: the same cut as in (a).

**(c) `fillTemplate` and malformed bindings.** It calls `pick(b.sourceId)` for every item of a `bindings` array. A `null` binding would throw, and a string binding would be spread into characters. Intended fix: leave a binding that is not a plain object as it was.

**(d) Plain-object lookups with file keys.** `fillTemplate` reads `mapping[id]` and `suggestMapping` writes `mapping[slot.key]` on a plain object, with keys that come from the file. The `typeof === 'string'` check in `fillTemplate` already stops `__proto__`, `constructor` and `toString` from mapping, so those lookups were safe for strings. The gap was in `suggestMapping`, where assigning to a `__proto__` key is silently lost, so a `__proto__` slot lost its match. Intended fix: read the mapping with `Object.hasOwn`, and build the result of `suggestMapping` so that `__proto__` is stored as an own key. `suggestMapping` also reads `s.id` and `s.name` on each source and would throw on a `null` entry.

**(e) Placeholder text contains an id (requirement 1.2).** A placeholder comes from a source name. If a name slugifies to a string that contains another source's id, the exported JSON contains that id as a substring. Real ids are generated by the server, so this may not matter in practice. The P1 generator will draw ids that a slug cannot contain (uppercase letters or `_`) unless the owner decides that 1.2 must hold for every id. This needs a decision before the property is final.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Requirements 8 and 9 are not properties. Requirement 8 is checked by example tests on the two real template files. Requirement 9 is checked by reading `import.js`, `export.js` and `main.js`.

### Property 1: Export strips ids

For any board and any naming function, the output of `toTemplate` contains none of the original source ids as a substring of `JSON.stringify(definition)`, every non-empty binding `sourceId` is a placeholder, empty ones stay empty, and everything except binding `sourceId` values equals the input. The input is not mutated.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**

### Property 2: Placeholder names are unique and valid

For any set of sources with arbitrary names (empty, missing, non-ASCII, 40 or more characters, and names that collide after suffixing such as `Metrics`, `Metrics`, `Metrics 2` and `source 2`), `toTemplate` gives each distinct id a different placeholder. Every placeholder passes `placeholderName`. The same input gives the same output twice.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7**

### Property 3: Export then import round trip

For any board, `toTemplate` followed by `fillTemplate` with the inverse mapping (placeholder to original id) deep-equals the original definition. When the board's own ids are passed as known ids to `templateSlots`, the result is empty.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 4: Slots

For any JSON value used as a definition and any list of known ids, `templateSlots` does not throw. Its keys are distinct, in order of first use, never known, never empty, and always strings. Each `widgets` count equals the number of distinct widget ids using that key. Each `fields` list contains the fields named in requirement 4.6.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

### Property 5: Fill

For any definition, mapping and known ids, `fillTemplate` writes the mapped string for mapped keys and `''` for unmapped keys. A non-string mapping value counts as unmapped. Inherited keys (`__proto__`, `constructor`, `toString`) never map. Known ids pass through. The input is not mutated, nothing except `sourceId` values changes, and malformed widgets, configs and bindings do not throw.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8**

### Property 6: Name matching

For any slots and sources, `suggestMapping` does not throw and never uses a source twice. Its keys are own keys that are slot keys, and its values are strings. A mapped source has the same slug as its slot. When several sources match, the first unused one is chosen. No match leaves the slot out.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**

### Property 7: Parse totality

For any string, `parseTemplate` either returns an object with a `widgets` array or throws a `TemplateError`. No other error type is thrown. Non-strings, blank text and text over `MAX_TEMPLATE_BYTES` are rejected. A bare definition and a `{ definition }` wrapper are both accepted and give the definition.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7**

### Property 8: Hostile import

For any hostile JSON text (wrong types, huge strings, `__proto__` and `constructor` keys at any depth, unknown widget types, many widgets), the chain `parseTemplate`, `normalizeDashboard`, `templateSlots`, `fillTemplate` does not throw once the text parses as a board. The result has no widget of unknown type, at most 200 widgets, strings within their caps, and `Object.prototype` is unchanged afterwards.

**Validates: Requirements 7.8, 7.9**

## Error Handling

- A bad file never throws past `parseTemplate`. It throws a `TemplateError` whose message the dialog shows under the file input.
- The dialog checks `file.size` first, so a large file is never read.
- A non-`TemplateError` during file handling (for example a failed source list) shows "Couldn't read your sources" with the error message. The source cache is cleared so the next try loads again.
- A failed create shows "Couldn't create the dashboard" and re-enables the button. A 401 goes to `/login`.
- Items with unknown widget types are dropped by `normalizeDashboard`, and the dialog tells the owner how many.
- An unmapped slot is not an error. Its widgets come in unbound.
- `DownloadLayout` catches any error, logs it and shows an error toast.

## Testing Strategy

Property tests use `fast-check` with `node:test` and at least 100 runs each. They need no database and no network. Each file opens with the two comment lines from the testing rules, for example `// Feature: layout-templates, Property 2: placeholder-names` and `// **Validates: Requirements 2.1-2.7**`. The `pbt-writer` agent writes them.

| Property | File |
|---|---|
| 1 | `tests/layout-templates-p1-export-strips-ids.test.mjs` |
| 2 | `tests/layout-templates-p2-placeholder-names.test.mjs` |
| 3 | `tests/layout-templates-p3-round-trip.test.mjs` |
| 4 | `tests/layout-templates-p4-slots.test.mjs` |
| 5 | `tests/layout-templates-p5-fill.test.mjs` |
| 6 | `tests/layout-templates-p6-name-matching.test.mjs` |
| 7 | `tests/layout-templates-p7-parse-totality.test.mjs` |
| 8 | `tests/layout-templates-p8-hostile-import.test.mjs` |

Example tests in `tests/template.test.mjs` cover Requirement 8: the real `APP1/dashboard.template.json` and `APP2/dashboard.template.json` pass `parseTemplate`, keep their widget count through `normalizeDashboard`, list only placeholder slots, and export again to the same slots. A search of `Web/` for the app names covers 8.5.

Requirement 9 has no DOM tests. It is checked by reading the three DOM files, as in the Components section. Items I could not confirm from those files (9.8) stay open until `public-registry.js` is read.

The first run of P2, P5, P6 and P8 failed on the suspicions, and those failures are the evidence for the fixes. P3 was rerun after each fix.
