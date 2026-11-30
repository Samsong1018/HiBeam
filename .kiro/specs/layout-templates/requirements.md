# Requirements Document

## Introduction

**Retroactive spec.** This feature was first built with Claude Code before this spec existed (see `docs/KIRO.md`). This spec states the intended behaviour. The tasks are the Kiro work done against it: tests, fixes where the code fell short, and review.

A board owner can export a board as a layout file (`<name>.template.json`) and import it again, on the same account or another one. The file holds the widgets, positions, sizes and settings. It holds no source ids, rows or credentials. Each bound source becomes a placeholder such as `{{metrics}}`. On import, the owner maps each placeholder to one of their own sources, or leaves it empty and binds it later in the editor.

It is a general skeleton feature in `Web/`. `APP1/dashboard.template.json` and `APP2/dashboard.template.json` are ordinary templates that use it.

The feature is pure logic in `Web/frontend/scripts/editor/template.js`, plus two thin DOM files: `scripts/home/import.js` (the import dialog) and `scripts/view/export.js` with `scripts/view/main.js` (the export button).

Out of scope: changing the file format, server-side import or export, and re-import of a second source with the same name (see Assumptions).

## Glossary

- **Template**: a board definition (`{ name, widgets, ... }`) whose binding `sourceId` values are placeholders.
- **Placeholder**: the string `{{name}}`, where `name` is 1 to 40 characters from `A-Za-z0-9_.-`. Spaces just inside the braces are allowed on import.
- **Slug**: a name reduced to lowercase letters and digits joined by single `-`, at most 40 characters, or `source` if nothing is left.
- **Slot**: one distinct source id in a template that the account does not already have. Each slot needs a mapping.
- **Known ids**: the source ids of the importing account.
- **Mapping**: an object from slot key to a source id. A missing key or `''` means "leave empty".
- **Unbound binding**: a binding whose `sourceId` is `''`.
- **Template_Module**: `Web/frontend/scripts/editor/template.js`.
- **Import_Dialog**: `Web/frontend/scripts/home/import.js`.
- **Export_Button**: `Web/frontend/scripts/view/export.js` with the call in `view/main.js`.
- **Normalizer**: `normalizeDashboard` in `model.js`. It caps `sourceId` at 64 characters.
- **TemplateError**: the error class `parseTemplate` throws for a bad file. Its message is written for the page.
- **MAX_TEMPLATE_BYTES**: 1 MiB (1048576).

## Requirements

### Requirement 1: Export removes everything account-specific

**User Story:** As a board owner, I want to share a layout file, so that nobody gets my source ids, data or credentials.

#### Acceptance Criteria
1.1 WHEN a board is exported, THE Template_Module SHALL replace every non-empty binding `sourceId` with a placeholder `{{slug}}`.
1.2 THE exported definition SHALL contain none of the original source ids, as a value or as a substring of any string in the definition, except where the source id is itself a placeholder already.
1.3 THE exported definition SHALL contain no data rows and no credentials. The Template_Module SHALL add no keys that are not in the input.
1.4 THE exported definition SHALL keep every widget, its `id`, `type`, position, size and every config key other than `sourceId`, equal to the input.
1.5 WHEN a binding has an empty `sourceId`, THE Template_Module SHALL leave it empty and SHALL NOT create a placeholder for it.
1.6 THE Template_Module SHALL NOT mutate the board passed in.
1.7 WHEN a binding already holds a placeholder, THE Template_Module SHALL keep that placeholder name.

### Requirement 2: Placeholder names are unique and valid

**User Story:** As a board owner, I want each source to get its own readable placeholder, so that I can tell the slots apart on import.

#### Acceptance Criteria
2.1 THE Template_Module SHALL derive a slug from a source name by lowercasing, replacing each run of characters outside `a-z0-9` with one `-`, trimming `-` from both ends, and cutting to 40 characters.
2.2 IF the slug is empty, THEN THE Template_Module SHALL use `source`.
2.3 WHEN a source has no name, THE Template_Module SHALL use `source-N`, where N is its 1-based position among the distinct sources exported so far, and SHALL make it unique under 2.4.
2.4 THE Template_Module SHALL give each distinct source id a different placeholder name. WHEN two or more sources share a slug, THE first SHALL keep the slug and the others SHALL get `-2`, `-3` and so on.
2.5 A suffix SHALL NOT produce a name equal to another source's own slug or another source's suffixed name. For the sources named `Metrics`, `Metrics` and `Metrics 2` the three names SHALL all differ.
2.6 EVERY exported placeholder name SHALL be 1 to 40 characters from `A-Za-z0-9_.-`, so `placeholderName` recognises it. WHEN a 40-character slug needs a suffix, THE Template_Module SHALL shorten the slug so that slug plus suffix is at most 40 characters.
2.7 THE same board and the same names SHALL always produce the same placeholders.

### Requirement 3: Export then import gives the board back

**User Story:** As a board owner, I want to import my own export and get the same board, so that I can trust the file.

#### Acceptance Criteria
3.1 FOR ALL boards, WHEN the board is exported and every placeholder is mapped back to the source id it came from, THE result of `fillTemplate` SHALL deep-equal the original definition (round-trip property).
3.2 WHEN the importing account's own ids are passed as known ids, THE slots of an unchanged board SHALL be empty and `fillTemplate` SHALL return the same bindings.
3.3 THE round trip SHALL hold for boards with zero widgets, widgets with no bindings, and widgets with several bindings to the same source.

### Requirement 4: Slots

**User Story:** As a board owner importing a file, I want one row per source the file needs, so that I map each source once.

#### Acceptance Criteria
4.1 THE `templateSlots` function SHALL return one slot per distinct unmapped `sourceId`, in the order of first use.
4.2 EACH slot SHALL report `key`, `label` (the placeholder name, or the raw id if it is not a placeholder), `placeholder` (true or false), the number of distinct widgets using it, and the fields those widgets read through that source.
4.3 WHEN a `sourceId` is in the known ids, THE function SHALL NOT list it.
4.4 THE function SHALL skip empty and non-string `sourceId` values.
4.5 IF the definition, a widget, a config or a binding is missing, `null` or the wrong type, THEN THE function SHALL return a list without throwing.
4.6 THE fields of a slot SHALL include the table columns, the `timeField` of a status widget, and the `quietField` when `quietAfter` is above 0, as well as the binding's own fields. THE `yField` SHALL be left out when `agg` is `count`.

### Requirement 5: Filling a template

**User Story:** As a board owner, I want to leave a source empty and still import, so that I can bind it in the editor later.

#### Acceptance Criteria
5.1 WHEN a slot key has a string in the mapping, THE `fillTemplate` function SHALL set that string as the binding's `sourceId`.
5.2 WHEN a slot key has no mapping, THE function SHALL set `sourceId` to `''`, and the import SHALL still succeed.
5.3 WHEN a `sourceId` is in the known ids, THE function SHALL keep it.
5.4 WHEN a mapping value is not a string, THE function SHALL treat the slot as unmapped.
5.5 THE function SHALL read only the mapping's own keys. Inherited keys such as `__proto__`, `constructor` and `toString` SHALL NOT count as mappings.
5.6 THE function SHALL NOT mutate its input.
5.7 IF a widget, a config, `bindings` or a binding is `null`, a string, a number or missing, THEN THE function SHALL return without throwing and SHALL leave that part as it was.
5.8 THE function SHALL change nothing except `sourceId` values.

### Requirement 6: Name matching

**User Story:** As a board owner, I want slots filled in when my source names match, so that most imports need no clicks.

#### Acceptance Criteria
6.1 WHEN a source name has the same slug as the slot's label, THE `suggestMapping` function SHALL map the slot to that source.
6.2 THE function SHALL NOT map two slots to one source.
6.3 WHEN no source matches a slot, THE function SHALL leave that slot out of the mapping.
6.4 WHEN several sources match one slot, THE first listed source that is not already used SHALL win.
6.5 THE function SHALL return only own keys that are slot keys, with string source ids as values.
6.6 THE function SHALL return `{}` for empty slots or empty sources, and SHALL NOT throw on missing or malformed entries.

### Requirement 7: Hostile and broken files

**User Story:** As an operator, I want a bad layout file to give a clear message and do no harm.

#### Acceptance Criteria
7.1 IF the text is not a string, is empty, or is only whitespace, THEN THE `parseTemplate` function SHALL throw a TemplateError.
7.2 IF the text is longer than MAX_TEMPLATE_BYTES, THEN THE function SHALL throw a TemplateError.
7.3 IF the text is not valid JSON, THEN THE function SHALL throw a TemplateError.
7.4 IF the JSON is not an object, is an array, or has no `widgets` list, THEN THE function SHALL throw a TemplateError.
7.5 THE function SHALL accept a bare definition and a `{ definition }` wrapper, and SHALL return the definition.
7.6 FOR ANY input text, THE function SHALL either return a definition or throw a TemplateError. Any other thrown error is a defect.
7.7 THE message of every TemplateError SHALL be a sentence a board owner can read, with no stack text or parser internals.
7.8 FOR ANY parsed JSON accepted by `parseTemplate`, THE Normalizer SHALL return a board without throwing, SHALL drop widgets of unknown type, SHALL cap strings and `sourceId` at their limits, and SHALL cap the number of widgets.
7.9 THE import path (`parseTemplate`, `normalizeDashboard`, `templateSlots`, `fillTemplate`) SHALL drop `__proto__`, `constructor`, `toString` and `valueOf` keys from the file at any depth, SHALL set a widget `type` that names an inherited property (such as `constructor`) to empty so that it is dropped as an unknown type, SHALL NOT change `Object.prototype`, and SHALL NOT copy those keys into a widget.

### Requirement 8: The example apps keep importing

**User Story:** As the team, we want the two showcase templates to stay valid, so that a rule change that breaks them fails a test.

#### Acceptance Criteria
8.1 THE real files `APP1/dashboard.template.json` and `APP2/dashboard.template.json` SHALL each pass `parseTemplate`.
8.2 WHEN each is passed through the Normalizer, THE result SHALL have as many widgets as the file.
8.3 EACH template's `templateSlots` SHALL list its placeholders, and every slot SHALL be a placeholder.
8.4 WHEN each normalized template is exported again with `toTemplate`, THE exported slots SHALL equal the original slots.
8.5 No script under `Web/` SHALL mention APP1, APP2, Homelab Ops or Monthly Money Report. Two HTML pages mention them in help text, which is kept. THE apps SHALL NOT change `Web/`.

### Requirement 9: The import and export pages

**User Story:** As a board owner, I want clear steps and safe handling when I import or export, so that a wrong file never breaks my account.

These criteria are checked by reading `import.js`, `export.js` and `main.js`. There are no DOM tests for them.

#### Acceptance Criteria
9.1 WHEN a chosen file is larger than MAX_TEMPLATE_BYTES, THE Import_Dialog SHALL check `file.size` before reading the file, show the "over 1 MB" message, and read nothing.
9.2 WHEN the file holds items that are not known widget types, THE Import_Dialog SHALL show how many will be left out and list the known types.
9.3 WHEN a source list or the create call returns status 401, THE Import_Dialog SHALL redirect to `/login`.
9.4 WHEN the owner leaves a slot at "Leave empty for now", THE Import_Dialog SHALL import the board with those widgets unbound.
9.5 THE Import_Dialog SHALL cap the board name at 80 characters, fall back to the file's name when the field is empty, and run the final definition through the Normalizer before the POST.
9.6 THE Import_Dialog SHALL write file data to the page only through `h()` or `textContent`, never `innerHTML`.
9.7 WHEN the owner chooses "export layout", THE Export_Button SHALL download `toTemplate(dash, nameOf).definition` as `<name>.template.json`, where the name is made safe for a file name.
9.8 THE Export_Button SHALL use source names from the viewer's registry and SHALL send no network request.

## Assumptions

- A real source id never has the form `{{x}}`, because the server generates ids. A source id that does look like a placeholder is out of scope.
- Two spellings of one name, `{{ m }}` and `{{m}}`, are two different slot keys, because slots are keyed by the raw string. This is the current behaviour and is kept. Export writes each placeholder in the canonical `{{name}}` form.
- Requirement 5.7 means a part that is not the expected type is left as it was, not rebuilt.
- Re-import of a template with `metrics` and `metrics-2` does not auto-match the second slot to a second source named `Metrics`. The owner picks it by hand. This is a stated limit, not a defect.
- The 1 MiB limit counts bytes on the file (`file.size`) in the dialog and string length in `parseTemplate`. The two can differ for non-ASCII text. The dialog check is the user-facing one.
- The Normalizer caps `sourceId` at 64 characters. A placeholder is at most 44 characters (`{{` plus 40 plus `}}` plus spaces excluded), so a placeholder is never cut.
- Tests cover Requirements 1 to 8 in `tests/template.test.mjs` and `tests/layout-templates-p<N>-<topic>.test.mjs`, which the `pbt-writer` agent writes. They need no database and no network.
