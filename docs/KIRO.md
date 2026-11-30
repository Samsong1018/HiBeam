# How we used Kiro

Most of what's in `.kiro/` is there because something broke first. This page lists each incident, the commit where it happened or was fixed, and the Kiro guardrail it led to.

## Bug → guardrail ledger

| # | What broke | Evidence | Guardrail it became |
|---|---|---|---|
| 1 | A stray quote in one script stopped the whole home page from running, and no test loaded that file. | Hook and checker added in `48dd28c`. The story is in the header of `tools/check-syntax.mjs`. | **Hook** `syntax-check-on-save` runs `npm run check` (`node --check` on every tracked file) whenever a `.js`/`.mjs` file is saved. |
| 2 | The editor read `GET /api/dashboards/:id` without unwrapping `definition`. Every saved board opened empty, and the next autosave overwrote the real one. | The fix and its comment are in `Web/frontend/scripts/editor/main.js` `loadDashboard` (`3cd34ec`). An earlier payload mismatch was fixed in `50c7258`. | **Hook** `api-contract-sync`: when a route file is saved, an agent checks every caller in `api.js` and `scripts/` against the route's request and response shapes. **Steering** `backend.md` documents the envelope. |
| 3 | An unexpected error could crash the error handler instead of returning a generic 500. | Auth spec Property 15, `tests/auth-p15-generic-errors.test.mjs`. PBT results are in `.kiro/specs/auth-account-endpoints/tasks.meta.json`. | **Spec + property tests.** Each correctness property in `design.md` maps to one `fast-check` file, and the **`pbt-writer` agent** writes new ones in the same style. The property test found the crashing input; the hand-written unit tests had missed it. |
| 4 | The secret-scan workflow had bad indentation, so GitHub couldn't parse it and nothing was being scanned. | `baa1a56` added it, `9e50449` fixed it. | CI `secret-scan.yml`. The **`guard-tool-use` hook** also blocks any agent read or write of `.env`. |
| 5 | Agents working against a shared MySQL database and a shared `main` branch can do real damage: `DROP`, a `DELETE` with no `WHERE`, a force-push. | Rules in `.kiro/hooks/scripts/guard-tool-use.mjs` (`48dd28c`). | **Hook** `guard-tool-use` (PreToolUse) blocks force-pushes or hard resets of `main`, broad `rm -rf`, destructive SQL, and `.env` access. |
| 6 | Requirements changed while design and tasks didn't, and the spec drifted. | `spec-consistency.json` (`48dd28c`). | **Hook** `spec-consistency`: saving a `requirements.md` checks that `design.md` and `tasks.md` still cover every acceptance criterion. |
| 7 | Spec tasks were marked done while the suite was red. | `verify-after-task.json` (`48dd28c`). | **Hook** `verify-after-task` runs the syntax check and the full suite after each spec task. |
| 8 | Agent sessions started from stale assumptions about the branch and uncommitted work. | `session-context.json` (`48dd28c`). | **Hook** `session-context` gives every new session the branch, the last 5 commits and `git status`. |
| 9 | Security rules (owner scoping, SSRF pinning, read-only SQL) were spread across files, and reviews kept missing them. | SSRF pinning landed in `b29dda6`. 404-not-403 scoping in `622de73`. | **Skill** `security-review` (loaded automatically for routes, connectors and auth). **Agent** `security-reviewer`. **Steering** `security.md` (manual, `#security`). |
| 10 | Steering was 4 short docs, and `structure.md` pointed at paths that don't exist (`../../../Web/`). Every doc loaded on every request, including backend naming rules that the frontend doesn't follow. | The old docs are in git history before this change. | **Steering rebuilt with inclusion modes:** `always` for product, tech and structure; `fileMatch` for backend, frontend and tests; `manual` for `#security` and `#mcp`; `#[[file:…]]` references to the schema, the widget registry and the app templates. |
| 11 | APP2's monthly update was manual and error-prone: re-upload to 5 sources, rewrite the title, the donut title and the "This month" text by hand. | `.kiro/specs/app2-monthly-import/` | **Third spec**, with 5 correctness properties, each a `fast-check` test (`tests/app2-import-p*.test.mjs`). |

## Specs

| Spec | How it was made | Properties |
|---|---|---|
| `auth-account-endpoints` | Kiro's requirements-first spec workflow (`.config.kiro`), Nov 14 (`4ed7791`, "first run with kiro AI added backend auth"). Kiro ran each property test as part of its task and recorded the result in `tasks.meta.json`. | 22, of which 13 have their own test file |
| `dashboard-generator` | Kiro's requirements-first spec workflow (`.config.kiro`), Nov 23 (`31d31a6`). | 11 |
| `push-source` | Kiro's spec workflow. Kiro built the whole feature from it. It's live on hibeam.somab.dev. | 4 |
| `app2-monthly-import` | Written after our Kiro credits ran low, in the same requirements → design → tasks format (see below). | 5 |

## Kiro CLI and IDE

What the repo shows:
- **CLI briefly.** `c087ea0` (Nov 13) added `.kiro/steering` "for kiro-cli", before any backend code existed. We couldn't get the CLI working, so everything after that was done in the IDE.
- **Spec workflow.** `4ed7791` (Nov 14) brought in the auth spec, and Kiro built the auth backend task by task from it. `tasks.meta.json` holds its PBT run results for each task.
- **Hooks, agents and the skill** landed together in `48dd28c` (Nov 23), each one tied to an incident in the ledger above.
- **MCP.** `6fc762c` (Nov 23) registered `mcp/hibeam-server.mjs` in `.kiro/settings/mcp.json`. Both app boards were built through it: one prompt to build each, then one round of fixes. Kiro couldn't see the rendered board then, so the last step of each build was us handing it a screenshot to fix from. `screenshot_dashboard` (Nov 25) closes that loop: headless Chromium renders `/view/<id>` with the real client code and returns the PNG.

## Powers

- **Built:** [`power-hibeam/`](../power-hibeam/) packages `mcp/hibeam-server.mjs` as a Kiro power in the Agent Plugins layout. It has a `plugin.json` with activation keywords, an `mcp.json` for the stdio server, and a `hibeam-boards` skill made from the `#mcp` steering doc. Inside the repo, `.kiro/settings/mcp.json` and `#mcp` already do this job. The power is how the same tools reach a workspace that isn't this repo, and it loads only when a board is asked for.
- **Checked:** `power-hibeam/server.mjs` is a self-contained esbuild bundle (`npm run build:power`). Copied alone into an empty folder, with no `node_modules`, it answers the MCP handshake and lists all 18 tools. `tests/power-bundle.test.mjs` checks this. Run against hibeam.somab.dev with no account set, it started a demo account, listed the boards and sources, and generated a draft.

## Other AI tools we used

Alongside Kiro we also used Claude Code (Anthropic's coding agent), run inside the Kiro IDE. When our Kiro credits ran low near the end, Claude Code did the remaining work. It isn't Kiro's agent, but because it was editing files inside the Kiro IDE, Kiro's file-save hooks still ran on its work: `syntax-check-on-save` checked every script it touched, and `api-contract-sync` and `spec-consistency` fired when it changed a route or a spec. So the guardrails we built for Kiro ended up keeping a second agent in line too. Every change also goes through the same `npm test` suite (468 tests) as the rest of the code. These were built that way:
- The steering rebuild (#10) and the `app2-monthly-import` spec and code (#11)
- KPI thresholds and change since the previous row, semantic status colours, tables that show only whole rows, and the Kiroween theme
- The `generate_dashboard` MCP tool, which explains each widget the generator chose
- "Gone quiet" ghost widgets, the per-widget error, empty and missing-column states, layout import/export as `.template.json`, and the `power-hibeam/` packaging
- The chart options round: axis units and start-at-zero, bar sort and top N, pie "Other", time grouping with gaps, KPI sparklines, reference lines, combo bar + line, and the gauge and uptime strip widgets. Each one came with its own tests (`tests/chart-options`, `time-bucket`, `sparkline-thresholds`, `gauge-status`, `combo-chart`)
