# Design Document: Branded Public View

## Overview

`branding` is a new optional field on the dashboard definition, next to `theme`. The server validates it on save and, for public boards, writes the title and favicon into the page head. The view page decides what chrome to show from one pure function, so the security properties can be tested without a DOM.

Decisions and why:

| Decision | Choice | Reason |
|---|---|---|
| Where it is stored | Inside `definition` JSON | Same as `theme`. No migration. Travels with templates and MCP. |
| Logo types | `https:` URL or raster `data:` URI | Matches the request. SVG data URIs are left out to avoid a whole class of questions about embedded content. |
| CSP | Add `https:` to `img-src` on `/view/*` and `/edit/*` only | A per-origin CSP would break the owner preview of a not-yet-public board, since the server only looks up public boards for page meta. Limiting the widening to two page families keeps the rest of the app as strict as today. |
| Who sees chrome | Server marks the page, client confirms the owner | No flash of HiBeam for visitors. The owner check is the existing owner API call. |
| Chrome removal | Remove nodes for non-owners | "Never shows edit controls" holds even if CSS fails to load. |
| Preview | `?preview=branded` in the URL | No server state, no new endpoint. A visitor who uses it gains nothing. |

## Data shape

```json
"branding": { "enabled": true, "title": "crypt-01 status", "logoUrl": "https://example.com/logo.png" }
```

## Backend

### `lib/validators.js`
- `LOGO_URL_MAX = 2048`, `LOGO_DATA_MAX = 65536`.
- `IsValidLogoUrl(pValue)` (PascalCase, pure, exported for tests and the render-time re-check):
  - `data:` branch: regex `^data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$` and length cap.
  - `https:` branch: length cap, no `[\s\u0000-\u001f\u007f]`, `new URL()` parses, `protocol === 'https:'`, non-empty `hostname`, empty `username` and `password`.
- `brandingSchema = z.object({ enabled: z.boolean(), title: z.string().trim().min(1).max(80).optional(), logoUrl: z.string().refine(IsValidLogoUrl, ...).optional() }).strict()`.
- `dashboardSchema` gets `branding: brandingSchema.optional()`. The error path is `branding.logoUrl`, which the existing issue-to-field mapping already turns into a field-level message.
- The zod refine message is fixed text. It does not echo the input.

### `lib/security.js`
`imgSrc` stays as is. A small `ImgSrcFor(pReq)` is added to the `imgSrc` directive as a function value (helmet supports `(req, res) => string` entries): it returns `'https:'` when `req.path` starts with `/view/` or `/edit/`, otherwise an empty token that helmet drops. An example test reads the header on three paths. If helmet cannot drop the empty token cleanly, `server.js` instead mounts a tiny middleware on `/view/` and `/edit/` that rewrites the header after helmet. Either way the behaviour in Requirement 3 is what the test checks.

### `lib/page-meta.js`
`publicBoardMeta` already returns the public board's name. It also returns `branding` (only when `enabled`, and only `title` and a `logoUrl` that passes `IsValidLogoUrl`). `buildMeta` then:
- uses the branding title for `<title>`, `og:title`, `twitter:title`, and `og:site_name`/`application-name` instead of `HiBeam`;
- writes `<link rel="icon" href="…">` with `escapeHtml(logoUrl)` in place of the default icon links;
- uses `A live status page.` for the description;
- marks the body: the page's `<body class="page-view">` becomes `<body class="page-view is-branded">`. This is done with a second marker `<!--#body-class-->` inside the class attribute in `view.html`, replaced with `is-branded` or an empty string.
For a board without branding, the output is byte-identical to today (Property 2).

Private or missing boards still get the generic tags, so nothing about a private id leaks.

### Routes
No new route. `PATCH /api/dashboards/:id` and `POST /api/dashboards` already run `validateDashboardDefinition`. The public GET returns the saved definition, which includes `branding`; there is nothing secret in it.

## Frontend

### `scripts/view/branding.js` (pure, no DOM)
```js
brandingMode({ branding, isOwner, preview })
// -> { branded: boolean, showChrome: boolean, showControls: boolean,
//      title: string|null, logoUrl: string|null, showPreviewBar: boolean, showPreviewToggle: boolean }
```
Rules:
- `enabled = branding?.enabled === true`
- `branded = enabled && (!isOwner || preview)`
- `showChrome = showControls = !branded`
- `showPreviewToggle = isOwner && enabled && !preview`
- `showPreviewBar = isOwner && enabled && preview`
- A non-owner can never get `showControls`, `showPreviewBar` or `showPreviewToggle` true, whatever `preview` is.
- `logoUrl` passes through `isValidLogoUrl` (an ES-module copy of the same rule, tested against the same fixtures as the server one) and becomes `null` when it fails. This is defence in depth only.

### `scripts/view/main.js`
After the load step knows `isOwner`:
1. `mode = brandingMode({ branding: dash.branding, isOwner, preview: params.get('preview') === 'branded' })`.
2. If `mode.branded`: remove `.site-header`, `.site-footer`, `.view-back`, `.eyebrow`, `#visibility-pill`, `#share-btn`, `#export-btn`, `#edit-link` and the share dialog from the DOM; set `document.title = mode.title`; build the logo with `h('img', { class: 'brand-logo', src, alt, referrerpolicy: 'no-referrer' })` next to the title; swap the favicon `<link>` by creating a new element and setting `.href`.
3. If not branded: remove the `is-branded` body class the server may have set, so an owner or a mismatch never sits on a hidden page.
4. Owner preview toggle and the preview bar are built with `h()` and navigate by changing the query string.
The `showFatal` path still uses the default title.

`referrerpolicy="no-referrer"` keeps the board URL from reaching the logo host.

### `scripts/editor`
- `model.js`: `setBranding(dash, patch)` (pure). It keeps `title` and `logoUrl` when `enabled` goes false (6.4), drops keys that are empty strings, and removes `branding` only when nothing was ever set. `normalizeDashboard` runs the value through it so a loaded definition is always well-formed.
- The settings panel adds the switch and two inputs, and shows the server's field message for `branding.logoUrl`.
- `template.js` copies `branding` in `toTemplate` and accepts it in import.

### Styles
`style.css` and `view.css`: `.is-branded .site-header, .is-branded .site-footer { display: none }` as a first-paint guard, `.brand-logo` sizing, `.preview-bar`. All colours use tokens, and the new bits are checked in light, dark and Kiroween. No `[hidden]` overrides (the project has been bitten by that).

## MCP and power
`BuildDefinition` and the zod input shape in `mcp/hibeam-server.mjs` get an optional `branding` object with the same limits. `power-hibeam` skill text gets one line about it. The server stays the authority: the MCP schema is only a convenience.

## APP1
`APP1/dashboard.template.json` adds the `branding` block. `APP1/setup/plan.mjs` already sends the template body to create; Task 8 confirms `branding` is passed through.

## Properties

1. **No controls for non-owners.** For all `branding`, `preview`, with `isOwner = false`: `showControls`, `showPreviewBar`, `showPreviewToggle` are false. Tested on `brandingMode`, plus an example test on the DOM that the removed ids are absent.
2. **Off means unchanged.** For all definitions without an enabled `branding`: `brandingMode` is unbranded for every `isOwner`/`preview`; `buildMeta` output equals the pre-feature output (a stored snapshot from the current code); `validateDashboardDefinition` returns the input unchanged.
3. **Bad logo rejected on save.** For all strings: `validateDashboardDefinition` accepts iff `IsValidLogoUrl` accepts, and `IsValidLogoUrl` matches a reference implementation built from the rules in Requirement 2.1. Generators include `javascript:`, `http:`, `//host`, `data:text/html`, `data:image/svg+xml`, credentials in the URL, spaces and control characters, and over-length values.

## Security notes (for the review)
- No outbound fetch by the server (rule 2 does not apply).
- No new route or query (rules 1, 7 unchanged). The public lookup keeps its per-IP limiter.
- The logo is attacker-controllable content (an owner's own value, shown to the public). It only ever reaches `img.src`, a `<link>` `href` through `.href` or `escapeHtml`, and `alt`/`title` through `textContent` or attributes.
- A tracking-pixel style logo is possible on a board the owner controls. The visitor's IP goes to that host. This is disclosed in the settings panel and `PRIVACY.md`.
- `?preview=branded` is cosmetic and grants nothing.

## Testing
Property tests: `tests/branded-public-view-p1-no-controls.test.mjs`, `-p2-off-unchanged.test.mjs`, `-p3-logo-validation.test.mjs`. Example tests: CSP header on `/view/x`, `/edit/x`, `/api/...`, `/login`; page-meta output for a branded public board; a scan that no file in the spec's touched `Web/` files contains `APP1`, `Homelab` or `crypt-01`; the APP1 template validates and has the branding.
