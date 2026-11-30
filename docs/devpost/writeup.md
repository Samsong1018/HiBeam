## Where each question is answered
- **IDE, CLI, Web, Crew:** [IDE and CLI](#how-we-used-kiro) below, and [the CLI sections in KIRO.md](../KIRO.md#kiro-cli-and-ide).
- **Custom agents:** [Custom agents](#how-we-used-kiro) below, and `.kiro/agents/`.
- **Hooks:** [Hooks](#how-we-used-kiro) below, and [the ledger](../KIRO.md#bug--guardrail-ledger).
- **Specs:** [Specs and property-based testing](#how-we-used-kiro) below, and [the spec table](../KIRO.md#specs).
- **Steering:** [Steering](#how-we-used-kiro) below, and `.kiro/steering/`.
- **MCP:** [MCP](#how-we-used-kiro) below, and `mcp/hibeam-server.mjs`.
- **Property-based testing:** [Specs and property-based testing](#how-we-used-kiro) below, and `tests/*-p*.test.mjs`.
- **Powers:** [Powers](#how-we-used-kiro) below, and `power-hibeam/`.

## Inspiration
Somebody always needs a dashboard "right now." HR wants one pulling from 30 sources that live in 30 places. A homelabber wants a status page for the server under the desk. Someone wants their Excel budget to stop being a manual chore. The data is awkward, and a full BI stack is more setup than the job deserves. We wanted one tool for all of it, and we wanted the agent to do the tedious part.

## What it does
HiBeam is a self-hosted dashboard builder where **Kiro builds the board.**

Point it at a REST API, JSON file, MySQL database, Prometheus query, scraped web page, server log, Google Sheets link, Excel/CSV upload, or a push from your own server. Everything is fetched server-side, so credentials never reach the browser. HiBeam's MCP server (18 tools) lets Kiro connect the sources, read the real rows, draft a board, **screenshot the rendered result, and fix whatever reads badly.** The board is saved as plain JSON, so you review it like code.

You can also build by hand: a drag-and-drop editor with line, bar, pie, KPI, gauge, uptime-strip, table and text widgets, plus a rule-based **Generate** button that explains why it chose each widget ("`cpuPct` is a rate, so show the latest value, never a sum"). Share a board as a public link, or export it as PNG, PDF or a JSON layout. If a source stops reporting, its widget fades into a little ghost, so a dead server looks dead.

Correct numbers matter more to us than pretty ones. Rates and balances show their latest value instead of being summed, IDs and status codes are never added, and time axes stay in order with gaps left as gaps.

## Skeleton Crew: one foundation, two apps
`Web/` is the skeleton. `APP1/` and `APP2/` are two different applications built on it, and **neither changes a line of `Web/`.** No code in `Web/` depends on the apps. The landing and home pages only show them as examples. When an app needed something new, it went into the skeleton as a general feature and the app switched it on from its template. For example, APP1's "CPU turns red past 85%" is a general KPI threshold any board can use. That rule is written into our steering, so Kiro follows it too.

- **APP1: Homelab Ops.** A live status page for a server. It has a dependency-free metrics agent, a sandboxed systemd unit, nginx and Caddy configs, a one-command setup script, and push mode so the server needs no public address. Numbers refresh every 30 seconds.
- **APP2: Monthly Money Report.** One Excel workbook becomes a clean board and a PDF. A monthly import script re-uploads next month's workbook and rewrites the "this month" summary from the numbers, using fixed rules.

Both boards were built by Kiro through the MCP server: one prompt to build each, then one round of fixes from a screenshot. The live demo is at **hibeam.somab.dev**. Click **Open the demo** and you get a private copy of both apps. The Homelab Ops numbers are simulated, and so is its access log, which goes through the same nginx parser that real logs use.

## How we used Kiro
Full detail, with the commit behind each item, is in `docs/KIRO.md`. Almost everything in `.kiro/` exists because something broke first.

**MCP, the part we're proudest of.** Without it, Kiro would be guessing at field names. With it, Kiro reads the actual rows. When we built the app boards, Kiro couldn't see what it had drawn, so we handed it screenshots to fix from. We then built `screenshot_dashboard`, which opens the board in headless Chromium, lets our normal client code render it, and returns the image plus a list of widgets stuck on an error or empty state. Kiro now checks its own work.

**Hooks, one per real incident.**
- A stray quote took down the whole home page and no test loaded that file. `syntax-check-on-save` now runs `node --check` on every script whenever a `.js` file is saved.
- The editor read a dashboard without unwrapping `definition`, so every saved board opened empty and autosave overwrote the real one. `api-contract-sync` now runs an agent whenever a route file is saved and checks every frontend caller still matches.
- Agents were working against one shared database and one `main` branch. `guard-tool-use` blocks force-pushes to main, broad `rm -rf`, destructive SQL and reading `.env`.
- `spec-consistency` re-checks design and tasks when requirements change, `verify-after-task` runs the full suite after each spec task, and `session-context` gives every session the branch and recent commits.
- Two more came from the second CLI round. The skeleton rule was only steering text, so `skeleton-boundary-on-save` runs the boundary test whenever a file under `Web/`, `APP1/` or `APP2/` is saved. `property-test-nudge` asks whether a change to the generator, `table-format.js` or the validators altered something a property covers. That makes 8 hooks.

**Specs and property-based testing.** We wrote seven specs: auth (18 requirements, 22 correctness properties), the dashboard generator (11), push sources (4), APP2's monthly import (5), and, once the hackathon credits arrived, table number formats (5), the branded public view (3) and APP2's report command (5). Of the auth spec's 22 properties, 13 have their own `fast-check` test file and the rest are covered inside other test files. Kiro ran the property tests as part of each task. None of us had used property-based testing before. One property found an input that crashed our error handler instead of returning a generic 500, which our unit tests had missed. We didn't time spec work against vibe coding, but our impression is that spec-built code came out more consistent, and the properties caught regressions as we kept adding features. Today the suite has 617 tests, and 99 `fc.assert` property checks sit in 54 of the 95 test files.

**Steering.** Our first steering was four short docs that always loaded, and one pointed at paths that didn't exist. We rebuilt it with inclusion modes: product, tech and structure always on, backend, frontend and testing on `fileMatch`, security and MCP manual. The backend doc pulls in `schema.sql` with `#[[file:]]` so Kiro always has the real tables. The biggest win was `tech.md`. Kiro stopped reaching for frameworks we weren't using.

**Custom agents.** `security-reviewer` (owner scoping, SSRF, read-only SQL), `frontend-reviewer`, `pbt-writer`, and `submission-checker`, which audits the repo against these rules. `npm run review` runs one of them headless through the CLI with read-only trust, reading its instructions from the same `.kiro/agents/*.md`.

**Powers.** We packaged the MCP server as a Kiro power (`power-hibeam/`) with activation keywords and a skill for the build, look, fix loop. It's one self-contained bundle that installs from the GitHub folder with no clone or npm install, and it starts a 24-hour demo account if none is configured. We've submitted it to the Kiro powers registry, and it's pending review.

**IDE and CLI.** On Nov 13 we tried the Kiro CLI and couldn't get it working, so the IDE did most of the work. On Nov 29 we installed kiro-cli 3.7.1 and ran it headless (`kiro-cli chat --no-interactive`). Headless runs default to the v2 engine, which ignores `.kiro/hooks`, and a `git stash list` ran unguarded. With `--v3` the same hook files were used and `guard-tool-use` blocked it. The v3 CLI also loaded the always-on steering (product, structure, tech), left the `fileMatch` docs out until needed, and used the `hibeam` MCP server from `.kiro/settings/mcp.json`. The ten read-only tools are in `autoApprove`. Anything that writes, and `generate_dashboard` (it saves a board when `create` is true), still needs explicit approval (`--trust-tools`). The guard run is captured in `docs/evidence/guard-hook-headless.txt`. Through the CLI, Kiro turned on branding for the live Homelab Ops board, found that `applyBranding()` was never called and fixed it (`tests/branded-public-view-boot.test.mjs`), and ran four read-only review passes of the project. We then ran five more headless sessions in parallel, each limited to its own files: a source-type registry, a shared client and a wider currency rule, two new hooks with `npm run review`, a Docker compose setup, and first-look polish. The Docker setup is written and unit-tested, but we haven't run it, because that environment had no Docker daemon.

**Other tools.** Partway through, our Kiro credits ran low, so we built with Claude Code running inside the Kiro IDE until the hackathon credits arrived, then went back to Kiro for the last three specs. Kiro built the core: the auth backend, the generator, push sources and both app boards. Our Kiro hooks fired on everything Claude Code saved, so the guardrails kept checking a second agent. `docs/KIRO.md` lists exactly which parts came from where.

## Challenges
The editor bug that made every saved board load empty, then autosave erased the real one, was the worst. The stray quote that broke the home page was the most embarrassing, because it showed we had no test that loaded every script. We also found our secret-scan workflow had bad indentation, so it was scanning nothing. Each one became a guardrail.

## Accomplishments
This was all of our first hackathon, and we shipped a working product that runs live, with a deploy that tests before it switches over. We're proudest that a single prompt to Kiro gets you a real board, and that the same skeleton carries a live server dashboard and a monthly PDF report with no changes to the core.

## What we learned
Set up steering early. Write the guardrail after the first time something breaks. Give the agent a way to see its own output, because that mattered more than any prompt.

## What's next
Getting the HiBeam power approved in the Kiro registry so anyone can install it from the Powers panel, and more connectors. A new source type is a descriptor file and one `Register` line in the backend registry, plus three lists kept by hand: the editor's `source-types.js`, `generator.js` and the MCP server's type list. A test fails if one is missing.

## Built during the hackathon
The first commit is `ec5eb74` on 2026-11-04, inside the submission period, and everything was written after it. We didn't write the npm dependencies in `package.json`, the CDN libraries (Chart.js, gridstack, html2canvas-pro and jsPDF, from jsDelivr), or the fonts (Fraunces, Work Sans and JetBrains Mono from Google Fonts, SIL Open Font License). `APP2/John_Doe_finance.xlsx` is invented sample data.
