# Web/: the HiBeam skeleton

`Web/` is a self-hosted dashboard builder: Express 5 and MySQL on the backend, plain HTML, CSS and ES modules on the frontend, no build step. You connect a data source, put widgets on a grid, and share the board as a link or a PNG/PDF.

It knows nothing about the apps built on it. `tests/skeleton-boundary.test.mjs` fails if `Web/` imports from `APP1/` or `APP2/`, if it names them in code, or if an app imports from `Web/`. Apps talk to HiBeam over its HTTP API.

## Fork this skeleton

Run it with `npm run serve` (needs `.env`, see `.env.example`). Check it with `npm run check && npm test`.

### Extension points

| To add | Touch these files |
|---|---|
| A source type | `backend/lib/connectors/type-<name>.js` (a descriptor with a handler) and one `Register` line in `backend/lib/connectors/index.js`. `source-connector.js` and `validators.js` read that registry. Still by hand: `frontend/scripts/editor/source-types.js` (its form fields), the `RICH_TYPES` rank in `frontend/scripts/editor/generator.js`, and `SOURCE_TYPES` in `mcp/hibeam-server.mjs`. `tests/source-registry.test.mjs` fails if one is missing. Handlers fetch through the helpers in `source-connector.js`, where the SSRF guard is. |
| A widget | `frontend/scripts/editor/widget-types.js` (size, bindings, defaults), `frontend/scripts/editor/widget-render.js` (draw it). The viewer imports the same two files, so it shows up in `/view/:id` too. |
| A board template | A `dashboard.template.json`: a normal dashboard definition whose binding `sourceId`s are placeholders like `{{metrics}}`. Import it from the Dashboards page (`frontend/scripts/home/import.js`, mapping in `frontend/scripts/editor/template.js`). No skeleton file changes. |
| Automation | The REST API under `/api/` (mounted in `backend/server.js`; handlers in `backend/lib/routes/`). Log in at `/api/auth/login`, keep the `sid` cookie. Push sources take a bearer token at `/api/ingest/:id` (`routes/ingest.js`). |
| Kiro tooling | `mcp/hibeam-server.mjs` is the MCP server over the same API. `npm run build:power` bundles it into `power-hibeam/server.mjs`. |

A new route needs an owner-scoped repo function in `backend/lib/repos/`. Every query there takes the owner id.

### Core and optional

Core, keep it: `server.js`, `db.js`, `config.js`, `envelope.js`, `security.js`, `session.js`, `require-session.js`, `source-connector.js`, `connectors/`, `validators.js`, `routes/sources.js`, `routes/dashboards.js`, `routes/public-dashboards.js`, `routes/ingest.js`, the editor and viewer scripts, and `db/schema.sql`.

Optional, a fork can drop these:

- **Demo accounts.** `routes/demo.js`, `lib/demo.js`, `repos/demo.js`, `frontend/scripts/demo.js`, and the "Try the demo" block in `pages/login.html`. Remove the `/api/demo` mount in `server.js`. The demo is already off unless `DEMO_SEED_USER` is set. `maintenance.js` also prunes demo accounts (`DEMO_PRUNE_QUERIES`), so drop that part with it.
- **Mailer.** `lib/mailer.js` sends password reset and email confirm mail through Resend. `routes/auth.js` and `routes/account.js` create it by default and take a `mailer` dependency. Replace it with your own object that has the same methods, or drop the forgot-password and email-change flows.
- **Account management.** `routes/account.js`, `pages/account.html`, `frontend/scripts/accounts.js`, `lib/image.js` (avatars), the `/api/account` mounts in `server.js`, and the `email_tokens` table (`repos/tokens.js`). Sign-up and login live in `routes/auth.js` and stay.
- **Maintenance.** `lib/maintenance.js` deletes expired sessions, tokens and login attempts hourly. One call in `Start()` in `server.js` starts it. You can drop it, but those tables then grow without limit.

## Your first app

1. Make a folder next to `APP1/` and `APP2/`, for example `APP3/`. Don't edit `Web/`. If the app needs something the skeleton can't do, add it to `Web/` as a general feature first.
2. Build a board in HiBeam and save its template from the viewer (`toTemplate` in `editor/template.js`), or write `APP3/dashboard.template.json` by hand. Use `{{name}}` placeholders for its sources.
3. Write a script that logs in over the REST API, creates the sources, and imports or creates the board. Import the shared client, `sdk/hibeam-client.mjs` (login, keeps the `sid` cookie, retries once on 401). Don't copy it. It reads `HIBEAM_BASE_URL`, `HIBEAM_USERNAME` and `HIBEAM_PASSWORD`.
4. Add an npm script in `package.json`, and a short README for the app.
5. Run `npm test`. The boundary test fails if the app reaches into `Web/`.

Worked examples:

- `APP1/` (Homelab Ops): a metrics agent that pushes to `/api/ingest/:id`, a setup script that creates the push source and the board (`APP1/setup/`), and `dashboard.template.json`.
- `APP2/` (Monthly Money Report): a workbook, `dashboard.template.json`, `import/monthly-import.mjs` that updates the board each month, and `import/report-command.mjs` that turns it into a PDF.
