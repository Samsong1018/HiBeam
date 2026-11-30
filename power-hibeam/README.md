# HiBeam Kiro power

Build, check and share live dashboards from Kiro, using data in awkward places: spreadsheets, log files, Prometheus, SQL, JSON/REST APIs and scraped pages.

A lot of useful data never makes it onto a dashboard: a budget in a spreadsheet, an nginx access log, a Prometheus endpoint on a homelab box, a JSON API with no UI. Getting a readable board out of it usually means setting up Grafana or Metabase, writing queries, and placing every chart by hand. This power gives Kiro 19 [HiBeam](https://hibeam.somab.dev) tools for that whole job. It connects a source, reads the real rows, drafts a board with HiBeam's rule-based generator, then screenshots the board so the agent can see what reads badly and fix it, and lints it against the correct-numbers rules. When it's done, the agent can share a public link.

It activates when you ask for a dashboard, status page, KPI board or similar, so it takes up no context until then.

## Install

In Kiro, open the **Powers** panel, choose **Add Custom Power**, then **Import power from GitHub**, and paste:

```
https://github.com/Samsong1018/HiBeam/tree/main/power-hibeam
```

The folder is self-contained. `server.mjs` is the MCP server already bundled with everything it needs, so there's no clone and no `npm install`. You need Node.js 20 or newer.

Then ask for something, like "make me a status page from the server metrics source". To try it without data of your own, ask "what dashboards do I have?".

### Account

With nothing configured, the tools use a **24-hour demo account** on hibeam.somab.dev. It comes with sample sources (spreadsheets, a web access log, server metrics) and two example boards. Everything in it is deleted after a day.

To use your own account, [sign up](https://hibeam.somab.dev/login) and create `~/.config/hibeam/mcp.env`:

```
HIBEAM_USERNAME=your-username
HIBEAM_PASSWORD=your-password
```

Environment variables with the same names also work and take precedence. To use your own HiBeam server, also set `HIBEAM_BASE_URL` (for example `http://localhost:8000`). A dedicated account for the agent is a good idea.

### Screenshots (optional)

`screenshot_dashboard` renders a board in headless Chromium so the agent can check its own work. It needs Playwright, installed once:

```
npm install -g playwright && npx playwright install --only-shell chromium
```

Every other tool works without it. If it's missing, the tool says what to run.

## What's in the folder

| File | What it is |
|---|---|
| `plugin.json` | The manifest: name, description, and the keywords that activate the power |
| `mcp.json` | Starts the `hibeam` MCP server over stdio |
| `server.mjs` | The MCP server, bundled. Generated from [`mcp/hibeam-server.mjs`](../mcp/hibeam-server.mjs) by `npm run build:power`. Don't edit it by hand. |
| `skills/hibeam-boards/SKILL.md` | The build, look, fix loop, the rules that keep the numbers right, and the widget settings worth knowing |
| `icon.svg`, `icon.png` | The logo |

## Tools

Sources: `list_sources`, `create_source`, `test_source`, `preview_source`, `upload_source_file`, `delete_source`.
Dashboards: `list_dashboards`, `get_dashboard`, `get_dashboard_definition`, `get_dashboard_data`, `create_dashboard`, `update_dashboard`, `generate_dashboard`, `delete_dashboard`, `set_dashboard_visibility`, `get_public_dashboard_data`, `screenshot_dashboard`, `lint_dashboard`.
Other: `hibeam_status` shows the server and account in use.

## Privacy

The power runs on your machine and talks only to the HiBeam server it's pointed at. See the [Privacy Policy](https://github.com/Samsong1018/HiBeam/blob/main/PRIVACY.md).

## Support

Report bugs or ask questions at [github.com/Samsong1018/HiBeam/issues](https://github.com/Samsong1018/HiBeam/issues).

## License

[MIT](../LICENSE)
