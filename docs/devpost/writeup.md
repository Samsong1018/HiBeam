## Where each question is answered
- **IDE, CLI, Web, Crew:** [IDE and CLI](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#ide-and-cli) below, and [the CLI sections in KIRO.md](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md#kiro-cli-and-ide).
- **Custom agents:** [Custom agents](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#custom-agents) below, and [`.kiro/agents/`](https://github.com/Samsong1018/HiBeam/blob/main/.kiro/agents).
- **Hooks:** [Hooks](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#hooks) below, and [the ledger](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md#bug--guardrail-ledger).
- **Specs:** [Specs](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#specs) below, and [the spec table](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md#specs).
- **Steering:** [Steering](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#steering) below, and [`.kiro/steering/`](https://github.com/Samsong1018/HiBeam/blob/main/.kiro/steering).
- **MCP:** [MCP](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#mcp) below, and [`mcp/hibeam-server.mjs`](https://github.com/Samsong1018/HiBeam/blob/main/mcp/hibeam-server.mjs).
- **Property-based testing:** [Property-based testing](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#property-based-testing) below, and [the mutation evidence](https://github.com/Samsong1018/HiBeam/blob/main/docs/evidence/pbt-mutation.md).
- **Powers:** [Powers](https://github.com/Samsong1018/HiBeam/blob/main/docs/devpost/writeup.md#powers) below, and [`power-hibeam/`](https://github.com/Samsong1018/HiBeam/blob/main/power-hibeam).

## Inspiration
Somebody always needs a dashboard "right now." HR wants one pulling from 30 sources that live in 30 places. A homelabber wants a status page for the server under the desk. Someone wants their Excel budget to stop being a manual chore. The data is awkward, and a full BI stack is more setup than the job deserves. We wanted one tool for all of it, and we wanted the agent to do the tedious part.

## What it does
HiBeam is a self-hosted dashboard builder where **Kiro builds the board.**

Point it at a REST API, JSON file, MySQL database, Prometheus query, scraped web page, server log, Google Sheets link, Excel/CSV upload, or a push from your own server. Everything is fetched server-side, so credentials never reach the browser. HiBeam's MCP server (19 tools) lets Kiro connect the sources, read the real rows, draft a board, **screenshot the rendered result, lint it against the correct-numbers rules, and fix whatever reads badly.** The board is saved as plain JSON, so you review it like code.

You can also build by hand: a drag-and-drop editor with line, bar, pie, KPI, gauge, uptime-strip, table and text widgets, plus a rule-based **Generate** button that explains why it chose each widget ("`cpuPct` is a rate, so show the latest value, never a sum"). Share a board as a public link, or export it as PNG, PDF or a JSON layout. If a source stops reporting, its widget fades into a little ghost, so a dead server looks dead.

Correct numbers matter more to us than pretty ones. Rates and balances show their latest value instead of being summed, IDs and status codes are never added, and time axes stay in order with gaps left as gaps.

## Skeleton Crew: one foundation, two apps
`Web/` is the skeleton. `APP1/` and `APP2/` are two different applications built on it, and **neither changes a line of `Web/`.** No code in `Web/` depends on the apps. The landing and home pages only show them as examples. When an app needed something new, it went into the skeleton as a general feature and the app switched it on from its template. For example, APP1's "CPU turns red past 80%" is a general KPI threshold any board can use. That rule is written into our steering, so Kiro follows it too.

- **APP1: Homelab Ops.** A live status page for a server. It has a dependency-free metrics agent, a sandboxed systemd unit, nginx and Caddy configs, a one-command setup script, and push mode so the server needs no public address. Numbers refresh every 30 seconds.
- **APP2: Monthly Money Report.** One Excel workbook becomes a clean board and a PDF. A monthly import script re-uploads next month's workbook and rewrites the "this month" summary from the numbers, using fixed rules.

Both boards were built by Kiro through the MCP server: one prompt to build each, then one round of fixes from a screenshot. The live demo is at **hibeam.somab.dev**. Click **Open the demo** and you get a private copy of both apps. The Homelab Ops numbers are simulated, and so is its access log, which goes through the same nginx parser that real logs use.

## How we used Kiro
Full detail, with the commit behind each item, is in [docs/KIRO.md](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md). Almost everything in `.kiro/` exists because something broke first. The evidence from our own experiments is in [the evidence list](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md#evidence).

### MCP
Without it, Kiro would be guessing at field names. With it, Kiro reads the actual rows. When we built the app boards, Kiro couldn't see what it had drawn, so we handed it screenshots to fix from. We then built `screenshot_dashboard`, which opens the board in headless Chromium, lets our normal client code render it, and returns the image plus a list of widgets stuck on an error or empty state. We later added `lint_dashboard`, which checks a board against the correct-numbers rules (a summed id or rate, a balance summed over time, a pie with too many slices, a missing field). Kiro now checks its own work: build, look, fix, lint.

### Hooks
One per real incident.
- A stray quote took down the whole home page and no test loaded that file. `syntax-check-on-save` now has an agent run `node --check` over every script whenever a `.js` file is saved, and fix the cause if it fails.
- The editor read a dashboard without unwrapping `definition`, so every saved board opened empty and autosave overwrote the real one. `api-contract-sync` now runs an agent whenever a route file is saved and checks every frontend caller still matches.
- Agents were working against one shared database and one `main` branch. `guard-tool-use` blocks force-pushes to main, broad `rm -rf`, destructive SQL and reading `.env`.
- `spec-consistency` re-checks design and tasks when requirements change, `verify-after-task` runs the full suite after each spec task, and `session-context` gives every session the branch and recent commits.
- The skeleton rule was only steering text, so `skeleton-boundary-on-save` has an agent run the boundary test whenever a file under `Web/`, `APP1/` or `APP2/` is saved. `property-test-nudge` asks whether a change to one of the 20 files that property tests import or read altered something a property covers. That makes 8 hooks.
- We tested the hooks in the headless CLI ([evidence](https://github.com/Samsong1018/HiBeam/blob/main/docs/evidence/hooks-cli.md)). The four agent hooks each caught a problem we planted. The two command hooks ran, but a failure never reached the agent, so we made `syntax-check-on-save` and `skeleton-boundary-on-save` agent hooks. Two matchers also missed absolute paths and now accept both forms. We did not re-test those fixes headless.

### Specs
We wrote sixteen specs, seven during the build and nine afterwards. The seven: auth (18 requirements, 22 correctness properties), the dashboard generator (11), push sources (4), APP2's monthly import (5), and, once the hackathon credits arrived, table number formats (5), the branded public view (3) and APP2's report command (5). Of the auth spec's 22 properties, 13 have their own `fast-check` test file and the rest are covered inside other test files. Kiro ran the property tests as part of each task. We didn't time spec work against vibe coding, but our impression is that spec-built code came out more consistent. That is an impression, not a measurement.

The six later specs are retroactive. The features they cover (KPI alerts and status colours, widget health states, chart options, layout templates, the `generate_dashboard` tool, theme contrast) were first built with Claude Code. We ran six `kiro-cli --mode spec` sessions in parallel to write a spec for each after the fact, with 45 correctness properties between them. The properties found 20 bugs, and all are fixed. Some examples: `2026-02-31` and `31/Feb/2026` read as 3 March, two sources with the same name got the same template placeholder, a widget type named `constructor` crashed layout import, and two light-theme colours (the focus ring at 2.76:1 and a gold chart colour at 2.28:1) failed WCAG contrast. The session reports and results are in `.kiro/specs/<spec>/results.md`.

A second round of four sessions covered KPI sparklines and reference lines, the power packaging, an audit of the APP2 monthly import, and a check of our steering files. The properties found 14 more bugs, so 34 across both rounds, and all are fixed. The packaging had none. The steering check read 190 claims in the steering files against the repo, and 8 were wrong or out of date. It found drift in the steering, not bugs in the code.

### Property-based testing
None of us had used it before, so we measured whether it earns its place. Kiro, run headless through the CLI, picked 29 small changes (mutants) by reading the code and applied them one at a time in a scratch copy, and ran two suites against each: the property tests that touch the changed file, and the other tests that touch it ([full table](https://github.com/Samsong1018/HiBeam/blob/main/docs/evidence/pbt-mutation.md)).
- **Round 1:** property tests killed 19 of 29 mutants and example tests killed 12 of 29. Six survived both.
- **Where they differ:** property tests killed all 6 mutants in the lockout and password code, where example tests killed none, and 7 of 8 in the validators, where example tests killed 2. They killed none of the 5 mutants in the generator, where example tests killed 3.
- **Round 2:** we gave the six survivors to the `pbt-writer` agent, run through the CLI. It wrote six test files. Property tests then killed 26 of 29, example tests still 12, and 28 of 29 were killed by at least one suite. One survived: a push column name length of exactly 120. Its property was seed-dependent. It killed that mutant in 7 of 10 runs, so we made the boundary explicit, and it then killed it in 10 of 10. We did not rerun the whole table after that.
- **Limits:** 29 mutants that we chose ourselves is a small sample. A test counts only if it names the changed file, so route tests are missing from the example column.
- **Retroactive round:** we repeated the measurement on the six retroactive specs, with 12 or 13 mutants each. Before the new tests 39 of 73 mutants survived the existing tests, and afterwards 1 did, an equivalent mutant. In `chart-options` the example tests already killed every mutant, so there the properties' value was the four bugs they found, not the score. The mutants were written by the same sessions that wrote the tests, so treat the score as a smoke test.
- **Size today:** 1724 tests, and 324 `fc.assert` property checks in 143 of the 193 test files.

### Steering
Our first steering was four short docs that always loaded, and one pointed at paths that didn't exist. We rebuilt it with inclusion modes: product, tech and structure always on, backend, frontend and testing on `fileMatch`, security and MCP manual. The backend doc pulls in `schema.sql` with `#[[file:]]` so Kiro always has the real tables.

We then tested whether it changes what Kiro does ([evidence](https://github.com/Samsong1018/HiBeam/blob/main/docs/evidence/steering-ablation.md)): 4 headless runs with steering and 4 without, per prompt. With "turn the CPU tile red above 85%", all 8 runs made the same one-line template change and passed every check. With "show a skull before every dead service", a request the skeleton can't do yet, no run in either condition touched `Web/`. The other checks differed a little (template changed 2 of 4 with steering and 1 of 4 without, tests passing 4 of 4 and 2 of 4), but four runs can't tell that from chance, and we don't count it as an effect. So we have no measurement that the steering changes Kiro's behaviour on these prompts. Both prompts had an easy route that the steering didn't need to point to, so a harder prompt is still untested.

### Custom agents
`security-reviewer` (owner scoping, SSRF, read-only SQL), `frontend-reviewer`, `pbt-writer`, and `submission-checker`, which audits the repo against these rules. They are real kiro-cli agent profiles: a `.md` with the prompt and a `.json` mirror, with their own permissions. The reviewers can read the repo except `.env` files and write nothing. `pbt-writer` can write only under `tests/`. `npm run review` runs one headless with `--agent`. While testing the permissions we found that kiro-cli matched a shell allow rule with the redirect stripped, so `git log -1 > file` wrote a file. A PreToolUse hook on every agent now blocks redirects.

### Powers
We packaged the MCP server as a Kiro power ([`power-hibeam/`](https://github.com/Samsong1018/HiBeam/blob/main/power-hibeam)) with activation keywords and a skill for the build, look, fix, lint loop. It's one self-contained bundle that installs from the GitHub folder with no clone or npm install, and it starts a 24-hour demo account if none is configured. We've submitted it to the Kiro powers registry, and it's pending review.

### IDE and CLI
On Nov 13 we tried the Kiro CLI and couldn't get it working, so the IDE did most of the work. On Nov 29 we installed kiro-cli 3.7.1 and ran it headless (`kiro-cli chat --no-interactive`). Headless runs default to the v2 engine, which ignores `.kiro/hooks`, and a `git stash list` ran unguarded. With `--v3` the same hook files were used and `guard-tool-use` blocked it. The v3 CLI also loaded the always-on steering (product, structure, tech), left the `fileMatch` docs out until needed, and used the `hibeam` MCP server from `.kiro/settings/mcp.json`. The 11 read-only tools are in `autoApprove`. Anything that writes, and `generate_dashboard` (it saves a board when `create` is true), still needs explicit approval (`--trust-tools`). The guard run is captured in [`docs/evidence/guard-hook-headless.txt`](https://github.com/Samsong1018/HiBeam/blob/main/docs/evidence/guard-hook-headless.txt). Through the CLI, Kiro turned on branding for the live Homelab Ops board, found that `applyBranding()` was never called and fixed it (`tests/branded-public-view-boot.test.mjs`), and ran four read-only review passes of the project. We then ran five more headless sessions in parallel, each limited to its own files: a source-type registry, a shared client and a wider currency rule, two new hooks with `npm run review`, a Docker compose setup, and first-look polish. We later ran the Docker setup on Nov 29 on Ubuntu 24.04 (`sudo docker compose up --build`): the seed created both public boards and exited 0, every source returned rows, and both boards rendered in headless Chromium with no console errors. A later round added `lint_dashboard`, the agent profiles, a KPI caption option, a branded 404 page and the experiments above. One of those runs wrote into the real repo through the spec task tools. The session noticed two files that weren't in the uncommitted list it started with, restored one from HEAD and deleted the other ([ledger row 17](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md#bug--guardrail-ledger)). We added no automatic guard for it, only the habit of running experiments in scratch copies.

### Other tools
Partway through, our Kiro credits ran low, so we built with Claude Code running inside the Kiro IDE until the hackathon credits arrived, then went back to Kiro for the last three specs. Kiro built the core: the auth backend, the generator, push sources and both app boards. Our Kiro hooks fired on everything Claude Code saved, so the guardrails kept checking a second agent. [`docs/KIRO.md`](https://github.com/Samsong1018/HiBeam/blob/main/docs/KIRO.md) lists exactly which parts came from where.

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
