# HiBeam

**Demo video:** <https://youtu.be/PkwHaGQdImo>

> **Kiroween Hackathon 2026 · Skeleton Crew** · **Live:** <https://hibeam.somab.dev>

HiBeam is a self-hosted dashboard builder where **Kiro builds the board**. Point Kiro at your data (a REST API, a log, a spreadsheet, a database, a web page) and HiBeam's MCP server lets it connect the sources, read the real rows, lay out a board, screenshot the result and fix whatever reads badly. The board is saved as plain JSON, so you review it like code. Share it as a public link, or export it as a PNG or PDF.

![The HiBeam viewer showing a sales dashboard with KPI tiles, a line chart, a pie chart, a bar chart and a table](docs/screenshots/viewer.png)

### Try it in three steps

No account needed. The demo gives you a private copy of both app boards and their sources, deleted after 24 hours.

1. Open <https://hibeam.somab.dev>, click **Open the demo**, then open **Homelab Ops**. It refreshes every 30 seconds. Watch the CPU and memory tiles turn amber or red past their limits. The numbers are simulated, and so is the access log, which goes through the same nginx parser real logs use.
2. Go back, open **Monthly Money Report**, click **Export**, then **Export as PDF**. You get the month-end report.
3. Open <https://hibeam.somab.dev/view/dash_ZT6AvR8Y3-2xmPSZ> in a private window. It's the branded public status page for crypt-01, with no HiBeam header, footer or buttons.

Then try: **New dashboard**, then **Generate a draft**. It reads the rows of the sources you tick and lays out a board, with a reason for each widget.

### How we used Kiro

- **MCP server, 19 tools.** Kiro connects sources, reads real rows, builds the board, calls `screenshot_dashboard` to look at it, then `lint_dashboard` to check it against the correct-numbers rules, and fixes what reads badly. [MCP and the loop](docs/KIRO.md#kiro-cli-and-ide)
- **16 specs with property tests.** Correctness properties become `fast-check` tests, 324 property checks in all. Nine of the specs are retroactive: written after the fact for features first built with Claude Code, or, for `steering-accuracy`, after the steering files existed. [Specs](docs/KIRO.md#specs)
- **8 hooks, most tied to an incident.** In the headless v3 CLI, the same `guard-tool-use` hook blocked a risky command, and [the captured run](docs/evidence/guard-hook-headless.txt) is in the repo. [The ledger](docs/KIRO.md#bug--guardrail-ledger)
- **4 custom agents and a skill** for security review, frontend review, property tests and the submission audit. They are kiro-cli agent profiles with their own permissions. [Ledger rows 3, 9 and 14](docs/KIRO.md#bug--guardrail-ledger)
- **The HiBeam power**, the MCP server packaged to install in any workspace. [Powers](docs/KIRO.md#powers)

## The Skeleton Crew idea

`Web/` is the skeleton. `APP1/` and `APP2/` are two different applications built on it, and **neither changes a line of `Web/`**. When an app needed something the skeleton couldn't do, it went into `Web/` as a general option any board can use (a KPI threshold, not "the CPU tile turns red"), and the app switched it on from its template. The rule is written into our steering (`product.md`), so Kiro follows it too.

The apps are for two users: a homelabber who wants a status page for a box at home or a cheap VPS ([APP1](APP1/)), and a spreadsheet keeper who wants a budget workbook as a clean page or PDF ([APP2](APP2/)). The comparison is in [The apps](#the-apps) below. To start your own app from the skeleton, see [Fork this skeleton](Web/README.md#fork-this-skeleton).

---

## How the skeleton works

### The skeleton

`Web/` is the skeleton. It's the part you'd fork to start your own app, and it has four places you plug in:

| Extension point | Where | What an app adds there |
|---|---|---|
| Sources | `Web/backend/lib/source-connector.js` and `connectors/` | Nothing, usually. An app points one of the 9 source types at its own data. A new type is a descriptor file and one `Register` line, plus three lists kept by hand (see below) |
| Widgets | `Web/frontend/scripts/editor/widget-types.js` | Nothing, usually. A new widget is a registry entry plus a renderer |
| Boards | A `dashboard.template.json` | The layout, with `{{placeholder}}` slots instead of source ids |
| Automation | The REST API, or the MCP server in `mcp/` | Scripts or an agent that create sources, upload files and rewrite boards |

No code in `Web/` depends on or imports from the apps. The landing and home pages only show them as examples. CPU going red past 80% is a general KPI threshold in the skeleton, switched on by APP1's template.

So each app is the stuff that lives in its own folder. APP1 is a metrics agent, a systemd unit, nginx and Caddy configs, a setup script and a template. APP2 is a sample workbook, a template, and a monthly import pipeline with its own spec and property tests.

The backend source types are a registry in `Web/backend/lib/connectors/index.js`. To add one, write a `type-<name>.js` descriptor in that folder and add one `Register` line. `source-connector.js` and `validators.js` both read the registry, so neither needs an edit. Three places are still kept by hand: the editor's form in `Web/frontend/scripts/editor/source-types.js`, the `RICH_TYPES` rank in `generator.js`, and the `SOURCE_TYPES` list in `mcp/hibeam-server.mjs`. `tests/source-registry.test.mjs` fails if one of them is missing a registered type. No schema change is needed, because `type` is a plain column.

### The apps

The two apps are for opposite kinds of user. Between them they cover the skeleton's range: live data and uploaded files, a public share link and a PDF export.

| | [APP1: Homelab Ops](APP1/) | [APP2: Monthly Money Report](APP2/) |
|---|---|---|
| For | Someone running their own server | Someone with a budget spreadsheet |
| Data | REST and nginx log feeds from a small agent on the server | One uploaded `.xlsx` workbook |
| Updates | Every 30 seconds, on its own | When a new month is uploaded |
| Shared as | A public status page | An exported PDF report |
| Ships with | A dependency-free metrics agent, a sandboxed systemd unit, nginx and Caddy configs, a demo mode with simulated data, a one-command setup script, and the dashboard template (Kiroween theme, CPU/memory/disk alerts) | A sample workbook, the dashboard template, and a monthly import script that re-uploads next month's workbook and rewrites the "This month" summary from the numbers |
| Try it | **Open the demo** on [hibeam.somab.dev](https://hibeam.somab.dev), or `npm run app1:setup -- --agent <url> --public` | **Open the demo** on [hibeam.somab.dev](https://hibeam.somab.dev), or `npm run app2:preview` with no server at all |

![APP1 Homelab Ops: CPU, memory, disk and uptime tiles, trend and load charts, a services donut, a status-code bar chart, a service graveyard table and recent requests](docs/screenshots/app1-homelab-ops.png)

![APP2 Monthly Money Report: spent, budgeted, net worth and debt tiles, budget-vs-actual bars, a spending donut, net worth and monthly spending charts, accounts and debts tables](docs/screenshots/app2-money-report.png)

Kiro built both boards through HiBeam's own MCP server (see [MCP](#mcp) below), from the `dashboard.template.json` in each app folder. The whole story of how Kiro was used, with the incident behind each hook, is in [`docs/KIRO.md`](docs/KIRO.md).

---

## Why not Grafana or Metabase?

They're both better tools than HiBeam at what they were built for. HiBeam is for the cases where they're more setup than the job needs.

| | HiBeam | Grafana | Metabase |
|---|---|---|---|
| Built for | Small mixed data: an API, a log, a sheet, a web page | Time-series metrics and logs at scale | Asking questions of a SQL database |
| To get started you need | Node and a MySQL/MariaDB database for HiBeam itself | A metrics store (Prometheus, InfluxDB, Loki...) or a plugin per source type | A database to query. CSV uploads also land in a database you connect |
| REST / JSON | Built in | Through a plugin such as Infinity | No native connector |
| Prometheus | Built in (PromQL) | Native, and far deeper | No |
| Excel / CSV | Upload a file, or link a published Google Sheet | Through a plugin | CSV upload into a connected database |
| Scrape a web page | Built in (CSS selector) | No | No |
| First board | **Generate** reads the rows and lays one out, with a reason for each widget | You build each panel | X-rays suggest charts for a table |
| An agent can build it | MCP server and a Kiro power, 19 tools | Possible through its HTTP API | Possible through its HTTP API |
| Share | Public link, PNG, PDF, layout as JSON | Snapshots, public dashboards, PDF reporting in paid tiers | Public links, embedding, subscriptions |
| Where it's stronger than HiBeam | | Alert routing, long retention, millions of points, a huge plugin ecosystem | Ad-hoc queries, joins, permissions for a whole company |

If you already run Prometheus, use Grafana. If your company's data lives in a warehouse, use Metabase. If your numbers are in five different awkward places and you want one page by tonight, that's what HiBeam is for.

---

## Features

### Data sources
Every source is fetched server-side, so credentials never reach the browser.

| Type | What it reads |
|------|---------------|
| REST API | JSON from an HTTP endpoint, with an optional bearer token. Nested objects become dotted fields like `user.name` |
| JSON | A JSON file by URL, with an optional array path like `data.items` |
| SQL | A `SELECT` against your own MySQL / MariaDB database, run read-only with a 100-row cap |
| Web scrape | A page plus a CSS selector — tables become columns, other elements become rows |
| System logs | A log file by URL, parsed as JSON lines, nginx, apache, or syslog. Only the end of the file is fetched (`Range`), so big access logs work |
| Excel / CSV | An uploaded `.xlsx` or `.csv` up to 5 MB. **Replace file** swaps in next month's workbook without rebinding any widget |
| CSV link | A CSV by URL, such as a Google Sheets "Publish to web" link. Up to 3 redirects, each one checked against the same private-network block |
| Prometheus | A PromQL query, as the current value or a 1h / 6h / 24h range with one column per series |
| Push | Your server sends its rows to HiBeam, so nothing has to be reachable from outside. See [Push sources](#push-sources) |

### Push sources
Every other live source is pulled: HiBeam fetches a URL, so the machine behind it needs a public address. A **push source** turns that round. Add one in the editor (**Connect a source**, **Push**) and HiBeam shows you an endpoint and a token, once. Your machine then makes an outbound `POST` of its current rows, and the board reads them like any other source. Nothing is opened on your network.

```bash
export HIBEAM_PUSH_TOKEN=<the token HiBeam showed you>
curl -X POST 'https://your-hibeam.example/api/ingest/<source id>' \
  -H "Authorization: Bearer $HIBEAM_PUSH_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"rows":[{"host":"box-1","cpuPct":12.5}]}'
```

- **The latest push is the data.** Each push replaces the last one, so there is no history and nothing to trim. Send the full set of rows every time.
- **Rows are flat.** An array of objects whose values are strings, numbers, booleans or null. At most 100 rows and 50 columns, in a body of at most 256 KB. 100 is the most rows any source gives a board, so a push is refused rather than accepted and then cut. Over any limit is a `400` (or `413` for size) and nothing is stored. Nothing is truncated.
- **Each row gets a `received_at` column** with the time the server got the push, so the "gone quiet" check fades a widget when its machine stops pushing. `received_at` is reserved.
- **The token goes in the header, never the URL**, so it can't end up in an access log. HiBeam keeps only its SHA-256 hash. **Regenerate token** in the sources list makes a new one and the old one stops working at once.
- **A wrong token, an unknown id and a source that isn't a push source all get the same `401`**, so the endpoint can't be used to find out which ids exist. A source takes about 12 pushes a minute, and failed requests are limited per IP.

[`APP1/`](APP1/) uses it: `node APP1/agent/agent.mjs --push <url>` pushes the agent's readings instead of serving them. The details are in the [APP1 README](APP1/README.md#push-mode-no-public-address).

### Editor
Drag-and-drop grid with **line, bar, pie, KPI, gauge, uptime strip, table, text, and label** widgets. Autosave, undo/redo, per-widget refresh intervals, and a live preview link.

- **Charts you can tune.** Units on the axis (`$`, `%`, 60k), a "start at zero" switch so a net worth line doesn't look flat, bars sorted with a top N, and pies that fold small slices into "Other". A bar chart with two series can draw one as a line, like the budget over actual spending.
- **Real time on the x axis.** Group a timestamp column by minute, hour, day, week or month. Empty periods stay empty, so an outage shows up as a gap instead of the line jumping straight across it.
- **Reference lines and trends.** Line charts take up to three dashed lines (a CPU limit, a budget target). KPIs can show a small sparkline under the number.
- **Gauge and uptime strip.** A half-donut for a level against a limit, like disk at 82% of 100. The uptime strip gives each service a row of its last 15–90 checks, coloured up/degraded/down, with an uptime %.

- **KPI alerts.** Set a warn and an alert threshold, and say whether higher is good or bad. Past a threshold the number turns amber or red and the card gets a flag. Optionally show the change since the previous row (net worth ▲ $950). A KPI also has a **Caption** field for the line under the number. Left empty, the automatic caption is used.
- **Colours that mean something.** Values like `dead`/`alive`, `failed`/`active`, or HTTP 200/404/503 on a status field are coloured by meaning (ok, warn, danger) in charts and tables, not by palette order.
- **Table number formats.** Per column: currency with a symbol (`$3,241.88`), percent (`22.9%`, not multiplied), fixed decimals, or a plain number with thousands separators. A column left on None, and any value that isn't a number, prints exactly as it came. The same text shows in the editor, the viewer, public links and PDF/PNG export.
- **Tables never cut a row in half.** They show the rows that fit, plus a "+N more rows" button that switches to scrolling, so exports and screenshots stay clean.
- **"Gone quiet" ghost widgets.** Pick a window (5 minutes to a month) and a timestamp column. When the newest row is older than that, the widget fades, its border goes dashed, and a little ghost says when the source last reported ("No new rows · last heard 14 min ago"). If a refresh fails outright, the widget keeps the last rows it had and says "Can't reach the source" instead of blanking. A dead agent reads as a dead agent, not a board full of zeros.
- **States that say what's wrong.** Each widget has its own loading shimmer, a "Try again" button when a source fails, "No rows yet" when a source comes back empty, and `No "cpuPct" column` when a field it was bound to has disappeared.
- **Themes.** Light, dark, and **Kiroween**. A board can carry its own theme, so a public Kiroween status page looks the same for everyone.

**Generate** builds a board from your sources in one step. It reads each source's rows, works out what every column is (a date, a measure, a category, an axis like months or clock times, an ID, free text), and lays out a heading, up to three KPIs, the charts that fit and a table per source. Percentages and balances show their latest value instead of being summed, status codes and IDs are never added up, and newest-first feeds are flipped so lines read left to right. It's rule-based and runs in the browser, so the same rows always give the same board, and one Undo takes it back.

### Viewer and sharing
A read-only view of any dashboard. Flip it public and anyone with the link can see it without an account. Only the owner can edit. The server tells the page whether the request carried a session cookie, so a signed-out visitor goes straight to the public route and the browser console shows no failed owner request.

**Branded public view.** In the board settings, turn on *Branded public view* to give the public link its own look: visitors see the board under your page title, with an optional logo and favicon from an `https://` URL, and without the HiBeam header, footer or Share, Export and Edit buttons. You keep the normal page when signed in, and **Preview branded view** shows you what visitors see (`?preview=branded`; **Exit preview** brings the controls back). It only applies once the board is public.

### Export
From the view page, click **Export** and choose:
- **Export as PNG** — captures the full rendered board at 2× resolution and downloads it as a `.png`.
- **Export as PDF** — wraps the same capture in a PDF page sized exactly to the board and downloads it as a `.pdf`.
- **Layout as JSON** — downloads the board as a `.template.json` with no data in it. Each source id is swapped for a placeholder named after the source, like `{{metrics}}`.

Charts, KPIs, tables, and all widget styles are captured as they appear on screen.

### Templates
**Import layout** on the dashboards page takes any `.template.json`: one you exported, or the ones in [`APP1/`](APP1/dashboard.template.json) and [`APP2/`](APP2/dashboard.template.json). HiBeam lists each placeholder with the widgets and fields it feeds, and picks your source when the names match. Slots you leave empty come in unbound, ready to connect in the editor. So you can rebuild either app's board without Kiro: connect the sources, import the template, done.

### Try it without an account
The login page has an **Open the demo** button. One click makes a throwaway account holding copies of the showcase boards and the sources they read, and signs you in. Edit, export or share anything. If the demo can't start, the login page says it is unavailable and points to sign-up. On wide screens the pitch is on the left, and the demo card and the log-in form are on the right. On narrow screens they stack, with the demo card first. The demo session ends when you close the browser, or when you click **Leave demo** on the banner. Demo accounts are deleted after 24 hours, can't be logged back in to, and never send email. The showcase account itself is never touched, and its source credentials stay encrypted on the server. Set `DEMO_SEED_USER` to the account whose **public** boards should be copied; without it the button doesn't appear.

### Accounts
Sign up and log in, profile and avatar, email change with confirmation, password reset, preferences, sign-out-everywhere, and account deletion.

![The editor with a line chart selected: component palette and sources on the left, the grid in the middle, settings on the right](docs/screenshots/editor.png)

---

## Built with Kiro

Everything Kiro uses lives in [`.kiro/`](.kiro/). Here's what's in there and what it did for us.

Kiro built the core (auth, the generator, push sources, both app boards). Claude Code, run inside the Kiro IDE, covered the stretch when our Kiro credits ran low, and our hooks kept checking its saves. We also ran kiro-cli 3.7.1 headless on Nov 29. [`docs/KIRO.md`](docs/KIRO.md) has the story, the incident behind each hook, and exactly what was built which way.

### Specs
| Spec | What it covers | Status |
|------|----------------|--------|
| [`auth-account-endpoints`](.kiro/specs/auth-account-endpoints/) | Sign-up, login, sessions, lockout, account management, and the static-file allowlist. 18 requirements and 22 numbered correctness properties | Built. 13 of the properties have their own `tests/auth-p*.test.mjs` suite |
| [`dashboard-generator`](.kiro/specs/dashboard-generator/) | A generator that looks at a source's rows, works out each field's type, and proposes a full dashboard layout | Built. 11 properties in `tests/generator-p*.test.mjs`, plus unit tests on the real APP1/APP2 data |
| [`push-source`](.kiro/specs/push-source/) | Push sources: an ingest endpoint with a bearer token, hard limits, and an APP1 agent that pushes instead of being fetched | Built and tested. 4 properties in `tests/push-source-p*.test.mjs`. Live on hibeam.somab.dev (migration `003_push_sources.sql` applied). Built by Kiro from the spec |
| [`table-number-formats`](.kiro/specs/table-number-formats/) | A per-column number format for the table widget, a general skeleton option that APP2's template turns on | Built. 5 properties in `tests/table-format-p*.test.mjs` (unset is the identity, totality, order, faithful digits, normalization), plus unit tests on the real APP2 template |
| [`app2-monthly-import`](.kiro/specs/app2-monthly-import/) | APP2's monthly pipeline: check the workbook, re-upload every sheet, and rewrite the month-specific widgets from the numbers with fixed rules | Built. **Kiro audit** of a spec Claude Code wrote: Property 3 had no test file, so Kiro added it and 14 more (properties 8 to 21) in `tests/app2-import-p*.test.mjs`. 6 bugs found and fixed (amount parsing, `$0` in sentences, split emoji, `--year`, month names, `__proto__` sheet). Mutation survivors 5 of 12, then 0. Plus a live run against HiBeam that ended in a PDF export |
| [`branded-public-view`](.kiro/specs/branded-public-view/) | A public board can hide HiBeam's chrome and use its own title and logo. APP1 switches it on as "crypt-01 status". Demo accounts can't turn it on or change it | Built by Kiro from the spec. 3 properties in `tests/branded-public-view-p*.test.mjs`, plus `tests/demo-branding.test.mjs` |
| [`app2-report-command`](.kiro/specs/app2-report-command/) | `npm run app2:report -- <workbook.xlsx>`: runs the monthly import, renders the board headlessly and writes `<Month>-<Year>.pdf` | Built by Kiro from the spec. Properties in `tests/app2-report-p*.test.mjs` (month from the workbook, default year), plus `tests/app2-report.test.mjs` on the sample workbook |
| [`kpi-alerts-and-status-colours`](.kiro/specs/kpi-alerts-and-status-colours/) | **Retroactive.** KPI thresholds, change since the previous row, status colours from words and HTTP codes, and tables that show whole rows only | 10 properties in `tests/kpi-alerts-and-status-colours-p*.test.mjs`. 2 bugs found, both fixed |
| [`widget-health-states`](.kiro/specs/widget-health-states/) | **Retroactive.** "Gone quiet", unreachable and missing-column states on a widget, and timestamp reading | 7 properties in `tests/widget-health-states-p*.test.mjs`. 1 bug found (impossible dates), fixed |
| [`chart-options`](.kiro/specs/chart-options/) | **Retroactive.** Axis units, bar sort and top N, pie "Other", time grouping, gauge and uptime strip, combo charts | 9 properties in `tests/chart-options-p*.test.mjs`. 4 bugs found, all fixed |
| [`layout-templates`](.kiro/specs/layout-templates/) | **Retroactive.** Export a layout as `.template.json` and import it onto your own sources | 8 properties in `tests/layout-templates-p*.test.mjs`. 8 bugs found, all fixed |
| [`generate-dashboard-tool`](.kiro/specs/generate-dashboard-tool/) | **Retroactive.** The `generate_dashboard` MCP tool and the reason it gives for each widget | 6 properties in `tests/generate-dashboard-tool-p*.test.mjs`. 1 bug found, fixed |
| [`theme-contrast`](.kiro/specs/theme-contrast/) | **Retroactive.** Text, focus ring and chart colours meet contrast limits in light, dark and Kiroween | 5 properties in `tests/theme-contrast-p*.test.mjs`. 2 light-theme colours fixed |
| [`kpi-sparklines-and-reference-lines`](.kiro/specs/kpi-sparklines-and-reference-lines/) | **Retroactive.** KPI sparklines and line-chart reference lines | 6 properties in `tests/kpi-sparklines-and-reference-lines-p*.test.mjs`. 8 bugs found, all fixed |
| [`power-packaging`](.kiro/specs/power-packaging/) | **Retroactive.** The MCP server packaged as a Kiro power: the bundle, the manifests, the tool list and the README | 9 properties in `tests/power-packaging-p*.test.mjs`, plus 13 example tests. No bug in the packaging. 4 problems in the spec and the tests, fixed |
| [`steering-accuracy`](.kiro/specs/steering-accuracy/) | **Retroactive.** Checks the steering files against the repo: paths, commands, hooks, tool names, naming rules | 7 test files, 733 tests, one per steering claim plus file and property checks. 8 of 190 claims were wrong or out of date and were fixed. Drift in the steering, not code bugs |

Property-based testing paid off on the auth spec: one property found an input that crashed the error handler, which the unit tests had missed.

### Steering
Each doc loads only when it's relevant:

| Doc | Inclusion | What it's for |
|---|---|---|
| [`product.md`](.kiro/steering/product.md) | always | Who it's for, the skeleton rule (apps never change `Web/`), what to optimize for |
| [`tech.md`](.kiro/steering/tech.md) | always | The stack and the commands, so Kiro doesn't reach for a framework we aren't using |
| [`structure.md`](.kiro/steering/structure.md) | always | Where things live |
| [`backend.md`](.kiro/steering/backend.md) | `fileMatch` `Web/backend/**`, `mcp/**` | Naming rules (`tmpVar`, `pParam`, PascalCase, Allman), the envelope, owner scoping. Pulls in `schema.sql` with `#[[file:]]` |
| [`frontend.md`](.kiro/steering/frontend.md) | `fileMatch` `Web/frontend/**` | No build step, `h()` instead of `innerHTML`, tokens for colours, three themes. Pulls in the widget registry |
| [`testing.md`](.kiro/steering/testing.md) | `fileMatch` `tests/**`, specs | How property tests are named and tied to a spec |
| [`security.md`](.kiro/steering/security.md) | manual, `#security` | The short list of rules we've been bitten by, plus the full security-review skill |
| [`mcp.md`](.kiro/steering/mcp.md) | manual, `#mcp` | The build → screenshot → fix loop for making boards, and both app templates |

### Hooks
| Hook | Trigger | What it does |
|------|---------|--------------|
| `session-context` | Session start | Gives every new session the branch, recent commits and uncommitted files |
| `guard-tool-use` | Before a tool runs | Blocks force-pushes and hard resets on `main`, broad `rm -rf`, destructive SQL against the shared database, and any read or write of `.env` |
| `syntax-check-on-save` | Saving a `.js` / `.mjs` file | An agent runs `npm run check` and fixes the cause if it fails. Added after a stray quote broke the whole home page and no test loaded that file. It is an agent hook because, in the headless CLI, a failing command hook's output never reached the agent |
| `api-contract-sync` | Saving a route file | Checks the browser code that calls the route still matches its request and response shapes |
| `spec-consistency` | Saving a spec's `requirements.md` | Checks that `design.md` and `tasks.md` still cover every acceptance criterion |
| `verify-after-task` | Finishing a spec task | Runs the syntax check and the full test suite and fixes what broke before the next task |
| `skeleton-boundary-on-save` | Saving a `.js`, `.mjs`, `.html`, `.css` or `.json` file under `Web/`, `APP1/` or `APP2/` | An agent runs `tests/skeleton-boundary.test.mjs` and fixes the cause if it fails. The skeleton rule (apps never change `Web/`, `Web/` never depends on the apps) was only steering text, so a save that broke it passed unnoticed. It is an agent hook for the same reason as `syntax-check-on-save` |
| `property-test-nudge` | Saving one of the 20 files that the property tests import or read: `generator.js`, `kpi.js`, `table-format.js`, `branding.js`, `view.html`, the backend modules for validators, auth, push ingest, limits, envelope, page meta, views and the static allowlist, `APP2/import/report.mjs` and `APP1/agent/push.mjs` | Asks an agent whether the change altered behaviour a property test covers, runs that property file if so, and writes a new property if the new behaviour has none. `tests/kiro-hooks.test.mjs` checks that every matched file has a property test that uses it. The matchers for this hook and `skeleton-boundary-on-save` accept relative and absolute paths, because the agent sometimes saves with an absolute one |

### Custom agents
- **`security-reviewer`** checks a diff against the rules this codebase depends on: owner-scoped queries, SSRF guards, read-only SQL sources, the response envelope, no `innerHTML` with user data.
- **`frontend-reviewer`** looks for the frontend bugs that have actually hit this project, plus accessibility, theming and branding.
- **`pbt-writer`** writes `fast-check` property tests in the repo's style.
- **`submission-checker`** audits the repo against the Skeleton Crew rules before submission.

They are kiro-cli agent profiles. Each has a `.kiro/agents/<name>.md` (front matter plus the prompt) and a `.json` mirror of that front matter, so `kiro-cli agent list` and `agent validate` see it. `tests/kiro-review.test.mjs` checks that the two match. The profile carries the tool list, the steering files it loads and the permissions. The three reviewers can read the workspace except `.env` files, run `git diff` and `git log`, and write nothing. `pbt-writer` can also run the tests and write only under `tests/`.

`npm run review -- <security|frontend|submission> [git range]` runs a reviewer headless with `kiro-cli chat --v3 --no-interactive --agent <name>` (`tools/kiro-review.mjs`). It passes no trust flags, so the profile's rules decide. It needs kiro-cli installed.

One finding from testing the permissions: kiro-cli matched a shell allow rule against the command with its redirect removed, so `git log -1 > file` passed the `git log *` rule and wrote a file. `.kiro/agents/hooks/read-only-shell.mjs`, a PreToolUse hook on every agent, now blocks `>`, `>>` and `--output`. It is row 14 in [the ledger](docs/KIRO.md#bug--guardrail-ledger).

There's also a [`security-review`](.kiro/skills/security-review/SKILL.md) skill with the project's security checklist, which Kiro loads on its own when a change touches routes, connectors, auth or user input.

### MCP

[`mcp/hibeam-server.mjs`](mcp/hibeam-server.mjs) is an MCP server for HiBeam itself, registered with Kiro in [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json). It logs in as a HiBeam account and gives Kiro tools that work on that account's real data:

| Tools | What Kiro can do |
|-------|------------------|
| `list_sources` `create_source` `upload_source_file` `test_source` `preview_source` `delete_source` | Connect data and check what shape it comes back in |
| `list_dashboards` `get_dashboard` `get_dashboard_definition` `create_dashboard` `update_dashboard` `delete_dashboard` | Build and edit whole boards |
| `generate_dashboard` | Draft a board from sources with the rule-based generator, and get a reason for every field (rate, level, flow, category, id). It's a preview unless you pass `create` |
| `get_dashboard_data` `get_public_dashboard_data` `set_dashboard_visibility` `hibeam_status` | Read what a board is showing right now, and share it |
| `lint_dashboard` | Check a board against the correct-numbers rules using the rows it shows: a summed id, status code or rate, a balance summed over time, a pie with too many slices, a field missing from the rows, overlapping widgets, a line drawn right to left. It reports findings and changes nothing |

Both app boards were made this way: Kiro created and tested the sources, previewed rows to get the real field names, then built the board from the app's template. `screenshot_dashboard` opens the board's `/view` page in headless Chromium, lets the normal client code draw every widget, and returns the PNG plus a list of widgets stuck on an error or empty state. Kiro fixes what reads badly with `update_dashboard`, then runs `lint_dashboard` to check the numbers. The loop is build, look (screenshot), fix, lint. Each board took one prompt and one round of fixes, and its layout lives in the repo as JSON. The same tools work on any dashboard, so you can also ask "what is my CPU board showing right now?"

To set it up, copy `mcp/.env.example` to `mcp/.env` and fill in a HiBeam account (a dedicated one is best), with HiBeam running. Kiro starts the server on its own. With no account set, the server starts a 24-hour demo account instead, if the server you point it at has the demo turned on. `.kiro/settings/mcp.json` auto-approves the 11 tools that only read: `hibeam_status`, `list_sources`, `preview_source`, `test_source`, `list_dashboards`, `get_dashboard`, `get_dashboard_definition`, `get_dashboard_data`, `get_public_dashboard_data`, `screenshot_dashboard` and `lint_dashboard`. Creates, updates, uploads, deletes and visibility changes still wait for your OK. So does `generate_dashboard`: it previews by default, but the same tool saves a board when `create` is true, and approval is per tool, not per argument.

### Power

[`power-hibeam/`](power-hibeam/) packages the same MCP server as a **Kiro power** in the Agent Plugins layout: `plugin.json` with activation keywords ("dashboard", "status page", "kpi"...), an `mcp.json` that starts the server, and a `hibeam-boards` skill holding the build → look → fix → lint loop and the rules that keep numbers right. The `.kiro/` setup only works inside this repo. The power carries the tools into any Kiro workspace, and it only loads when someone asks for a board.

The folder is self-contained. `npm run build:power` bundles the server, the dashboard generator and their packages into `power-hibeam/server.mjs` with esbuild, and `tests/power-bundle.test.mjs` fails if that bundle is stale or reaches outside the folder. The bundled server points at hibeam.somab.dev, and with no account configured it uses a 24-hour demo account, so the tools work as soon as it's installed. Install it from the Powers panel by importing `https://github.com/Samsong1018/HiBeam/tree/main/power-hibeam`. Details are in [`power-hibeam/README.md`](power-hibeam/README.md).

---

## Tech stack

| Layer | What's used |
|-------|-------------|
| Runtime | Node.js 22+, Express 5 |
| Database | MySQL / MariaDB via `mysql2` |
| Frontend | Plain HTML, CSS, ES modules — no build step |
| Charts | Chart.js 4 (CDN) |
| Export | html2canvas-pro 2.6 + jsPDF 4.2 (CDN with SRI, client-side) |
| Validation | `zod` |
| Auth | `bcrypt`, `HttpOnly` session cookies |
| Security | `helmet` (CSP, HSTS), `express-rate-limit`, SSRF protection on source fetches |
| Scraping | `cheerio` |
| Spreadsheets | `exceljs` |
| Tests | Node built-in test runner + `fast-check` for property tests |

---

## Getting started

### Run it locally with Docker

```bash
docker compose up --build
```

Then open <http://localhost:8000/login> and press **Open the demo**. The first start takes a minute. It loads the schema into a MySQL 8 container, starts HiBeam, then seeds a `showcase` account with two public boards: Monthly Money Report (from `APP2/John_Doe_finance.xlsx`) and Homelab Ops (from `APP1`'s template). Three agent containers run in demo mode and push simulated readings into Homelab Ops every 30 seconds. HiBeam's SSRF guard blocks fetching from another container, so they push to `http://localhost:8000` over the app's network instead.

Two things to know:
- The access-log widgets ("Responses by status code" and "Recent requests") stay empty locally, because the access log isn't a push dataset.
- A demo copy of Homelab Ops starts without readings. The demo copies a source's connection details, but not a push source's stored readings or its token. The showcase board itself fills in as the agents push.

Everything is local-only: the app listens on 127.0.0.1, the database isn't published, and the source-encryption key is generated into a volume. Use `HIBEAM_PORT=8080 docker compose up --build` for another port, and `docker compose down -v` to start clean.

We ran `sudo docker compose up --build` on Nov 29 on Ubuntu 24.04 (Docker 29.1.3, Ubuntu's `docker.io` package). MySQL loaded the schema, the seed created the account, three push sources and both public boards, and exited 0. `/login` returned 200, every source returned rows, and both public boards rendered in headless Chromium with no console errors. The two access-log widgets showed "No data connected to this widget yet", as described above.

On Ubuntu's `docker.io` package, install the compose plugin as `docker-compose-v2`. Without it, `docker compose up --build` fails with "unknown flag: --build". On Docker's own packages it is `docker-compose-plugin`. Use `sudo` if your user isn't in the `docker` group.

The manual setup follows.

### 1. Install

```bash
npm install
```

Requires **Node 22 or newer**. The MCP server's `screenshot_dashboard` tool also needs a headless browser, once: `npx playwright install --only-shell chromium`. Everything else runs without it.

### 2. Configure

Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

| Variable | Required | Notes |
|----------|----------|-------|
| `DB_HOST` | ✓ | `127.0.0.1` for a local database |
| `DB_PORT` | | Defaults to `3306` |
| `DB_USER` | ✓ | |
| `DB_PASSWORD` | ✓ | Can be empty string, but must be set |
| `DB_NAME` | ✓ | |
| `SOURCE_KEY_SECRET` | ✓ | 32 random bytes, base64 — encrypts stored source credentials. Generate with: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_BASE_URL` | | Public base URL, e.g. `http://localhost:8000`. Used for password-reset and email-confirm links and for the absolute URLs in link-preview (Open Graph) tags |
| `RESEND_API_KEY` | | [Resend](https://resend.com) key for password-reset, email-confirm and security-notice mail. Leave empty and the links are printed to the server console instead |
| `MAIL_FROM` | | Sender, on a domain verified in Resend. Defaults to `HiBeam <hibeam@somab.dev>` |
| `DEMO_SEED_USER` | | Username of the showcase account. Its public boards (and the sources they read) are copied into each one-click demo account. Leave empty to turn the demo off |
| `PORT` | | Defaults to `8000` |
| `TRUST_PROXY` | | Set when behind a reverse proxy so rate limits see real client IPs. A hop count (`1`) or `loopback` |
| `NODE_ENV` | | Set to `production` when serving over HTTPS: enables `Secure` cookies and HSTS |

The server refuses to start and names any missing required variable.

### 3. Database

Any MySQL 8 or MariaDB 10.6+ database works. To run one locally with Docker:

```bash
docker run -d --name hibeam-db -p 3306:3306 \
  -e MYSQL_ROOT_PASSWORD=hibeam -e MYSQL_DATABASE=hibeam mysql:8
```

Then set `DB_HOST=127.0.0.1`, `DB_USER=root`, `DB_PASSWORD=hibeam`, `DB_NAME=hibeam` in `.env`.

**New database** — load the full schema once:

```bash
mysql -h 127.0.0.1 -u <user> -p <database> < Web/backend/db/schema.sql
```

(If your database is on another machine and only reachable over SSH, forward it with `ssh -N -L 3306:127.0.0.1:3306 <user>@<db-host>` and keep that running.)

**Existing database** — run any migrations you haven't applied yet, in order:

```bash
mysql -h 127.0.0.1 -u <user> -p <database> < Web/backend/db/migrations/001_dashboard_visibility.sql
mysql -h 127.0.0.1 -u <user> -p <database> < Web/backend/db/migrations/002_source_files.sql
mysql -h 127.0.0.1 -u <user> -p <database> < Web/backend/db/migrations/003_push_sources.sql
```

| Migration | Adds | Needed for |
|-----------|------|------------|
| `001_dashboard_visibility.sql` | `dashboards.is_public` | Public / private sharing |
| `002_source_files.sql` | `sources.file_data` | Spreadsheet uploads |
| `003_push_sources.sql` | `sources.push_token_hash`, `push_data`, `push_received_at` | Push sources |

To check whether a migration has already been applied:

```sql
SHOW COLUMNS FROM dashboards LIKE 'is_public';
SHOW COLUMNS FROM sources LIKE 'file_data';
SHOW COLUMNS FROM sources LIKE 'push_token_hash';
```

A row in the result means it's applied. Running a migration twice fails with "Duplicate column name" — harmless.

### 4. Run

```bash
npm run serve
```

Open <http://localhost:8000>.

> Without `RESEND_API_KEY`, password-reset and email-confirm links are printed to the server console instead of being emailed.

### 5. Test

```bash
npm test
```

Tests don't need a database. They use in-memory fakes. `npm test` runs 1724 tests. 324 `fc.assert` property checks sit in 143 of the 193 test files. 15 test files read APP1 code or its template, including one that runs its simulated log through HiBeam's real nginx parser, and the APP2 import tests run against the real sample workbook.

---

## Project structure

```
Web/
  backend/
    server.js              Express app and route mounting
    api.js                 Fetch client served to the browser at /backend/api.js
    db/
      schema.sql           Full schema for a new database
      migrations/          One-off changes for existing databases
    lib/
      routes/              auth · account · sources · dashboards · public-dashboards
      repos/               SQL queries, every one scoped to the owner's id
      connectors/          The source-type registry (index.js), one type-<name>.js per type, and the parsers
      source-connector.js  Fetches source data with SSRF protection
      validators.js        Input validation (zod)
  frontend/
    index.html
    pages/                 login · home · edit · view · account
    scripts/
      editor/              Dashboard editor modules (pure ones like quiet.js and template.js are unit-tested)
      view/                Read-only viewer (including export.js)
      home/                Dashboards page: import a layout
    style/
mcp/
  hibeam-server.mjs        MCP server that lets Kiro read and build sources and dashboards
power-hibeam/              The MCP server bundled as a self-contained Kiro power, with its skill
sdk/                       The shared HiBeam REST client the apps import (hibeam-client.mjs)
tools/build-power.mjs      Rebuilds power-hibeam/server.mjs (npm run build:power)
tools/kiro-review.mjs      Runs a review agent headless (npm run review)
PRIVACY.md                 Privacy policy for the hosted site and the power
tests/                     node:test suites
.kiro/                     Specs, steering, hooks, agents, a skill, and the MCP config
APP1/                      Homelab Ops: metrics agent, deploy configs, setup script, dashboard template
APP2/                      Monthly Money Report: sample workbook, dashboard template, import/ (monthly pipeline)
docs/KIRO.md               How Kiro was used: the bug → guardrail ledger, IDE vs CLI
docs/screenshots/          Images used in this README
```

---

## API

All responses follow the same envelope: `{ "success": true, "data": … }` or `{ "success": false, "error": "…" }`.

| Area | Routes | Auth |
|------|--------|------|
| Auth | `POST /api/auth/signup` `/login` `/logout` `/forgot-password` `/reset-password` | — |
| Account | `GET/DELETE /api/account` · `PATCH /profile` `/preferences` · `PUT/GET/DELETE /avatar` · `POST /password` `/email` `/sessions/revoke-all` | session |
| Email confirm | `GET /api/account/email/confirm?token=` | token |
| Sources | `GET/POST /api/sources` · `DELETE /:id` · `POST /:id/test` · `GET /:id/preview` · `PUT /:id/file` · `POST /:id/token` (push sources: a new token) | session |
| Ingest | `POST /api/ingest/:sourceId` with `Authorization: Bearer <token>` and `{ "rows": [...] }` | push token |
| Dashboards | `GET/POST /api/dashboards` · `GET/PATCH/DELETE /:id` · `PATCH /:id/visibility` · `GET /:id/data` | session |
| Public dashboards | `GET /api/public/dashboards/:id` · `GET /:id/data` | — |
| Demo | `GET /api/demo` (showcase boards) · `POST /api/demo` (start a demo account) | — |

---

## Security notes

- Passwords are hashed with bcrypt. After 5 failed logins within 15 minutes the account is locked for a cooldown period.
- Sessions are `HttpOnly`, `SameSite=Lax` cookies. `Secure` is set in production.
- Every dashboard and source query is scoped to its owner — a foreign id returns 404, never 403, so IDs can't be enumerated.
- Source credentials are encrypted at rest with `SOURCE_KEY_SECRET` and are never sent back to the browser.
- Source fetches block private and internal addresses and pin the connection to the resolved IP, so a source URL can't be redirected to the server's internal network (SSRF protection).
- SQL sources run in a read-only transaction with a timeout and a 100-row cap.
- Log sources accept a URL, never a file path on the server.
- Push sources authenticate with a random 256-bit token sent in a header. Only its SHA-256 hash is stored, it's compared in constant time, and it's shown once. A push is capped at 256 KB, 100 rows and 50 columns, replaces the previous one, and is rate-limited per source (12 a minute, spent only by callers who hold the token) and per IP for failed tokens (30 a minute; an address over that gets a `429` before any database lookup, valid token or not, until the minute is up). Every failure to authenticate is the same `401`, and the token is checked before the body is read. A push source never makes a request, so it has no SSRF surface.
- Public dashboards only send the columns their widgets actually display. A table set to show all columns exposes all of them.
- Demo accounts use a reserved `.invalid` email and a password hash that can never match, so nobody can log in to one, change its password or email, or send mail through it. They're capped at 200 at a time and deleted with everything they own 24 hours after they're made. At the cap, a new demo replaces the oldest one that's at least an hour old, so filling the cap can't lock other visitors out.
- Rate limits (per IP unless noted): login 30 / 15 min; signup, demo start, forgot-password and reset-password 10 / 15 min combined; source test/preview and dashboard data 120 / min per user; public dashboards 120 / min. Over the limit returns 429.
- Security headers via `helmet`, including a CSP that permits scripts only from the app origin and jsDelivr.
- Expired sessions, used or expired tokens, and old login-attempt records are pruned at startup and then every hour.

---

## Built during the hackathon

The first commit is `ec5eb74` on 2026-11-04, inside the Oct 30 to Dec 4 submission period. Everything in the repo was written after that. We didn't write the following.

- **npm dependencies** (`package.json`): `@modelcontextprotocol/sdk`, `bcrypt`, `cheerio`, `dotenv`, `exceljs`, `express`, `express-rate-limit`, `helmet`, `mysql2`, `zod`. Dev: `esbuild`, `fast-check`. Optional: `playwright`.
- **Browser libraries from jsDelivr** (pinned versions): Chart.js 4.5.1 and gridstack 12.6.0 (editor and viewer), html2canvas-pro 2.6.4 and jsPDF 4.2.1 (viewer, for export).
- **Fonts from Google Fonts:** Fraunces, Work Sans and JetBrains Mono, under the SIL Open Font License.
- **Sample data:** `APP2/John_Doe_finance.xlsx` is invented. John Doe isn't a real person and the numbers aren't real.

---

## Privacy and support

- [Privacy Policy](PRIVACY.md): what the hosted site and the Kiro power store and send.
- Bugs and questions: [github.com/Samsong1018/HiBeam/issues](https://github.com/Samsong1018/HiBeam/issues).

---

## Team

Aesop · Alex · Amos

[![M8ven Score](https://m8ven.ai/badge/mcp/samsong1018-hibeam-msk9u3?v=5ad6c135c6bb1d1dfc9649fc2673e3f3)](https://m8ven.ai/mcp/samsong1018-hibeam-msk9u3?s=readme)
