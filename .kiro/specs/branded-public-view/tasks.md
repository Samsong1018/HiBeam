# Implementation Plan: Branded Public View

## Code style note
Backend and MCP code use the backend style: `tmp` locals, `p` parameters, PascalCase functions, Allman braces. Frontend files use normal camelCase and K&R braces. Nothing in `Web/` may mention APP1.

## Tasks

- [x] 1. Validation
  - [x] 1.1 Add `IsValidLogoUrl` and `brandingSchema` to `lib/validators.js`; add `branding` to `dashboardSchema`
    - _Requirements: 1.1, 1.3, 2.1, 2.2, 2.3_
  - [x]* 1.2 Property test: logo validation matches the rule, both ways
    - **Property 3** · **Validates: Requirements 2.1, 2.2, 8.3** · `tests/branded-public-view-p3-logo-validation.test.mjs`
  - [x]* 1.3 Example tests: 400 with a field message under `branding.logoUrl` on create and on update; unknown key inside `branding` rejected; whitespace-only title rejected
    - _Requirements: 1.1, 1.3, 2.2_

- [x] 2. CSP
  - [x] 2.1 Allow `https:` images on `/view/*` and `/edit/*` only in `lib/security.js`
    - _Requirements: 3.1, 3.2, 3.3_
  - [x]* 2.2 Example test: the `img-src` header on `/view/x`, `/edit/x`, `/login` and an API path; `script-src`, `connect-src`, `frame-src` unchanged
    - _Requirements: 3.1–3.3_

- [x] 3. Server-rendered head
  - [x] 3.1 `publicBoardMeta` returns the validated branding; `buildMeta` writes title (falling back to the board name when `branding.title` is absent), og/twitter title, site name, application-name, favicon (`escapeHtml`) and description; `view.html` gets the body-class marker
    - _Requirements: 1.4, 4.2, 4.3, 4.4, 4.7_
  - [x]* 3.2 Property test: a board without enabled branding produces exactly today's output (snapshot taken from the current code before the change)
    - **Property 2** · **Validates: Requirements 1.2, 8.2** · `tests/branded-public-view-p2-off-unchanged.test.mjs`
  - [x]* 3.3 Example tests: branded public board (title, og/twitter title, og:site_name, application-name, description "A live status page."); branding enabled with no `title` uses the board name (1.4); private or missing board stays generic; a hostile title and a quote in the logo URL are escaped
    - _Requirements: 1.4, 4.2, 4.4, 4.8_

- [x] 4. Pure view logic
  - [x] 4.1 `scripts/view/branding.js`: `brandingMode` and `isValidLogoUrl`
    - _Requirements: 4.1, 5.1, 5.2, 5.4, 5.5_
  - [x]* 4.2 Property test: a non-owner never gets controls, the preview bar or the toggle
    - **Property 1** · **Validates: Requirements 4.1, 5.4, 8.1** · `tests/branded-public-view-p1-no-controls.test.mjs`
  - [x]* 4.3 Unit test: the client logo check agrees with the server's `IsValidLogoUrl` on a shared fixture list
    - _Requirements: 2.1, 2.5_

- [x] 5. View page
  - [x] 5.1 Apply the mode in `scripts/view/main.js`: remove chrome nodes, title, logo `<img>` built with `h()`, favicon swap, owner toggle and preview bar
    - _Requirements: 4.1–4.6, 5.1–5.3_
  - [x] 5.2 Styles in `style.css` / `view.css`, checked in light, dark and Kiroween
    - _Requirements: 4.5, 4.7_

- [x] 6. Editor
  - [x] 6.1 `setBranding` in `model.js`, normalise on load, `template.js` export and import
    - _Requirements: 1.6, 6.4_
  - [x] 6.2 Settings panel: switch, title, logo URL, field error, privacy note, thumbnail after save
    - _Requirements: 2.6, 6.1–6.3_
  - [x]* 6.3 Unit tests for `setBranding` and the template round trip
    - _Requirements: 1.6, 6.4_

- [x] 7. MCP and power
  - [x] 7.1 Add `branding` to the zod input and `BuildDefinition` in `mcp/hibeam-server.mjs`; one line in the `power-hibeam` skill
    - _Requirements: 1.6_

- [x] 8. APP1
  - [x] 8.1 Add `"branding": { "enabled": true, "title": "crypt-01 status" }` to `APP1/dashboard.template.json` (theme stays `kiroween`)
    - _Requirements: 7.2_
  - [x] 8.2 Confirm `APP1/setup/plan.mjs` and the import path pass `branding` through; add the README section
    - _Requirements: 7.3, 7.4_
  - [x]* 8.3 Test: the APP1 template passes `validateDashboardDefinition` and has the branding; no file touched under `Web/` contains `APP1`, `Homelab` or `crypt-01`
    - _Requirements: 7.1, 7.2_

- [x] 9. Docs
  - [x] 9.1 `README.md`: what the branded view is and how to preview it. `PRIVACY.md`: the logo host sees visitors' IPs
    - _Requirements: 2.6_

- [x] 10. Checkpoint: `npm run check && npm test` pass

- [x] 11. Review before done
  - [x] 11.1 Run the `security-reviewer` agent on the diff and fix its Critical and High findings
    - _Requirements: 8.4_

- [x] 12. Fix: `applyBranding` was never called
  - [x] 12.1 Call `applyBranding` from `boot()` in `view/main.js` after `createSharing` and `WireExportButton`, with a `previewHref(on)` that adds or removes `?preview=branded`
    - _Requirements: 4.1, 4.2, 4.3, 5.2, 5.3, 5.4_
  - [x]* 12.2 Boot test in `tests/branded-public-view-boot.test.mjs`: loads `view/main.js` in a fake DOM; signed out and branded removes the controls and sets `document.title`; branding off is unchanged; the owner's preview link and exit link carry the right URL
    - _Requirements: 4.1, 4.2, 5.2, 5.3_
