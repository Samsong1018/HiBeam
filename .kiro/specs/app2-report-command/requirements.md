# Requirements Document

## Introduction

Extends [`app2-monthly-import`](../app2-monthly-import/requirements.md). Today the monthly run ends with "open the board, then Export → Export as PDF". The person APP2 is for has a budget spreadsheet and shouldn't have to open HiBeam at all. This feature adds one command, `npm run app2:report -- <workbook.xlsx>`. It runs the existing monthly import, renders the Monthly Money Report board in headless Chromium, and writes `<Month>-<Year>.pdf` to the current folder.

Everything lives in `APP2/`. `Web/` doesn't change (Skeleton Crew rule). The one change outside `APP2/` is to `mcp/screenshot.mjs`, where the headless Chromium code that `screenshot_dashboard` already uses is made shareable instead of copied.

Out of scope: first-time setup (still `npm run app2:setup`), choosing the output folder, selectable-text PDFs (the PDF is the board's picture, like the viewer's Export), and a clock-independent year (see Requirement 2.3).

## Glossary

- **Workbook**, **Report**, **Board**, **State file**: as in `app2-monthly-import`.
- **Import**: `RunImport` in `APP2/import/monthly-import.mjs`, the same code `npm run app2:import` runs.
- **PDF name**: `<Month>-<Year>.pdf`, for example `November-2026.pdf`.

## Requirements

### Requirement 1: One command

**User Story:** As someone with a budget spreadsheet, I want one command that turns my workbook into a PDF, so I never open HiBeam.

#### Acceptance Criteria
1.1 `npm run app2:report -- <workbook.xlsx> [--year YYYY] [--state FILE]` SHALL run the Import with the same arguments `app2:import` takes, then render the Board and write the PDF to the current folder.
1.2 THE command SHALL print the path of the PDF it wrote, and the Import's own progress lines.
1.3 IF the State file is missing, THEN THE command SHALL fail with the Import's message ("Run once with --setup") and write no PDF.
1.4 THE PDF SHALL be the Board as the viewer shows it (light theme, 1440 px wide, 2x scale), one page sized to the board.

### Requirement 2: The PDF name

**User Story:** As the reader, I want the file named for the month the numbers are about.

#### Acceptance Criteria
2.1 THE month in the PDF name SHALL be the Report month, which is the last `Month` in `Monthly Spending` (Requirement 2.1 of `app2-monthly-import`). It SHALL NOT come from the clock.
2.2 THE month SHALL be written as the full English month name, whatever form the workbook uses (`Nov` and `November` both give `November`).
2.3 THE year SHALL be `--year`, or the current year if `--year` isn't given, as in the Import. A workbook has no year, so the clock is the only fallback.
2.4 IF the workbook's month isn't a month name, THEN THE command SHALL stop before any network call, say why the PDF can't be named, and write no file. A file name SHALL NEVER contain anything from the workbook except the month's name.

### Requirement 3: Bad input never produces a file

**User Story:** As the board's owner, I want a failed run to leave nothing that looks like a report.

#### Acceptance Criteria
3.1 IF the Workbook fails the sheet check, THEN THE command SHALL exit non-zero with the same message the Import gives, make no network call, and write no PDF.
3.2 IF an upload or a source test fails, THEN THE command SHALL exit non-zero with the Import's message, leave the Board untouched, and write no PDF.
3.3 THE command SHALL write the PDF only after the Import and the render both succeed. It SHALL write to a temporary name and rename it, so a failed run never leaves a partial file, and it SHALL NOT touch an existing PDF of the same name when it fails.

### Requirement 4: Chromium

**User Story:** As a first-time user, I want to be told how to fix a missing browser, and I don't want the board changed by a run that can't finish.

#### Acceptance Criteria
4.1 THE command SHALL check that headless Chromium starts after the sheet check passes and before the first network call.
4.2 IF Chromium isn't installed, THEN THE command SHALL say so, print `npx playwright install --only-shell chromium`, exit non-zero, and write no PDF. The Board SHALL NOT have been updated.
4.3 IF Playwright itself isn't installed, THEN THE message SHALL say so and give the install command.

### Requirement 5: One Chromium path

**User Story:** As the maintainer, I want one copy of the headless rendering code.

#### Acceptance Criteria
5.1 THE command SHALL render through `mcp/screenshot.mjs`, the module `screenshot_dashboard` uses. THE PNG tool's behaviour SHALL NOT change.
5.2 THE render SHALL wait for the viewer's `data-board-rendered` flag, hide the sticky header, and report widgets showing an error, exactly as the screenshot does.
5.3 Widgets in an error or empty state SHALL be printed as warnings after the PDF is written.

### Requirement 6: Tested without a browser or a server

#### Acceptance Criteria
6.1 THE command's logic SHALL take the HiBeam client, the renderer, the output folder and the logger as arguments, so a test can run it against `APP2/John_Doe_finance.xlsx` with a fake client and a fake renderer.
