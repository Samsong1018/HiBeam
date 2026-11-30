# Requirements Document

## Introduction

A public HiBeam board currently looks like a HiBeam page: the HiBeam header and footer, a Share / Export / Edit row, and a "· HiBeam" suffix in the tab title. That is fine for sharing a chart, but a board used as a status page should look like its own product.

This feature adds a per-board **branded public view**. When the owner turns it on and the board is public, `/view/<id>` drops the HiBeam chrome and the action buttons, uses the board's own page title, and can show a logo and favicon from a URL. The board keeps its theme. The signed-in owner still sees the normal page, with a toggle to preview what visitors see.

It is a general skeleton feature in `Web/`. Any board can use it. `Web/` does not mention APP1. APP1 turns it on from its template.

Out of scope: custom domains, custom CSS or colours, uploading a logo file (only a URL or a data URI), removing the "built with HiBeam" text from link-preview descriptions beyond what Requirement 4 says, and branding for private boards (they are only seen by their owner).

## Glossary

- **Branding**: an optional object on a dashboard definition: `{ enabled, title?, logoUrl? }`.
- **Branded view**: `/view/<id>` rendered for a visitor when the board is public and `branding.enabled` is true.
- **Chrome**: the HiBeam site header and footer, the back arrow, the "Dashboard" eyebrow, the Private/Public pill, and the Share, Export and Edit controls.
- **Logo URL**: a string that is either an `https:` URL or a `data:image/` URI of a raster type. It is used both as the page logo and as the favicon.
- **Owner**: the signed-in user who owns the board.
- **Preview**: the owner looking at the branded view of their own board on purpose.

## Requirements

### Requirement 1: Branding is part of the board definition

**User Story:** As a board owner, I want to set a branded view in the editor and have it saved with the board, so it travels with templates and the MCP server.

#### Acceptance Criteria
1.1 THE dashboard definition SHALL accept an optional `branding` object with `enabled` (boolean, required), `title` (string, 1 to 80 characters, optional) and `logoUrl` (string, optional). Unknown keys inside `branding` SHALL be rejected, as the rest of the definition is `.strict()`.
1.2 A definition without `branding`, or with `branding.enabled` false, SHALL behave exactly like a definition saved before this feature.
1.3 `branding.title` SHALL be plain text. It SHALL be trimmed, and a title that is empty after trimming SHALL be rejected on save, not silently dropped.
1.4 WHEN `branding.title` is absent THE view SHALL use the board's `name` as the page title.
1.5 THE definition SHALL need no database migration. `branding` lives inside the `definition` JSON like `theme` does.
1.6 THE editor, the layout template export and import, and the MCP `create_dashboard` / `update_dashboard` tools SHALL carry `branding` through unchanged.

### Requirement 2: The logo URL is validated on save

**User Story:** As the owner of the site, I want a bad logo value refused when it is saved, so a visitor's browser never loads something unsafe.

#### Acceptance Criteria
2.1 `logoUrl` SHALL be accepted only when it is one of:
  a) an `https:` URL of at most 2048 characters, with a host, with no username or password, and with no whitespace or control characters; or
  b) a `data:image/png`, `data:image/jpeg`, `data:image/webp` or `data:image/gif` URI with `;base64,` payload, of at most 65536 characters in total.
2.2 THE server SHALL reject `http:`, `javascript:`, `file:`, `blob:`, protocol-relative (`//host/x`), relative paths, `data:image/svg+xml`, and any other `data:` type, with a 400 and a field-level message under `definition.branding.logoUrl`.
2.3 Validation SHALL happen with `zod` in `lib/validators.js`, inside `validateDashboardDefinition`, so every write path (create, update, MCP, import) uses it.
2.4 THE server SHALL NOT fetch the logo URL. The visitor's browser does. Nothing in `source-connector.js` changes.
2.5 AFTER save, no code path SHALL need to reject a logo URL. Rendering reads the saved value as is. (A defensive re-check at render time may drop an unexpected value, but it SHALL NOT be the place a user's input is judged.)
2.6 THE settings panel SHALL tell the owner that visitors' browsers will contact the logo host, and `PRIVACY.md` SHALL say the same.

### Requirement 3: The CSP allows the logo, and only where needed

#### Acceptance Criteria
3.1 `/view/*` and `/edit/*` responses SHALL allow `https:` images in `img-src`, in addition to the current `'self' data: blob:`. This covers the logo on the page and the favicon.
3.2 Every other response SHALL keep today's `img-src` exactly.
3.3 THE CSP SHALL NOT gain `unsafe-inline` for scripts, or any new origin for `script-src`, `connect-src` or `frame-src`.

### Requirement 4: The branded view

**User Story:** As a visitor to a public status page, I want to see the board and nothing about the tool that made it.

#### Acceptance Criteria
4.1 WHEN the board is public AND `branding.enabled` is true AND the viewer is not the owner THE page SHALL NOT contain the site header, the site footer, the back arrow, the visibility pill, or the Share, Export and Edit controls. They SHALL be removed from the DOM, not only hidden.
4.2 THE tab title SHALL be the branding title (or the board name) with no "· HiBeam" suffix. THE `<title>`, `og:title` and `twitter:title` in the HTML sent by the server SHALL carry the same text, so link-preview crawlers that run no JavaScript see it.
  a) IN the same server HTML, `og:site_name` and `application-name` SHALL carry that title instead of "HiBeam", and the link-preview description (`description`, `og:description`, `twitter:description`) SHALL be "A live status page." with no mention of HiBeam.
4.3 WHEN `logoUrl` is set THE page SHALL show it as an `<img>` beside the title, with the title as its `alt` text, and SHALL use it as the favicon. WHEN it is not set THE page SHALL use the default favicon.
4.4 THE logo SHALL be set with DOM property or attribute assignment on elements built with `h()` or `createElement`. No `innerHTML`, `insertAdjacentHTML` or string-built HTML SHALL receive the logo URL on the client. On the server, the favicon `href` written into `<head>` SHALL go through `escapeHtml`.
4.5 THE board's `theme` SHALL apply as it does today.
4.6 THE branded view SHALL still show the "updated" time and the live widgets, and SHALL refresh as before.
4.7 A branded view SHALL be server-marked, so a first paint never flashes the HiBeam chrome to a visitor.
4.8 WHEN the board is not public, a visitor who is not the owner SHALL see what they see today (login redirect or not found). Branding SHALL NOT change that.

### Requirement 5: Owners keep the normal page and can preview

**User Story:** As the owner, I want to keep my controls and check what visitors will see.

#### Acceptance Criteria
5.1 WHEN the signed-in owner opens `/view/<id>` THE page SHALL show the normal chrome and controls, whether or not branding is enabled.
5.2 WHEN `branding.enabled` is true THE owner SHALL see a "Preview branded view" control. Turning it on SHALL render the branded view with the same rules as 4.1 to 4.6. The preview SHALL work on a private board too.
5.3 WHILE previewing THE page SHALL show a small bar with an "Exit preview" button, visible only to the owner, so the owner is never stuck without controls. The bar is not part of the page a visitor receives.
5.4 THE preview state SHALL live in the URL (`?preview=branded`) and nowhere on the server. A non-owner who opens a link with `?preview=branded` SHALL get the same branded view as without it, and SHALL NOT get the bar or any control.
5.5 THE owner SHALL be determined from the owner API response (`GET /api/dashboards/:id`) as today. A `public` payload field or a query parameter SHALL NOT grant owner controls.

### Requirement 6: The editor setting

#### Acceptance Criteria
6.1 THE editor's board settings SHALL have a "Branded public view" switch, a "Page title" field (max 80) and a "Logo or favicon URL" field.
6.2 WHEN the server rejects the logo URL on save THE editor SHALL show the field-level message next to the field and SHALL keep the board unsaved.
6.3 THE field SHALL be built with DOM APIs and SHALL show the logo thumbnail only after a successful save, not while typing.
6.4 Turning the switch off SHALL keep the title and logo values, so they come back when it is turned on again.

### Requirement 7: The skeleton rule and APP1

#### Acceptance Criteria
7.1 NO file under `Web/` SHALL mention APP1, "Homelab", or "crypt-01".
7.2 `APP1/dashboard.template.json` SHALL set `branding` to `{ "enabled": true, "title": "crypt-01 status" }` and keep `"theme": "kiroween"`.
7.3 THE APP1 README SHALL say how to get the status page: share the board, then open the link in a signed-out window, and that the owner can preview from the view page.
7.4 THE APP1 setup script SHALL send `branding` on create. No change to `Web/` is needed for it.

### Requirement 8: Properties and review

#### Acceptance Criteria
8.1 Property 1: for any branding value, any `isOwner` false and any `preview` value, the branded view contains no edit, share or export control.
8.2 Property 2: for any definition with `branding` absent or `enabled` false, the viewer mode is unbranded, the server meta tags are identical to those produced before this feature, and validation returns the definition unchanged.
8.3 Property 3: for any `logoUrl` string, `validateDashboardDefinition` accepts it only if it matches Requirement 2.1, and accepts every string that does.
8.4 BEFORE the last task is marked done, THE `security-reviewer` agent SHALL be run on the diff and its Critical and High findings fixed.
