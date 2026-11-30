# Implementation Plan: APP2 Report Command

## Code style note
Backend style: `tmp`/`p` prefixes, PascalCase functions, Allman braces.

## Tasks

- [x] 1. Make the Chromium code shareable
  - [x] 1.1 `mcp/screenshot.mjs`: extract `WithBoardPage`; keep `ScreenshotBoard` behaviour; add `ExportBoardPdf` and `CheckBrowser`; "Chromium isn't installed" message with the install command
    - _Requirements: 4.2, 4.3, 5.1, 5.2_

- [x] 2. Make the import callable
  - [x] 2.1 `monthly-import.mjs`: export `RunImport(argv, deps)`; run the CLI only as the entry point
    - _Requirements: 1.1, 3.1, 3.2, 6.1_
  - [x] 2.2 `hibeam-client.mjs`: `session()`
    - _Requirements: 1.1_
  - [x] 2.3 `report.mjs`: `PdfFileName(report)`
    - _Requirements: 2.1–2.4_

- [x] 3. The command
  - [x] 3.1 `report-command.mjs`: `RunReport`, CLI, atomic write; `app2:report` script
    - _Requirements: 1.1–1.4, 3.3, 4.1, 5.3_

- [x] 4. Tests
  - [x] 4.1 Integration test on `APP2/John_Doe_finance.xlsx` with a fake client and renderer
    - _Requirements: 1.1, 2.1, 3.1–3.3, 4.2, 6.1_
  - [x]* 4.2 Property test: month from the workbook, safe name
    - **Property 1, 2** · **Validates: Requirements 2.1, 2.2, 2.4** · `tests/app2-report-p1-pdf-month.test.mjs`

- [x] 5. Docs
  - [x] 5.1 APP2 README: the report command

- [ ] 6. Checkpoint: `npm run check && npm test`; one real run against a live HiBeam
