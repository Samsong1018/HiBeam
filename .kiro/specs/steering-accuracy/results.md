# Results: Steering accuracy

Checked on 2026-11-30 against the working tree, with the spec in `requirements.md`.

## What was checked

- **190 claims** are extracted by `tests/steering-accuracy-claims.mjs` from the eight steering files and checked one test each: 77 paths, 13 file names in tree descriptions, 28 folder members, 5 npm scripts, 2 hooks, 1 agent, 32 MCP tool names or patterns, 1 read-only list with its count, 21 identifiers, 9 CSS tokens, 1 `#` reference.
- More statements about the code are checked by hand-written example tests: the hook matchers, `.env` blocking, the port, the Node version, the CDN `integrity` attributes, the 100-row SQL cap, the 30s refresh option, the pure modules having no DOM global and a test, the naming rules for the backend files not on the older list, and the header of every property test.
- The tests also include 20 fast-check properties over the extractors, the path matcher, the style checkers and the name parsers.
- Counts from the last run of the seven new files: 733 tests, 0 failing.

I also read every claim once by hand before writing the tests. The ones the tests cannot see are in "Could not check" and in the table of fixes below.

## Claims that were wrong or out of date

| # | File | Old text | New text | Found by |
|---|---|---|---|---|
| 1 | `backend.md` | "Globals `_name`, locals `tmpName`, parameters `pName`, required libraries `libName`" and "Allman braces ... for functions and blocks", with no scope. 19 files under `Web/backend/` use camelCase and K&R braces (`validators.js`, `envelope.js`, all of `repos/` but `demo.js`, and others). Route files import `express` and `crypto` by plain name, not `libName`. | Rules apply to new files and new code. `libName` is for `server.js`; route and connector files import npm and core modules by plain name. A new "Older files" section lists the 19 files that keep their style, and says `ok()` and `fail()` are not PascalCase for that reason. | Tests (22 failures) |
| 2 | `structure.md` | Routes: "auth, account, sources, dashboards, public-dashboards" | Adds `demo, ingest` (both exist in `Web/backend/lib/routes/`) | Test |
| 3 | `structure.md` | No row for `tools/` or `docs/`, no row for `.kiro/hooks/` or `.kiro/agents/` | Four rows added | Test (top-level folders) |
| 4 | `structure.md` | Connectors: "logs, scrape, spreadsheet, sql parsers" | "logs, scrape, spreadsheet, sql, prometheus, push parsers; type-<kind>.js wires each source type" (`prometheus.js`, `push.js` and eight `type-*.js` files exist) | Reading only |
| 5 | `structure.md` | `mcp/hibeam-server.mjs` row does not mention `mcp/screenshot.mjs` | "(screenshot.mjs takes the screenshots)" | Reading only |
| 6 | `structure.md` and `frontend.md` | Pure modules: `structure.md` listed `table-format` and `frontend.md` did not; neither listed `lint` | Both list `data, model, generator, kpi, semantic, quiet, template, table-format, lint`. `lint.js` has no DOM global and is imported by 3 tests | Test (the two lists differ); `lint` by reading |
| 7 | `product.md` | "Data is live (REST, logs) and refreshes every 30s." | "A widget can refresh as often as every 30s; the setting is per widget and is off until someone turns it on." `widget-types.js` has Off, 30s, 1 min, 5 min, 15 min, and `model.js` falls back to 0 | Test (added after reading) |
| 8 | `testing.md` | "Name the file `<spec>-p<N>-<topic>.test.mjs`" | `<spec>` is the spec folder name, and six older groups use a short prefix: `app2-import`, `app2-report`, `auth`, `generator`, `table-format`, `lint`. 55 of the 123 older property test files do not use a spec folder name | Tests (56 failures) |

Everything else was true: all 77 named paths, the five npm scripts, the two hooks and the agent, all 27 tool names, the list of 11 read-only tools (equal to `autoApprove`, and every one of the 19 registered tools is on exactly one side), the CSS tokens, the `#` references, the front matter patterns, the `h()`, `normalizeDashboard()`, `BuildDefinition` and `.strict()` claims, the SRI attributes, the 100-row SQL cap, Node 22 and port 8000.

## Test results

Run on a scratch copy with the original steering (from `HEAD`) and then on the repo with the fixed steering. The test files are the same in both runs.

| | Tests | Failing | Distinct drifted claims behind them |
|---|---|---|---|
| Before (original steering) | 667 | 82 | 6 |
| After (fixed steering) | 733 | 0 | 0 |

The 82 break down as: `backend.md` has no older-files list (1) plus 21 backend files that break the rules it states for all backend code (21); `testing.md` prefix claim (1) plus 55 test files (55); the pure-module lists differ (1); the 30s refresh (1); `structure.md` missing folders (1) and routes (1). The "after" run has 66 more tests than "before" because the fixed `structure.md` names more paths and members.

Full suite, after: `npm run check` printed `Syntax OK (281 files)`. `npm test` ran 1724 tests, 1724 passed, 0 failed. `npm run check` only covers tracked files, so I ran `node --check` on the new test files by hand; it passed.

## Mutation check

12 mutants in `tools/mutants/steering-accuracy.json`, each changing one claim in a scratch copy of the steering: a path, an npm script, two hooks, an agent, a tool name, a tool in the read-only list, the number word "Eleven", a CSS token, a name dropped from the older-files list, a page dropped from the pages row, a short test prefix dropped. Run with `node tools/mutation-experiment.mjs --root <scratch copy> --mutants tools/mutants/steering-accuracy.json`.

**12 of 12 killed**, all by the property suite (`steering-accuracy-p*.test.mjs`). The example suite column reads "no tests" because the tool counts only tests that name the mutated file, and all seven new test files are named `-p<N>-`.

I wrote 16 mutants first and cut four to stay within 8 to 12 (the `check` script rename, `BuildDefinition`, `quiet.js`, `#security`). I did not run those four.

## Code issues found (code not changed)

These break a rule the steering states on purpose. The steering stays as it is. Each is listed in `KNOWN_CODE_ISSUES` (p5) or `KNOWN_TEST_ISSUES` (p7).

| File | Rule broken | Git: first commit |
|---|---|---|
| `Web/backend/lib/page-meta.js` | K&R braces, camelCase functions, plain parameters and locals | 2026-11-24 |
| `Web/backend/lib/repos/demo.js` | The same. It matches the other `repos/` files, which are older files | 2026-11-25 |
| `Web/backend/lib/layout-preview.js` | `isNum` and `clamp` are camelCase arrow functions | 2026-11-28 |
| `Web/backend/lib/connectors/scrape.js` | Three functions take a parameter called `$` (the cheerio handle) instead of `pName` | 2026-11-22 |
| `tests/lint-p1-clean-boards.test.mjs` | Header says "Feature: board lint", which is not a spec folder, and it has no `Validates` line | not checked |

A fifth entry, `tests/app2-import-p5-debt-tie.test.mjs` (header said Property 7, file name said p5), was fixed after this report: the file is now `tests/app2-import-p7-debt-tie.test.mjs` and the exception was removed from `KNOWN_TEST_ISSUES`.

Also: 8 property tests write `// Validates: Requirements ...` without the bold markers `testing.md` shows (`auth-p1`, `auth-p12` and others). The test accepts both. The steering text is unchanged.

Rewriting those five files to the stated rules would fix them. I did not, because code files are outside the allowed list.

## Could not check

- "Approval is per tool, not per argument" (`mcp.md`). That is how Kiro treats `autoApprove`, not something in this repo.
- Whether the `screenshot_dashboard` argument `viewport: "mobile"` gives "the phone layout". The server accepts `mobile`; I did not run it.
- The security-review skill text and the claim "`source-connector.js` pins the resolved IP". I found `lookup` and "pinned transport" in the source and no second `fetch(` call in `Web/backend/` outside `api.js`, but I did not test the SSRF guard.
- "The CSP only allows the app origin and jsDelivr". `security.js` sets `scriptSrc` to `'self'` and `cdn.jsdelivr.net`, but `styleSrc` also allows `fonts.googleapis.com` and `'unsafe-inline'`. `tech.md` says "app origin and jsDelivr". I left it, because the sentence is about the libraries in the browser, and I did not check the font source.
- "Every repo query is scoped to the owner" and "a row that isn't yours is a 404". I saw `404` returns in `routes/sources.js` and did not check every repo query.
- `.kiro/skills/security-review/SKILL.md` content, and the agent profiles beyond their existence.
- `power-hibeam/`, `tools/build-power.mjs`, APP2 import and `kpi.js`, `data.js`, `charts.js` were being edited by other sessions. I checked only that the paths the steering names exist.
- The Node version rule: the tests run on Node 24.22; `tech.md` and the Dockerfile say 22.
- `npm run check` did not cover the new test files because they are untracked.

## Notes on the spec format

`design.md` and `tasks.md` follow `.kiro/specs/table-number-formats/`, as asked. `validate_spec_format` reports missing sections (Architecture, Components and Interfaces, Data Models, Task Dependency Graph) on both of those files and on the reference spec too, so I did not add them.
