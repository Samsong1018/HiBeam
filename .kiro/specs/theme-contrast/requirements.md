# Requirements Document

## Retroactive spec

The three themes (light, dark, Kiroween) and their colour tokens were first built with Claude Code, before this spec existed (see `docs/KIRO.md`, "Other AI tools we used"). This spec states what the tokens are meant to do. The tasks are the Kiro work done against it: a contrast checker, property tests, mutation testing, and any token fixes the properties force.

## Introduction

All colour in HiBeam comes from custom properties in `Web/frontend/style/style.css`. Each theme sets its own values. A board has to be readable in every theme, so each text colour has to be legible on the surface it is drawn on, and each dot, chart line and focus ring has to be visible on its card.

This feature does not add a theme or change layout. It states the contrast each token pair must have, checks it with a small pure module, and corrects a token only where a pair fails.

Out of scope: the film grain and gradients of the Kiroween theme, text drawn on `color-mix()` tints, hover and disabled states, and printing.

## Glossary

- **Theme**: `light` (the `:root` values), `dark` (`:root[data-theme="dark"]` over `:root`), `kiroween` (`:root[data-theme="kiroween"]` over `:root`).
- **Pair**: a foreground token drawn on a background token, as the CSS does it, for example `--color-text-muted` on `--color-surface`.
- **Contrast ratio**: the WCAG 2.1 ratio `(L1 + 0.05) / (L2 + 0.05)`, with `L1` the lighter relative luminance.
- **Normal text**: 4.5:1 is needed. **Large text and non-text UI** (dots, chart lines, focus rings): 3:1 is needed.
- **Distance**: the OKLab distance between two colours, times 100. About 2 is the smallest difference a person notices.

## Requirements

### Requirement 1: Reading tokens per theme

**User Story:** As a maintainer, I want the checker to see the same colours a browser would paint, so a passing check means a readable page.

#### Acceptance Criteria
1.1 THE checker SHALL read each theme's tokens from `style.css`, with the theme block overriding `:root` for the tokens it sets.
1.2 THE checker SHALL resolve `var(--x)` and `var(--x, fallback)`, and SHALL fail loudly on a cycle or an undefined token without fallback.
1.3 THE checker SHALL parse hex (3, 4, 6, 8 digits), `rgb()`, `hsl()` and `oklch()`, in comma and space syntax, with an optional alpha. Channels SHALL be rounded to 8 bits as a browser does.
1.4 `oklch()` SHALL be converted to sRGB through OKLab and linear sRGB, clamped to the gamut.
1.5 THE `@media (prefers-color-scheme: dark)` block SHALL set the same values as `:root[data-theme="dark"]`, so a visitor with a dark OS sees the dark theme the toggle gives.

### Requirement 2: The contrast function

**User Story:** As a maintainer, I want a contrast function I can trust, so a failing pair means a real problem.

#### Acceptance Criteria
2.1 THE contrast ratio SHALL be symmetric: swapping foreground and background gives the same number.
2.2 THE contrast ratio SHALL be between 1 and 21, SHALL be 1 for two equal colours, and SHALL be 21 for black on white.
2.3 THE contrast ratio SHALL match published WCAG values: `#777777` on white is 4.48:1, `#767676` on white is 4.54:1.
2.4 THE thresholds SHALL be 4.5 for normal text and 3 for large text and non-text UI.

### Requirement 3: Text on surfaces

**User Story:** As a reader, I want every line of text to be readable in light, dark and Kiroween.

#### Acceptance Criteria
3.1 IN every theme, `--color-text`, `--color-text-muted` and `--color-accent-text` SHALL each have at least 4.5:1 on `--color-bg`, `--color-surface` and `--color-bg-alt`.
3.2 IN every theme, `--color-ok` and `--color-danger` used as small text SHALL have at least 4.5:1 on `--color-surface`, and `--color-danger` SHALL have 4.5:1 on `--color-danger-bg`.
3.3 IN every theme, `--color-warn`, used only as the large KPI value in the warn state, SHALL have at least 3:1 on `--color-surface`.
3.4 IN every theme, button and toast text SHALL have at least 4.5:1 on its fill: `--color-on-accent` on `--color-accent`, `--color-bg` on `--color-accent-text` (primary button hover), `--color-bg` on `--color-danger`, and `--color-bg` on `--color-text` (toast).

### Requirement 4: Dots, lines and focus rings

**User Story:** As a reader, I want status dots, chart lines and the keyboard focus ring to stand out from the page.

#### Acceptance Criteria
4.1 IN every theme, `--color-ok`, `--color-warn` and `--color-danger` SHALL have at least 3:1 on `--color-surface`.
4.2 IN every theme, `--color-accent` (the focus ring) SHALL have at least 3:1 on `--color-bg` and on `--color-surface`.
4.3 IN every theme, each of `--chart-c1` to `--chart-c6` SHALL have at least 3:1 on `--color-surface`.

### Requirement 5: Chart colours stay apart

**User Story:** As a reader of a chart with several series, I want to tell the lines apart.

#### Acceptance Criteria
5.1 IN every theme, any two of `--chart-c1` to `--chart-c6` SHALL be at least 8 apart in distance.

### Requirement 6: Fixes keep each theme's look

#### Acceptance Criteria
6.1 WHEN a pair fails, THE fix SHALL change token values only, SHALL change as little as the property needs, and SHALL NOT change layout or the theme's palette family (hue stays, lightness moves).
6.2 EVERY changed token SHALL be listed in `results.md` with its old and new value and the ratio before and after.
