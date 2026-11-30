# Design Document: APP2 Report Command

## Overview

```
app2:report -- book.xlsx
   │
   ▼  RunReport (APP2/import/report-command.mjs)
   RunImport ── ReadWorkbook ─ CheckSheets ─ BuildReport ──┐   (pure checks, no network)
        │                                                   ▼
        │                              beforeNetwork(report): PdfName check, CheckBrowser()
        ▼
   upload × 5 → test × 5 → PATCH board      (existing import)
        ▼
   client.session() → { baseUrl, cookie }
        ▼
   ExportBoardPdf (mcp/screenshot.mjs) → PDF bytes
        ▼
   write <Month>-<Year>.pdf.tmp → rename
```

| File | Change |
|---|---|
| `APP2/import/report-command.mjs` | New. `RunReport(argv, deps)` and the CLI entry. |
| `APP2/import/monthly-import.mjs` | `Main` body becomes an exported `RunImport(argv, deps)` with an injectable client, a logger and a `beforeNetwork(report)` hook. The CLI behaves as before and only runs when the file is the entry point. |
| `APP2/import/report.mjs` | New pure `PdfFileName(report)`. |
| `APP2/import/hibeam-client.mjs` | New `session()`: logs in if needed, returns `{ baseUrl, cookie }` for the browser. |
| `mcp/screenshot.mjs` | The page setup moves into an internal `WithBoardPage`. `ScreenshotBoard` is unchanged from the caller's side. New exports `ExportBoardPdf` and `CheckBrowser`. |
| `package.json` | `"app2:report"` script. |

## Decisions

| Decision | Why |
|---|---|
| Reuse `mcp/screenshot.mjs`, don't copy it | One place knows how to wait for the viewer, hide the sticky header and find broken widgets. `mcp/` is outside `Web/`, so the skeleton rule holds. |
| The PDF is the board's PNG placed on one page | It is what the viewer's Export produces (html2canvas into jsPDF), so the report looks like the one people already know. Printing the page would apply the viewer's print CSS, which nobody has designed for. |
| Check Chromium before the import touches the network | Otherwise a machine without a browser would update the board and then fail. |
| `RunImport` gets a `beforeNetwork` hook instead of the command reading the workbook twice | The sheet check and the report come from one read, and the sheet message is the Import's, word for word. |
| Month name comes from `MonthNumber`, written in full | The file name is built from a fixed list of names, so nothing from the workbook can reach the path. |
| Temp file then rename | A crash never leaves a half-written PDF that looks like a report. |
| Widget problems are warnings | They are also visible in the PDF. Blocking would make a flaky page error stop a good report. |

## Correctness properties

1. **Month from the workbook.** For any Month value in the last row of `Monthly Spending` and any clock, the PDF name's month is that row's month, and the year is `--year`. *Validates 2.1, 2.2*
2. **Safe name.** `PdfFileName` either throws or returns `<Month>-<Year>.pdf` with a full month name, for any input string. *Validates 2.4*
3. **No file from a bad workbook.** If the sheet check fails, the output folder is unchanged, the client is never created, and the error message equals the Import's. *Validates 3.1*
4. **No file from a failed run.** A failed source test, a missing browser or a failed render leaves the output folder unchanged. *Validates 3.2, 3.3, 4.2*
5. **Order.** The board PATCH happens before the render, and the render happens before the file is written. *Validates 1.1, 3.3*

## Error handling

- Messages are printed as `app2-report: <message>`, exit code 1.
- A missing browser prints the install command: `npx playwright install --only-shell chromium`.
- The client never prints the password (unchanged).
