# Requirements Document

## Introduction

**Retroactive spec.** This feature was first built with Claude Code before this spec existed (see `docs/KIRO.md`). This spec states the intended behaviour. The tasks are the Kiro work done against it.

The `generate_dashboard` MCP tool lets an agent draft a board from sources. It runs the same rule-based generator as the editor's Generate button. It returns the draft definition plus one plain-English reason per field, so the agent can check the choices before saving. With `create` set to true it also saves the board.

The reasons come from `explainSection` and `fieldReason` in `Web/frontend/scripts/editor/generator.js`. Reading the code, three explanations claim more than the generator builds:

- A number field that no KPI or chart uses is explained as having a KPI and charts, but none is built for it.
- A timestamp field is always explained as the x axis of a line chart, even when no line chart is built.
- A category field is always explained as a bar and a pie, but the pie needs a summing measure, and only the first category field gets charts.

The intended behaviour below is that an explanation describes only widgets the generator really builds for that source. These three cases become fix tasks.

Out of scope: widget layout and sizing (owned by the `dashboard-generator` spec), the Generate dialog in the editor, and source suggestion (`suggestSources`).

## Glossary

- **Tool**: the `generate_dashboard` tool in `mcp/hibeam-server.mjs`.
- **Generator**: `generateDashboard` and `generateSection` in `generator.js`.
- **Explainer**: `explainSection` and `fieldReason` in `generator.js`.
- **Draft**: the dashboard definition the Generator returns, `{ name, grid, widgets }`.
- **Reasons**: the list of Explainer results, one entry per requested source, in the order of `source_ids`.
- **Section explanation**: `{ source, rows, reasons }` for one source. `reasons` holds `{ field, role, reason }` entries.
- **Sample**: the first 100 plain-object rows of a source preview. `sampleOf` removes non-object rows first and then takes 100, so a non-object row does not use up a place.
- **Profiled field**: a field `profileFields` returns for the Sample. A field whose name is longer than 120 characters is not profiled.
- **Role**: one of `time`, `number`, `category`, `label`, `text`, `empty`.
- **Rate**: a number field whose name ends in `pct`, `percent`, `%` or `%)` (the `IS_RATE` test). `Amount (%)` is a Rate.
- **Level**: a number field whose name contains `balance`, `worth`, `price`, `uptime`, `inventory`, `stock` or `temp` (the `IS_STOCK` test), and is not a Rate.
- **Flow**: a number field that is neither a Rate nor a Level.
- **Identifier**: a field named `id`, ending in `_id`, or ending in a lowercase letter then `Id`. Its Role is `text`.
- **Coded category**: a category field whose name matches the `CODE_HINT` test (status, code, level, type, kind, state).
- **Measure**: a number field chosen for KPIs and charts. Measures are ranked by `rankNumbers`. The Generator builds a KPI for each of the first 3 Measures and uses the first 3 as line chart series.
- **Ordered axis**: true when the source has a time field, or an ordered label field (months or clock times).
- **Power bundle**: `power-hibeam/server.mjs`, built from `mcp/hibeam-server.mjs` with `npm run build:power`.

## Requirements

### Requirement 1: Tool arguments and failure

**User Story:** As an agent, I want clear arguments and clear errors, so that I can call the tool without guessing.

#### Acceptance Criteria

1.1 THE Tool SHALL accept `source_ids` as 1 to 10 strings, `name` as a string of 1 to 120 characters, `columns` as one of 24, 48, 72 or 96, and `create` as a boolean.
1.2 WHERE `columns` is omitted, THE Tool SHALL build the Draft with a 48 column grid and `showGrid` true.
1.3 WHERE `create` is omitted, THE Tool SHALL treat it as false.
1.4 WHEN the Tool runs, THE Tool SHALL read the owner's source list from `GET /api/sources` first.
1.5 IF any id in `source_ids` is not in the source list, THEN THE Tool SHALL return an error that reads `Unknown source id(s): ` followed by every missing id, and SHALL NOT request any source preview.
1.6 THE Tool SHALL request `GET /api/sources/:id/preview` once per id, in the order of `source_ids`.
1.7 IF a preview result is not an array, THEN THE Tool SHALL treat that source as having no rows.
1.8 IF the Generator returns an error, THEN THE Tool SHALL return an error that reads `Generator refused: ` followed by that error code, and SHALL NOT save a board. No test covers this error path, because ten sources cannot reach the generator's limits.
1.9 THE Tool SHALL build the Draft with the Generator in `replace` mode, starting from `newDashboard()` with the given `name` and grid.

### Requirement 2: Preview and create

**User Story:** As an agent, I want to preview a draft without side effects and then save it, so that I can check the choices before anything is written.

#### Acceptance Criteria

2.1 WHERE `create` is false, THE Tool SHALL return the JSON `{ definition, reasons }` and SHALL NOT send any `POST` request.
2.2 WHERE `create` is true, THE Tool SHALL send exactly one `POST /api/dashboards` with the Draft as the body.
2.3 WHERE `create` is true and the save succeeds, THE Tool SHALL return text with the saved board summary followed by the Reasons as JSON.
2.4 IF the save fails, THEN THE Tool SHALL return an error result.
2.5 WHEN the same sources and rows are used for a preview and a later create, THE saved definition SHALL equal the previewed definition except for widget ids.
2.6 THE previewed `definition` SHALL be a Draft that the dashboard validators accept, so a later `create_dashboard` or `update_dashboard` call can use it.

### Requirement 3: One explanation per field

**User Story:** As an agent, I want a reason for every field the generator looked at, so that I can see why the draft looks the way it does.

#### Acceptance Criteria

3.1 THE Reasons SHALL hold one Section explanation per entry of `source_ids`, in the same order.
3.2 THE `source` value of a Section explanation SHALL be the source name cut to 80 characters, or `Source` when the name is empty.
3.3 THE `rows` value of a Section explanation SHALL equal the number of rows in the Sample, which is the first 100 plain-object rows.
3.4 THE `reasons` list of a Section explanation SHALL hold one entry for each Profiled field and no other entry, in first-seen order.
3.5 THE `field` values within one Section explanation SHALL be unique.
3.6 WHEN the Sample is empty, THE Explainer SHALL return `rows` 0 and an empty `reasons` list.
3.7 THE `role` of each entry SHALL equal the Role `profileFields` gives that field.
3.8 THE `reason` of each entry SHALL be a non-empty string that contains the field name in double quotes.
3.9 WHEN a field has the Role `empty`, THE Explainer SHALL say the field has no values in the sample and is left out.

### Requirement 4: The explained aggregation matches the widgets

**User Story:** As an agent, I want the reason to name the aggregation the widgets really use, so that I can trust the numbers on the board.

#### Acceptance Criteria

4.1 WHEN a Rate field is explained, THE Explainer SHALL say charts average it and SHALL NOT say it is summed.
4.2 WHEN a Rate field has a KPI, THE Explainer SHALL say the KPI shows the latest value on an Ordered axis and the average otherwise.
4.3 WHEN a Level field is explained, THE Explainer SHALL say charts take the latest value per point.
4.4 WHEN a Level field has a KPI, THE Explainer SHALL say the KPI shows the latest value on an Ordered axis and the sum otherwise.
4.5 WHEN a Flow field is explained, THE Explainer SHALL say the KPI and charts sum it.
4.6 WHEN an Identifier is explained, THE Explainer SHALL say it is shown only in the table and is never charted or summed.
4.7 WHEN a Coded category is explained, THE Explainer SHALL say it is never added up.
4.8 FOR ALL number fields in a Section explanation, THE aggregation named in the reason SHALL equal the `agg` the Generator puts on the bindings that use that field.

### Requirement 5: Explanations describe only widgets that exist

**User Story:** As an agent, I want the reasons to describe real widgets, so that I do not look for a chart that was not built.

#### Acceptance Criteria

5.1 WHEN no KPI and no chart uses a number field, THE Explainer SHALL say it is shown only in the table.
5.2 WHEN a number field has a KPI, THE Explainer SHALL mention its KPI.
5.3 WHEN a number field is explained as charted, THE Generator SHALL have built a chart whose binding uses that field.
5.4 WHEN no chart uses a number field, THE Explainer SHALL NOT mention a chart for that field.
5.5 WHEN a time field is explained as the x axis of a line chart, THE Generator SHALL have built a line chart with that field as `xField`.
5.6 IF the Sample has fewer than 2 rows, or has no Measure, or the time field is not the first time field, THEN THE Explainer SHALL NOT say the time field is the x axis of a line chart.
5.7 WHEN a category field is explained as getting a bar chart, THE Generator SHALL have built a bar chart that groups by that field.
5.8 WHEN a category field is explained as getting a pie, THE Generator SHALL have built a pie that groups by that field.
5.9 IF the category field is not the first category field, or the Sample has fewer than 2 rows, THEN THE Explainer SHALL say it is shown only in the table.
5.10 IF the category field has more than 6 distinct values, or the chosen Measure does not sum, THEN THE Explainer SHALL say no pie is built for it.
5.11 WHEN a label field is explained as an axis, THE Generator SHALL have built a chart that uses that field as `xField`.

### Requirement 6: Deterministic and read-only

**User Story:** As an agent, I want the same rows to give the same explanation, so that a re-run does not change the story.

#### Acceptance Criteria

6.1 WHEN the Explainer is called twice with the same source and the same rows, THE two results SHALL be deeply equal.
6.2 THE Explainer SHALL NOT change the `source` or `rows` it is given.
6.3 THE Generator SHALL NOT change the sources, rows or base dashboard the Tool gives it.
6.4 THE order of the rows beyond the first 100 SHALL NOT change any explanation.

### Requirement 7: Explanations hold no row values

**User Story:** As an owner, I want the explanation to stay free of my data, so that the reasons are safe to paste into a chat or a log.

#### Acceptance Criteria

7.1 THE Explainer SHALL build each `reason` only from the field name, the source name, the distinct value count, the 6 slice limit and fixed text.
7.2 FOR ALL Samples, THE JSON of a Section explanation SHALL NOT contain any cell value of the Sample, other than text that is also a field name or the source name.
7.3 THE Explainer SHALL NOT include row values from plain-object rows beyond the first 100 plain-object rows.

### Requirement 8: The power bundle stays current

**User Story:** As a user of the Kiro power, I want the packaged server to match the source, so that the power behaves like the repo.

#### Acceptance Criteria

8.1 WHEN `mcp/hibeam-server.mjs` or a module it imports changes, THE Power bundle SHALL be rebuilt with `npm run build:power`.
8.2 THE Power bundle SHALL equal a fresh build, as checked by `tests/power-bundle.test.mjs`.
