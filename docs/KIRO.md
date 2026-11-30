# How we used Kiro

Most of what's in `.kiro/` is there because something broke first. This page lists each incident, the commit where it happened or was fixed, and the Kiro guardrail it led to.

## Bug → guardrail ledger

| # | What broke | Evidence | Guardrail it became |
|---|---|---|---|
| 1 | A stray quote in one script stopped the whole home page from running, and no test loaded that file. | Hook and checker added in `48dd28c`. The story is in the header of `tools/check-syntax.mjs`. | **Hook** `syntax-check-on-save`: whenever a `.js`/`.mjs` file is saved, an agent runs `npm run check` (`node --check` on every tracked file) and fixes the cause if it fails. It was a command hook until row 16. |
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
| 12 | During a baseline check, an agent ran `git stash` and `git stash pop`. Everything came back, but for that run the whole team's uncommitted work was off the working tree. | `3b5a001`, `tests/guard-tool-use.test.mjs`. | **Hook** `guard-tool-use` now blocks every form of `git stash`, including `git -C <dir> stash`. The test runs the real hook script. |
| 13 | Branded public boards meant anyone could click **Open the demo**, get an anonymous account, and publish a page on our domain with another site's name and logo. We caught it in review before it shipped. | `e9f08b3`, `tests/demo-branding.test.mjs`. | **Server check:** a demo account can't turn branding on. The first version still let a demo copy of a branded showcase board change its title and logo, so the check now refuses any change to branding from a demo account. The editor also hides the branding section for demo users. |
| 14 | A shell allow rule can be bypassed with a redirect. kiro-cli matched the rule against the command with its redirect stripped, so `git log -1 > file` passed the `git log *` allow rule of a read-only agent and wrote a file. | Found while setting the permissions of the four custom agents, in headless runs against the agent profiles. `tests/kiro-review.test.mjs` runs the hook. | **Hook** `.kiro/agents/hooks/read-only-shell.mjs`, a PreToolUse hook on all four agents. It blocks `>`, `>>` and `--output`, and lets `=>`, `->` and `2>&1` through. In a headless run with the hook, the redirect commands were blocked and no file was created. |
| 15 | Two save hooks matched only paths that start with `Web/`, `APP1/` or `APP2/` (`^`-anchored), and the agent sometimes saves with an absolute path. In one headless run it used one, and `skeleton-boundary-on-save` stayed silent. | [`docs/evidence/hooks-cli.md`](evidence/hooks-cli.md), `hook-skeleton-boundary-on-save.txt`. | **Matchers** for `skeleton-boundary-on-save` and `property-test-nudge` now start with `(^|/)`. `tests/kiro-hooks.test.mjs` checks a relative and an absolute path for each. The change was not re-tested in a headless run. |
| 16 | In the headless CLI, a failing command hook's output never reached the agent, so `syntax-check-on-save` and `skeleton-boundary-on-save` caught nothing there. The planted syntax error and the boundary break both went unreported. | [`docs/evidence/hooks-cli.md`](evidence/hooks-cli.md), `hook-syntax-check-on-save.txt`, `hook-skeleton-boundary-on-save.txt`. | **Both are agent hooks now.** The prompt tells the agent to run the same command, fix the cause if it fails, and say so in one line. `tests/kiro-hooks.test.mjs` checks that both are agent hooks. The change was not re-tested in a headless run. |
| 17 | During the hook experiment, a `--mode spec` run changed the real repo. The agent ran in a scratch copy but passed the real repo's `tasks.md` path to the spec task tools, and they accepted it. A sub-agent rewrote `tests/table-format-p1-identity.test.mjs`, and the task tool created `.kiro/specs/table-number-formats/tasks.meta.json` and rewrote `tasks.md` with the same content. | Written up in [`docs/evidence/hooks-cli.md`](evidence/hooks-cli.md). The session noticed that neither file was in the uncommitted list it started with. The test file was restored from HEAD and `tasks.meta.json` was deleted, and `git status` shows neither as changed. | **Convention, no automatic guard:** experiments run in scratch copies. Nothing in the repo stops a spec task tool from writing outside the scratch copy, and we did not check whether `guard-tool-use` sees those tools. |

## Specs

| Spec | How it was made | Properties |
|---|---|---|
| `auth-account-endpoints` | Kiro's requirements-first spec workflow (`.config.kiro`), Nov 14 (`4ed7791`, "first run with kiro AI added backend auth"). Kiro ran each property test as part of its task and recorded the result in `tasks.meta.json`. | 22, of which 13 have their own test file |
| `dashboard-generator` | Kiro's requirements-first spec workflow (`.config.kiro`), Nov 23 (`31d31a6`). | 11 |
| `push-source` | Kiro's spec workflow. Kiro built the whole feature from it. It's live on hibeam.somab.dev. | 4 |
| `app2-monthly-import` | Written while our Kiro credits were low, in the same requirements → design → tasks format (see below). | 5 |
| `table-number-formats` | Kiro's spec workflow, Nov 29, after the hackathon credits arrived. Kiro wrote the design and tasks and built the feature. `pbt-writer` wrote the property tests, and `frontend-reviewer` and `security-reviewer` reviewed the diff. | 5 |
| `branded-public-view` | Kiro's spec workflow, Nov 29. The `spec-consistency` hook found a requirement no task covered, and a design change no requirement asked for. Kiro fixed both before building, and `security-reviewer` checked the result. | 3 |
| `app2-report-command` | Kiro's spec workflow, Nov 29, extending `app2-monthly-import`. A later change made the default year a sixth property-tested rule. | 5 |

## Kiro CLI and IDE

What the repo shows:
- **CLI, first try.** `c087ea0` (Nov 13) added `.kiro/steering` "for kiro-cli", before any backend code existed. We couldn't get the CLI working then, so the work after that was done in the IDE. The Nov 29 headless runs are in the next section.
- **Spec workflow.** `4ed7791` (Nov 14) brought in the auth spec, and Kiro built the auth backend task by task from it. `tasks.meta.json` holds its PBT run results for each task.
- **Hooks, agents and the skill** landed together in `48dd28c` (Nov 23), each one tied to an incident in the ledger above.
- **MCP.** `6fc762c` (Nov 23) registered `mcp/hibeam-server.mjs` in `.kiro/settings/mcp.json`. Both app boards were built through it: one prompt to build each, then one round of fixes. Kiro couldn't see the rendered board then, so the last step of each build was us handing it a screenshot to fix from. `screenshot_dashboard` (Nov 25) closes that loop: headless Chromium renders `/view/<id>` with the real client code and returns the PNG.

### Headless CLI, Nov 29

We installed kiro-cli 3.7.1 and ran it with `kiro-cli chat --no-interactive`. What differed from the IDE:

- **Hooks.** Headless runs default to the v2 engine, which ignores `.kiro/hooks`. A `git stash list` ran unguarded. With `--v3` the same hook files are used, and `guard-tool-use` blocked it ("Blocked by .kiro/hooks/guard-tool-use").
- **Steering.** The v3 CLI loaded the always-on steering (`product`, `structure`, `tech`) and left the `fileMatch` docs out until needed.
- **MCP.** It used the `hibeam` server from `.kiro/settings/mcp.json`. The 11 read-only tools are in `autoApprove` (ten when this section was written, before `lint_dashboard`) and run without a prompt. Anything that writes still needs explicit approval (`--trust-tools`), and so does `generate_dashboard`, because it saves a board when `create` is true.
- **What it did.** Kiro turned on branding for the live Homelab Ops board, found that `applyBranding()` was never called and fixed it (with `tests/branded-public-view-boot.test.mjs`), and ran four read-only review passes of the project.
- **Evidence.** The guard run is captured in [`docs/evidence/guard-hook-headless.txt`](evidence/guard-hook-headless.txt).
- **Review agents from the CLI.** `npm run review -- <security|frontend|submission> [git range]` (`tools/kiro-review.mjs`) runs one of the custom agents with `kiro-cli chat --v3 --no-interactive --agent <name>`. The agents are real kiro-cli profiles (see the third round below), so the profile's permissions decide what they may do, and the script passes no trust flags.

## After the hackathon credits arrived (Nov 29)

Our own Kiro credits ran low partway through, and we worked with Claude Code until the hackathon credits came through on Nov 29. From then on, the work went back to Kiro. We did a mock judging pass on the project and gave Kiro what it found as specs:

- **`table-number-formats`.** Tables can format any column as currency, percent, fixed decimals or a plain number. It's a general option in `Web/`, and APP2's template switches it on for its Accounts and Debts tables, so the skeleton rule held.
- **`branded-public-view`.** A public board can hide HiBeam's header, footer and buttons, and use its own title and logo. APP1 switches it on as "crypt-01 status", so Homelab Ops reads as a standalone status page rather than a HiBeam board.
- **`app2-report-command`.** `npm run app2:report -- <workbook.xlsx>` runs the monthly import, renders the board in headless Chromium and writes `<Month>-<Year>.pdf`. The person with the spreadsheet never has to open HiBeam. It reuses `mcp/screenshot.mjs`, the same renderer behind the `screenshot_dashboard` MCP tool.
- **Board fixes through MCP.** Kiro looked at both live boards with `screenshot_dashboard` and fixed what read badly: Budget drawn as a line over the Actual bars, a spend warning at the budget amount instead of under it, and status codes sorted by count. It checked each change with another screenshot, then copied every change into both templates.
- **Two new ledger rows (#12 and #13 above):** the `git stash` guard and the demo branding check.

Each spec went through the same hooks as the earlier ones: `spec-consistency` on the requirements, `verify-after-task` after every task, and `api-contract-sync` when a route changed. The suite went from 468 tests to 552 over these three specs, and to 617 after the second CLI round below.

### Second CLI round (Nov 29)

We ran five headless `kiro-cli --v3` sessions in parallel. Each was limited to its own file list. We then ran this final pass to make the checks green and bring the docs in line. What each session built:

- **Registry.** Backend source types are a registry in `Web/backend/lib/connectors/` (one `type-<name>.js` descriptor and one `Register` line per type). `tests/source-registry.test.mjs` checks the editor, generator and MCP lists against it.
- **Shared client and currency rule.** `sdk/hibeam-client.mjs` replaced the two copies in `APP1/setup` and `APP2/import`. The generator now treats `€ £ ¥ ₹` and the codes USD, EUR, GBP, JPY, INR, CAD and AUD as money, not just `$`.
- **Hooks, review and MCP approval.** Two new hooks (`skeleton-boundary-on-save`, `property-test-nudge`), `npm run review`, and `autoApprove` for the ten read-only MCP tools (11 since `lint_dashboard`).
- **Docker compose and seed.** `docker-compose.yml`, a `Dockerfile` and `tools/seed-local.mjs` to run HiBeam locally with the two app boards. We ran `sudo docker compose up --build` on Nov 29 on Ubuntu 24.04: the seed created both public boards and exited 0, every source returned rows, and both boards rendered in headless Chromium with no console errors.
- **First-look polish.** The login demo shows an "unavailable" message if `/api/demo` fails, the demo card comes first on narrow screens, and the board view wraps its buttons and no longer overflows sideways on phones.

The final pass fixed `tools/check-syntax.mjs` so it skips tracked files that were deleted on disk, added the `review` script, rebuilt the power bundle and updated these docs. `skeleton-boundary-on-save` came from a review finding that the skeleton rule was only steering text. We didn't add ledger rows, because none of the reports describes a concrete incident behind the new hooks.

## Third round: agent profiles, lint, evidence

Several more headless `kiro-cli --v3` sessions, each limited to its own file list, then a final pass that made the checks green and updated these docs.

- **Custom agents are real profiles.** Each of the four has a `.kiro/agents/<name>.md` (front matter and prompt) and a `.json` mirror, so `kiro-cli agent list` and `agent validate` see it. The profiles set the tools, the steering they load and the permissions: the reviewers read the workspace except `.env` files, run `git diff` and `git log`, and write nothing. `pbt-writer` also runs the tests and writes only under `tests/`. `tests/kiro-review.test.mjs` keeps the `.json` and `.md` in sync. The redirect bypass found here is ledger row 14. In a headless check, `pbt-writer` was blocked from running `npm test -- <args>` and from `cd <dir> && ...`. Its allow list now also has `npm test *`. The `cd` form stays blocked, since the agent already starts in the repo.
- **`lint_dashboard`.** A pure function (`Web/frontend/scripts/editor/lint.js`) checks a board against the correct-numbers rules, using the rows it shows. It is the 19th MCP tool, read-only and auto-approved, and the loop is now build, look, fix, lint. Both app templates lint clean against their sample rows (`tests/lint-templates.test.mjs`).
- **Skeleton features used by the apps.** A KPI `caption` option, which both templates switch on, so each KPI says what it measures. Both templates also turn the grid lines off.
- **Smaller product changes.** The login form is above the fold at 1440x900, unknown paths get a branded 404 page, and a public board no longer makes a failing owner request when signed out. The server marks each page with whether a session cookie is present, and the page uses that to pick the public route first. Pages are served with `Vary: Cookie` for that reason.
- **Hooks.** The `property-test-nudge` matcher now covers the 20 files that property tests import or read, not three. The two command save hooks became agent hooks, and two matchers accept absolute paths (ledger rows 15 and 16).
- **Experiments.** The mutation experiment, the steering ablation and the hook experiment are in the evidence list below. The `pbt-writer` agent, run through the CLI, wrote six tests for the gaps the first mutation round found.
- **Counts.** 892 tests. 249 `fc.assert` property checks in 106 of the 153 test files.

## Evidence

Everything in `docs/evidence/` comes from a run we did, and each file says how. Results as they came out, including the ones that show nothing:

- [`guard-hook-headless.txt`](evidence/guard-hook-headless.txt): a headless `--v3` run where `guard-tool-use` blocked a stash command. The v2 engine, which is the headless default, ignores `.kiro/hooks`.
- [`hooks-cli.md`](evidence/hooks-cli.md): which hooks fire in the headless CLI. The four agent hooks (`spec-consistency`, `api-contract-sync`, `property-test-nudge`, `verify-after-task`) each caught their planted problem. The two command save hooks ran, but their failure output never reached the agent. The `^`-anchored matchers missed an absolute path. The run also wrote to the real repo by mistake (ledger row 17). The fixes (rows 15 and 16) were not re-tested headless.
  - Captured runs: [`hook-spec-consistency.txt`](evidence/hook-spec-consistency.txt), [`hook-api-contract-sync.txt`](evidence/hook-api-contract-sync.txt), [`hook-syntax-check-on-save.txt`](evidence/hook-syntax-check-on-save.txt), [`hook-skeleton-boundary-on-save.txt`](evidence/hook-skeleton-boundary-on-save.txt), [`hook-property-test-nudge.txt`](evidence/hook-property-test-nudge.txt), [`hook-verify-after-task.txt`](evidence/hook-verify-after-task.txt).
- [`pbt-mutation.md`](evidence/pbt-mutation.md): 29 hand-written mutants, property tests against example tests. Round 1: property tests killed 19, example tests 12, and 6 survived both. Round 2, after `pbt-writer` wrote six tests: property tests killed 26, example tests 12, and 1 survived both (28 of 29 killed by at least one suite). One property (push column name length) was seed-dependent. It killed its mutant in 7 of 10 runs until its boundary was made explicit, and then in 10 of 10.
- [`steering-ablation.md`](evidence/steering-ablation.md): 4 runs with steering and 4 without, on two prompts. Round 1 (change a CPU threshold): no difference, all 8 runs made the same one-line change. Round 2 (a request the skeleton can't do yet): no run touched `Web/` in either condition. The gaps in the other checks (template changed 2/4 against 1/4, tests passing 4/4 against 2/4) are small, and we don't count them as an effect.

## Powers

- **Built:** [`power-hibeam/`](../power-hibeam/) packages `mcp/hibeam-server.mjs` as a Kiro power in the Agent Plugins layout. It has a `plugin.json` with activation keywords, an `mcp.json` for the stdio server, and a `hibeam-boards` skill made from the `#mcp` steering doc. Inside the repo, `.kiro/settings/mcp.json` and `#mcp` already do this job. The power is how the same tools reach a workspace that isn't this repo, and it loads only when a board is asked for.
- **Checked:** `power-hibeam/server.mjs` is a self-contained esbuild bundle (`npm run build:power`). Copied alone into an empty folder, with no `node_modules`, it answers the MCP handshake and lists all 19 tools. `tests/power-bundle.test.mjs` checks this. Run against hibeam.somab.dev with no account set, it started a demo account, listed the boards and sources, and generated a draft.

## Retroactive specs for the Claude Code work

The features listed under "Other AI tools we used" below were first built with Claude Code, without specs. Afterwards we ran six `kiro-cli --mode spec` sessions in parallel, one per area. Each session wrote a spec after the fact (requirements, design, tasks), turned the design's correctness properties into `fast-check` tests, measured the tests with mutation testing before and after (12 or 13 hand-written mutants per area, in `tools/mutants/`), and fixed what the properties found. The results of each are in `.kiro/specs/<spec>/results.md`.

| Spec | Properties | Bugs found | Bugs fixed | Mutation survivors, before then after |
|---|---|---|---|---|
| `kpi-alerts-and-status-colours` | 10 | 2: `deltaTone` read `NaN` as a real move; `toneOf` threw on `{"toString":{}}` | 2 | 10 of 12, then 0 |
| `widget-health-states` | 7 | 2: impossible dates read as real ones (`2026-02-31` as 3 March, a `+9999` zone shifting by 99 hours); `normalizeQuietConfig` threw on `{"quietAfter":{"toString":false}}`, found by property 4 on seed -1423498428 | 2 | 5 of 12, then 0 |
| `chart-options` | 9 | 5: `-0` printed on a small negative, a pie's "Other" named like a kept slice, a gauge fraction null for a tiny range, `uptimeText` printing 56% for 57 of 100; a minute or hour bucket one hour early in the repeated hour of a DST fall-back (seed 57609663, seen on a machine in America/Los_Angeles) | 5 | 0 of 12, then 1 (an equivalent mutant) |
| `layout-templates` | 8 | 8: placeholders longer than 40 characters, suffixes colliding with other names, `fillTemplate` and `suggestMapping` throwing on bad entries, `__proto__` keys copied into configs, a widget type `constructor` crashing import, a `toString` key crashing the normalizer, a slug ending in a hyphen | 8 | 4 of 12, then 0 |
| `generate-dashboard-tool` | 6 | 1 kind, with 4 shrunk cases: an explanation described a widget the generator did not build | 1 | 8 of 13, then 0 |
| `theme-contrast` | 5 | 2 light-theme colours below WCAG: the accent as a focus ring (2.76:1) and the gold chart colour (2.28:1) | 2 | 12 of 12, then 0 |

That is 45 properties and 20 bugs, all fixed. The bug count treats the `generate-dashboard-tool` explanation bug as one and the two `theme-contrast` colours as two. Three of the fixes (`toneOf`, `uptimeText`, and `normalizeWidget` for bugs 6 and 7 of `layout-templates`) could not be made inside their sessions because the files were outside the session's list. They were made afterwards, each with a pinning test. Two bugs were found later, when a property failed on a rare seed in a normal `npm test` run: `normalizeQuietConfig` throwing on an unreadable `quietAfter` (seed -1423498428, see `widget-health-states/results.md`) and the DST bucket bug (seed 57609663, found only when the machine's zone has a fall-back; not written up in `chart-options/results.md`). Both are pinned by a unit test, and the first also by a fixed-seed `fc.assert` run.

Things to know when reading the numbers:
- The spec task tools were not offered in these headless runs. We ticked tasks by editing `tasks.md`, and `verify-after-task` did not fire for them. Afterwards we added one re-verification task (99) to `kpi-alerts-and-status-colours` and ran it from the task list in the Kiro IDE. It re-ran the spec's 10 property files (35 tests) and its pinning tests, and checked every Validates line against `requirements.md`. When the task was marked complete, `verify-after-task` fired and ran `npm run check` (229 files OK) and `npm test` (892 of 892). See `docs/evidence/verify-after-task-ide.txt`. The other five retroactive specs were not re-run this way.
- In `chart-options` the example tests already killed all 12 mutants. There the value of the properties was the four bugs, not the score. The one survivor afterwards is an equivalent mutant: after the gauge fix the code returns before the clamp it removes.
- 12 or 13 mutants per area is a small sample. Zero survivors does not mean no test gaps.
- The mutants were written by the same sessions that wrote the tests.
- `fitRows` is tested against a fake box, not a browser layout. The "Try again" button and message wording in `widget-render.js` are DOM code that Node tests do not run. We opened both demo boards in a browser with the changed scripts and looked at them after the fixes, and every widget rendered with no console errors, but that was one look at live data with one demo account, not a test.
- The `theme-contrast` change was checked by eye on the Monthly Money Report and Homelab Ops boards in light, dark and Kiroween. A focus ring was not exercised in the screenshots.

## Other AI tools we used

Alongside Kiro we also used Claude Code (Anthropic's coding agent), run inside the Kiro IDE. When our Kiro credits ran low partway through, Claude Code did the work until the hackathon credits arrived. It isn't Kiro's agent, but because it was editing files inside the Kiro IDE, Kiro's file-save hooks still ran on its work: `syntax-check-on-save` checked every script it touched, and `api-contract-sync` and `spec-consistency` fired when it changed a route or a spec. So the guardrails we built for Kiro ended up keeping a second agent in line too. Every change also goes through the same `npm test` suite (892 tests, 249 `fc.assert` property checks in 106 of 153 test files) as the rest of the code. These were built that way:
- The steering rebuild (#10) and the `app2-monthly-import` spec and code (#11)
- KPI thresholds and change since the previous row, semantic status colours, tables that show only whole rows, and the Kiroween theme. Covered afterwards by `kpi-alerts-and-status-colours` (all of it but the theme) and `theme-contrast` (the colours of all three themes)
- The `generate_dashboard` MCP tool, which explains each widget the generator chose. Covered afterwards by `generate-dashboard-tool`
- "Gone quiet" ghost widgets, the per-widget error, empty and missing-column states, layout import/export as `.template.json`, and the `power-hibeam/` packaging. Covered afterwards: the ghost widgets and per-widget states by `widget-health-states`, layout import/export by `layout-templates`. The power packaging has no retroactive spec
- The chart options round: axis units and start-at-zero, bar sort and top N, pie "Other", time grouping with gaps, KPI sparklines, reference lines, combo bar + line, and the gauge and uptime strip widgets. Each one came with its own tests (`tests/chart-options`, `time-bucket`, `sparkline-thresholds`, `gauge-status`, `combo-chart`). Covered afterwards by `chart-options` (axis values, bar sort, pie fold, time axis, gauge and uptime strip, combo). KPI sparklines and reference lines are not in that spec

After the hackathon credits arrived, Claude Code did only these:
- The mock judging pass that the new specs came from, and the review that found the demo branding gap (#13). Kiro built the first fix. Claude Code tightened it so a demo copy can't change branding it already has, and added the test for that.
- A test fix: `tests/guard-tool-use.test.mjs` started the hook with a bare `node` command, which isn't on `PATH` in the deploy sandbox. The server's test run failed and held the deploy back. It now uses `process.execPath`, like every other test (`73bf964`).
- Small copy fixes ("9 source types" on the landing page, and "one prompt plus one round of fixes" for how the app boards were built), plus this page and the matching test counts in the README and writeup.
