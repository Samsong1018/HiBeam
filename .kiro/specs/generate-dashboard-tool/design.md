# Design Document

## Overview

The `generate_dashboard` tool in `mcp/hibeam-server.mjs` (the `_server.tool('generate_dashboard', ...)` block, about lines 664 to 710) does five things in order. It reads `GET /api/sources`, checks every id, reads `GET /api/sources/:id/preview` once per id, calls `generateDashboard` in `replace` mode, and calls `explainSection(source, rows)` once per source. With `create` false it returns `{ definition, reasons }` as JSON. With `create` true it also sends one `POST /api/dashboards`.

The tool code already does what requirements 1 to 3 describe. The work in this design is two things:

1. Fix `explainSection` and `fieldReason` in `Web/frontend/scripts/editor/generator.js` so a reason describes only widgets the generator builds (requirement 5, and 4.8 by construction).
2. Add property tests and example tests for the explainer and for the tool itself, then re-run the mutant list.

The power bundle needs a rebuild after the fix, because `mcp/hibeam-server.mjs` imports `generator.js` (requirement 8).

## Architecture

Today `fieldReason` decides its text from the field name and the role only. It never looks at the widgets. That is why a 4th number field is described as having a KPI and charts when `pickKpis` and `lineOver` take only the first 3 measures (`MAX_KPIS`, `MAX_SERIES`).

After the fix, `explainSection` builds the section once with `generateSection`, reads the widgets back, and gives that to `fieldReason`.

```
rows ──▶ sampleOf (plain objects, first 100) ──▶ profileFields ──▶ profiles
                      │
                      └──▶ generateSection(source, sample, { columns: 48, makeId: local counter })
                                   │
                                   ▼
                              widgets ──▶ usedFields(widgets) ──▶ used { y, x }
                                                                    │
profiles + ctx { orderedAxis, time, label, reverse, used } ──▶ fieldReason ──▶ text
```

`generateSection` uses `columns` only in `layoutBands` and `scaleSize`. The pick functions (`pickKpis`, `pickCharts`, `lineOver`, `categoryCharts`) do not read it. So the widgets that exist do not depend on the grid width, and 48 gives the same set the tool builds for any `columns` value.

`explainSection` stays pure and keeps its signature and return shape `{ source, rows, reasons }`. The id counter is a local variable inside `explainSection`, so two calls never share state.

## Components and Interfaces

### `Web/frontend/scripts/editor/generator.js` (changed, frontend style)

**`explainSection(source, rows)`** keeps its shape. New steps:

- `const sample = sampleOf(rows);` and the empty-sample return stay as they are.
- Build `widgets` with `generateSection(source, sample, { columns: 48, makeId })`, where `makeId` is a local counter such as `(prefix = 'w') => \`${prefix}_${++n}\``. The ids are never read.
- `const used = usedFields(widgets);`
- `ctx` keeps `orderedAxis`, `time` and `reverse`, and gains `label` (the same `label` choice `generateSection` makes: the first ordered label, else the first label) and `used`.
- The lines `reasons: profiles.map((f) => ({ field: f.name, role: f.role, reason: fieldReason(f, ctx) })),` and `rows: sample.length,` stay unchanged.

**`usedFields(widgets)`** (new, not exported) reads the widgets and returns `used`. It looks only at `kpi`, `line`, `bar` and `pie` widgets and at their `config.bindings`:

- `used.y` is a `Map` from a `yField` name to `{ kpi, chart }`. `kpi` is the `agg` of the KPI binding that uses the field, or `null`. `chart` is the `agg` of the first line, bar or pie binding that uses it, or `null`. One value is enough for charts because every chart binding for a measure gets `chartAgg(name)`.
- `used.x` is a `Map` from an `xField` name to a `Set` of widget types (`line`, `bar`, `pie`).
- Bindings with an empty `yField` or `xField` are skipped. `Map` is used, not a plain object, so a field called `__proto__` or `constructor` is just a key.

**`fieldReason(f, ctx)`** keeps its signature. The role branches change as follows. Text for `empty`, `text` and the identifier case stays as it is.

| Role | Rule |
|---|---|
| number | Build one KPI clause from `used.y.get(name)?.kpi` and one chart clause from `.chart`. Join the clauses that exist. |
| time | Say "x axis of a line chart" only when `used.x.get(name)` has `line`. Otherwise say it is a timestamp and no line chart is built for it. |
| label | Ordered label with a `line` in `used.x`: today's text. Unordered label with a `bar`: today's text. Otherwise "only shown in the table". |
| category | Claims come from the `bar` and `pie` entries in `used.x`. See below. |

Number clauses, with the aggregation word taken from the real `agg`:

| Class | KPI clause (kpi agg) | Chart clause (chart agg) |
|---|---|---|
| rate | `the KPI shows the latest value` (last) or `the KPI shows the average` (avg) | `charts average it` |
| level | `the KPI shows the latest value` (last) or `the KPI sums it` (sum) | `charts take the latest value per point instead of summing` |
| flow | `the KPI sums it` | `charts sum it` |

- Both clauses present: the text is exactly today's text. Rate: `"x" is a rate, so <KPI clause> and <chart clause>. Adding percentages up would be meaningless.` Level: `"x" is a level (a balance, price or uptime), so <KPI clause> and <chart clause>.` Flow: `"x" is a flow (an amount that accumulates), so the KPI and charts sum it.` The existing tests match `/rate/`, `/latest value/`, `/never added up/`, `/identifier/` and `/no pie/` and keep passing.
- KPI clause only: leave out the chart clause and do not use the word "chart".
- Chart clause only: leave out the KPI clause and do not use the word "KPI".
- Neither: `"x" is a rate|level|flow, so it's only shown in the table. Only the highest-ranked number fields are drawn.` The text has neither the word "KPI" nor the word "chart". Requirement 5.4 is checked by those two words.
- If a clause has an agg that is not in the table, the text falls back to `use <agg>`, as the flow branch does today.

Time field text:

- `line` present and the rows run newest first: today's flipped-lines text.
- `line` present, not reversed: `"x" is a timestamp, so it becomes the x axis of a line chart.`
- No `line` (fewer than 2 rows, no measure, or not the first time field): `"x" is a timestamp, but no line chart is built for it.` When `f.name === time.name`, `reverse` is true and a KPI with `reverseData` exists, add that `"Latest"` means the newest row.

Label text: for an ordered label with no `line`, say it counts as the ordered axis for KPIs only when `f.name === label.name`, and that no line chart is built for it. Any other label with no widget says it is only shown in the table.

Category text: `bar` and `pie` both in `used.x.get(name)` gives today's text (`into a bar and a pie`). `bar` only gives `into a bar but no pie`, followed by the cause. The cause is `(N values is more than 6 slices)` when `f.distinct > MAX_PIE_SLICES`, and otherwise `("<measure>" is not summed, so slices of it would not add up)`, where `<measure>` is the `yField` of that bar's binding. When both causes apply, the distinct count text is used. No `bar` gives `"x" has N repeating values, so it's a category, but only shown in the table.` The coded suffix (`It looks like a code ..., so it's never added up.`) stays for names that match `CODE_HINT`. The category text does not use "a bar" or "a pie" when no such widget exists.

### Decision: why read widgets back and not re-derive the rules

`explainSection` could repeat the pick rules (`MAX_KPIS`, `barMeasure`, "first category only", `rowCount < 2`). That is a second copy of logic that can drift. Calling `generateSection` and reading the bindings means a reason cannot name a widget the generator did not build. It also makes requirement 4.8 true by construction, because the word for an aggregation comes from the binding's own `agg`. The cost is one extra `generateSection` call per source, on at most 100 rows.

### `mcp/hibeam-server.mjs` (no change planned)

The tool already follows requirements 1 and 2 by my reading of the block. The fix needs no change here. If a mutant or a test shows a gap, the new code follows the code style note below.

### `tests/` (new files)

- `tests/generate-dashboard-tool-arbitraries.mjs`: shared arbitraries and helpers. Not a test file, so `tests/*.test.mjs` does not pick it up. It reuses `source`, `counter` and `plainRows` from `tests/generator-arbitraries.mjs`.
- `tests/generate-dashboard-tool-fake-fetch.mjs`: the preload used by P6.
- `tests/generate-dashboard-tool-p1-coverage.test.mjs` to `-p6-tool-contract.test.mjs`: the property tests.
- `tests/generate-dashboard-tool-examples.test.mjs`: example tests.

`tests/generator-explain.test.mjs` got new pinned cases for the counterexamples. Its existing cases are unchanged.

## Data Models

`used` (internal to `generator.js`):

```js
{
  y: Map<string, { kpi: 'sum'|'avg'|'last'|'count'|null, chart: 'sum'|'avg'|'last'|null }>,
  x: Map<string, Set<'line'|'bar'|'pie'>>
}
```

The return value of `explainSection` is unchanged:

```js
{ source: string,            // cut to 80 characters, or 'Source'
  rows: number,              // size of the sample
  reasons: [{ field: string, role: Role, reason: string }] }
```

The sample is the first 100 plain-object rows. `sampleOf` filters out non-objects first and then takes 100 (`.filter(isPlainObject).slice(0, SAMPLE_SIZE)`). The tests follow the same rule as `plainRows` in `tests/generator-arbitraries.mjs`.

The fake API fixture for P6 is a JSON file named by the env var `HIBEAM_FAKE_FIXTURE`:

```json
{ "sources": [{ "id": "s1", "name": "S", "type": "rest" }],
  "previews": { "s1": [ ...rows or a non-array... ] },
  "saveStatus": 200 }
```

The request log is a file named by `HIBEAM_FAKE_LOG`, one JSON line per request: `{ "method": "GET", "path": "/api/sources", "body": null }`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system. Properties are the bridge between the written requirements and automated tests.*

Each property is one `fast-check` test file. Properties 1 to 5 run the default 100 runs or more. Each file starts with `// Feature: generate-dashboard-tool, Property N: <name>` and `// **Validates: Requirements x.y**`.

### Property 1: One entry per profiled field

For any source and any rows, `explainSection` returns `rows` equal to the count of plain objects among the first 100 plain-object rows and `source` equal to the name cut to 80 characters (or `Source` when empty). `reasons` has exactly one entry per field `profileFields` returns, with unique `field` values in first-seen order, `role` equal to the profile role, and a non-empty `reason` that contains the field name in double quotes. A field with role `empty` has a reason that says it has no values in the sample. An empty sample gives `rows` 0 and no reasons. Arbitraries include exactly 100 and 101 rows, field names of exactly 120 and 121 characters, non-object rows mixed in, and fields whose values are all empty. _Validates 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9._

### Property 2: The explained aggregation is the real aggregation

For any rows, build the section with `generateSection` and read every binding that has a `yField`. An oracle written in the test, with its own regexes for rate, level and identifier, decides the class from the field name. Then: a rate never has agg `sum` and its reason does not match `/sum/i`; a level has agg `last` in line, bar and pie bindings; a flow has agg `sum`; an identifier or a coded category is never a `yField`; and for every number field the reason contains the word for each real agg (`avg` is `average`, `last` is `latest value`, `sum` is `sums` or `sum`). The identifier reason says it is only shown in the table, and the coded category reason says it is never added up. _Validates 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8._

### Property 3: Every claim is backed by a widget

For any rows, read the widgets of the section and check each reason against them. A reason that says "KPI" belongs to a field that has a KPI binding. A reason that says "chart" or "charts" belongs to a number field that a line, bar or pie binding uses as `yField`. A number field with no KPI and no chart says it is only shown in the table. A time field is described as the x axis of a line chart if and only if a line widget has it as `xField`. A category field is described as `a bar` if and only if a bar groups by it, and `a pie` if and only if a pie groups by it. A category with more than 6 distinct values says `no pie`. A label described as an axis is the `xField` of some widget. Arbitraries force more than 3 number fields, two time fields, two category fields, 1-row samples, and categories with exactly 6 and exactly 7 distinct values. _Validates 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11._

### Property 4: Deterministic and read-only

For any source and rows, two calls to `explainSection` return deeply equal results. Calling `explainSection` and `generateDashboard` with deeply frozen source, rows and base dashboard does not throw and leaves the inputs deeply equal to a copy taken before. Changing or removing the plain-object rows after the first 100 does not change the result. _Validates 6.1, 6.2, 6.3, 6.4._

### Property 5: No row values in the explanation

For any rows, plant unique sentinel strings as values (a short text value, a category value, a label value, a timestamp, and a value in the 101st plain-object row). Field names and the source name are different from every sentinel. The JSON of the explanation contains none of them. Number values are not planted because digits can match counts such as `rows`. _Validates 7.1, 7.2, 7.3._

### Property 6: The tool contract holds end to end

For any generated sources, rows (including a non-array preview result), `columns` (omitted or one of the four values) and `create` (omitted, false or true), call the tool through the MCP client and check the fake's request log and the response:

- The first logged request after login is `GET /api/sources`, and the preview requests follow in the order of `source_ids`, one per id.
- With `create` omitted or false there is no `POST /api/dashboards`. With `create` true there is exactly one.
- The response `reasons` deep-equal `explainSection(source, rows)` per source, in order, with one entry per id. A non-array preview counts as no rows.
- With `create` false, the previewed `definition.grid.columns` equals the argument or 48, `showGrid` is true, and `definition.name` equals `name`.
- The posted body equals the definition from a preview of the same inputs once widget ids are stripped. The `create` response starts with `Created dashboard` and ends with the reasons as JSON.
- With `create` false, the response text contains none of the planted sentinel row values.
- A call with any unknown id returns an error that starts `Unknown source id(s): ` and lists every missing id, and the log has no preview request.

P6 runs about 15 times, not 100. Each run is a tool call over stdio. The pure logic behind the response is covered by P1 to P5 at 100 runs. _Validates 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 2.1, 2.2, 2.3, 2.5, 3.1, 7.2._

Requirements not covered by a property: 1.1, 1.8, 2.4, 2.6, 8.1 and 8.2. They have examples below, or (8.x) the build step. 1.8 has no test. The Generator can refuse only with `too_many_widgets` (more than 200 widgets) or `too_tall`, and one source gives at most 8 widgets by my reading of `generateSection` (a label, 3 KPIs, a line, a bar, a pie, a table), so 10 sources cannot reach either.

## Error Handling

- `explainSection` does not catch errors. The tool calls `generateDashboard` on the same rows first, so a throw inside `generateSection` would already fail the tool call before the explainer runs, and the tool wraps both in a `try` that returns `ErrorResult`. `explainSection(null, null)` still returns `{ source: 'Source', rows: 0, reasons: [] }` (an existing test covers it).
- An unknown id gives `Error: Unknown source id(s): a, b. Use list_sources.` and no preview request. This is existing tool behavior and P6 checks it.
- A failed save returns `Error: ...` from `ErrorResult` and nothing else (example test with the fake returning a failure status).
- The reasons hold field names, the source name, the distinct count and fixed text only (requirement 7.1). The fix adds no new input to the text except the `yField` name of the bar, which is a field name.

## Testing Strategy

PBT applies to `explainSection`, `profileFields` and `generateSection`, which are pure functions over large input spaces. It applies to the tool as a thin wrapper, with a fake in place of the network. It does not apply to the build step.

Property tests use `fast-check` and `node:test`, with `node:assert/strict`. P1 to P5 use the default 100 runs or more. P6 uses about 15 (see above).

**Real fixtures.** The examples and a part of P2 and P3 use `DemoHistory` and `DemoServices` from `APP1/agent/simulate.mjs`, the same fixtures `tests/generator-explain.test.mjs` uses, so a rule change that breaks the homelab board fails a test.

**Arbitraries.** `tests/generator-arbitraries.mjs` picks field names from a fixed list of 17 and rarely gives more than 3 number fields, two time fields or exact boundary sizes. The new arbitraries build rows by role: number fields with rate, level, flow and identifier names, time fields, categories with a chosen distinct count, ordered labels and empty fields. They add boundary lengths (100 and 101 rows, 120 and 121 character names) and non-object rows.

**P6 harness.** The test starts `mcp/hibeam-server.mjs` as a child process with the MCP SDK client over stdio (`@modelcontextprotocol/sdk` is a dependency in `package.json`, and the server already uses `StdioServerTransport`). The child runs `node --import tests/generate-dashboard-tool-fake-fetch.mjs mcp/hibeam-server.mjs` with `HIBEAM_USERNAME`, `HIBEAM_PASSWORD`, `HIBEAM_BASE_URL`, `HIBEAM_FAKE_FIXTURE` and `HIBEAM_FAKE_LOG` set. The server loads `.env` files with `dotenv`, which does not replace variables that are already set, so the child's values win.

The preload replaces `globalThis.fetch` with an in-process fake. No socket is opened, so the testing rule "no database, no network" holds.

- `POST /api/auth/login` returns 200 with a `Set-Cookie: sid=...` header and `{ success: true, data: {} }`. The server reads that header with `SessionCookieFrom`.
- `GET /api/sources` returns `data` from the fixture `sources`.
- `GET /api/sources/:id/preview` returns `data` from `previews[id]`.
- `POST /api/dashboards` returns `data: { id, definition: <body>, public: false, updatedAt }`. This shape is what `SummariseDashboard` reads. I have not checked it against the real route, so the test treats it as the fake's own contract.
- Every other request gets a 404 with `{ success: false, error: 'not found' }`.
- Every request except login is appended to the log file as one JSON line.

The test rewrites the fixture file and empties the log before each run, so one child process serves all runs.

**Example tests** (`tests/generate-dashboard-tool-examples.test.mjs`):

- The three cases from the requirements introduction: a 4th number field, a second time field and a 1-row sample, and a second category field. Each asserts the fixed reason. These are the tests that fail before the fix. By reading the code they should fail now, but I have not run them.
- `Amount (%)` is a rate.
- Arguments (1.1): 0 ids, 11 ids, a 121 character name and `columns` 50 each fail or return `isError`, and the log has no request.
- A failed save (2.4): the fake returns a failure status for the POST, and the result has `isError`.
- The previewed definition passes `validateDashboardDefinition` from `Web/backend/lib/validators.js` (2.6), loaded with `createRequire` as `tests/generator-explain.test.mjs` does.
- The existing reasons from `tests/generator-explain.test.mjs` still match.

**Mutation check.** The mutants are in `tools/mutants/generate-dashboard-tool.json`, 13 in all. The baseline was recorded before any new tests, with `tests/power-bundle.test.mjs` removed from the scratch copy because it fails on every copy and would kill every mcp mutant on its own. Result: 5 of 13 killed (4 by both suites, 1 by the example tests only) and 8 survived (2 in the generator, all 6 in the mcp server). After the new tests are in, re-run the list. Each survivor must be killed by a test, or recorded in the task notes as an equivalent mutant with the reason.

**Order of work.** Write the tests, fix `generator.js`, run the full suite, re-run the mutants, then `npm run build:power`. After that `tests/power-bundle.test.mjs` must pass (8.2). Before the fix, P3 and the three example tests are expected to fail, and that is the evidence for the fix tasks. `npm run check && npm test` must pass at the end.

## Code style note

- `mcp/hibeam-server.mjs` is backend style. If any new code goes in it: locals use the `tmp` prefix (`tmpRows`), parameters use `p` (`pParam`), functions are PascalCase (`MakeWidgetId`), and braces are Allman, with the opening brace on its own line. This design plans no change there.
- `Web/frontend/scripts/editor/generator.js` is frontend style: camelCase, K&R braces, no `tmp` or `p` prefixes. Do not rename its locals or move its braces to match the backend. `usedFields` and the changes to `fieldReason` follow the style already in the file.
- New test files are plain ES modules in the style of `tests/generator-explain.test.mjs`.

## What is deliberately not here

- No change to widget layout or sizing. That belongs to the `dashboard-generator` spec.
- No change to which widgets the generator builds. The fix only changes the words.
- No change to the tool's arguments, its return shape or its HTTP calls.
- No server route or database change.
