# Design Document

## Overview

A pure ES module, `tests/theme-contrast-helpers.mjs`, reads `Web/frontend/style/style.css`, builds each theme's token table, and computes WCAG contrast and OKLab distance. Property tests import it and check the token pairs the UI uses. Only `style.css` token values change, and only where a property fails. The module lives in `tests/` because it is a checker, not shipped code.

## Components

| Piece | Job |
|---|---|
| `parseRules(css)` | Strips comments, returns `{selector, media, decls}` for each rule, entering `@media` |
| `rawTokens(css, theme)` | `:root` declarations, then the theme block on top |
| `resolveVars(value, tokens)` | Expands `var()` with fallback, throws on a cycle or a missing name |
| `parseColor(text)` | hex, `rgb()`, `hsl()`, `oklch()` to `{r,g,b,a}` rounded to 8 bits |
| `relativeLuminance`, `contrastRatio` | WCAG 2.1 |
| `colourDistance` | OKLab distance times 100 |
| `PAIRS` | The foreground and background tokens the CSS actually pairs, with `kind` and where it is used |
| `failures(css, theme)` | The pairs below their threshold |

## The pairs

Found by reading `general.css`, `edit.css`, `home.css`, `view.css`, `widgets.css` and `accounts.css`.

| Pair | Where | Threshold |
|---|---|---|
| text, muted, accent-text on bg, surface, bg-alt | body, hints, links, nav | 4.5 |
| ok, danger on surface | status pill, field error, KPI delta, uptime percent | 4.5 |
| danger on danger-bg | remove button hover | 4.5 |
| warn on surface | KPI value in the warn state, which is large text | 3 |
| on-accent on accent | `.btn-primary`, avatar, `::selection` | 4.5 |
| bg on accent-text | `.btn-primary:hover` | 4.5 |
| bg on danger | `.btn-danger`, error toast | 4.5 |
| bg on text | toast | 4.5 |
| ok, warn, danger on surface | dots, uptime slots, card edge | 3 |
| accent on bg, surface | `:focus-visible` outline | 3 |
| chart c1 to c6 on surface | chart lines, bars, pie slices | 3 |

Not checked: text on `color-mix()` tints (the pill background is 12% ok over the surface, close to the surface itself), hover states other than the ones listed, and disabled controls.

## Distance threshold

OKLab distance times 100: about 2 is a just-noticeable difference, so a colour pair at 8 is clearly different when two thin lines sit next to each other. The weakest pair in the original palettes was 9.4 (light, c3 teal against c6 slate), so 8 keeps every current palette and fails a palette where two colours collapse (for example a gold moved to a pumpkin). It is a floor for series separation, not a colour-blindness test.

## Correctness Properties

### Property 1: Every used pair meets its threshold
*For any* theme and any pair in `PAIRS`, the contrast ratio is at least 4.5 for text and at least 3 for large text and non-text UI. The domain is small, so the test runs every theme and pair, then checks with generated greys that the checker flags exactly the pairs below the threshold (boundary values around the exact 4.5 grey included).
**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 6.1**

### Property 2: The contrast function is a contrast function
*For any* two colours, the ratio is symmetric and between 1 and 21. It is 1 for equal colours and 21 for black on white. Published values (`#777777` 4.48, `#767676` 4.54) hold, and the thresholds are 4.5 and 3.
**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 3: Chart colours stay apart
*For any* theme and any two different chart tokens, the distance is at least 8. The distance is symmetric and zero for equal colours.
**Validates: Requirements 5.1**

### Property 4: Colour formats agree
*For any* `r, g, b` in 0..255 (with 0 and 255 over-weighted), hex (3, 6, 8 digits where they can express it), `rgb()` with commas, spaces and percentages, and `hsl()` computed from the same colour all parse to the same value. `oklch()` of known colours (white, black, sRGB red, green, blue) parses to the matching sRGB, and any grey `oklch(L 0 h)` has equal channels.
**Validates: Requirements 1.3, 1.4**

### Property 5: Token resolution follows the cascade
*For any* chain of `var()` references, resolution returns the end of the chain. A fallback is used only when the name is missing. A cycle throws. A theme block overrides `:root` for the tokens it sets and leaves the others. In `style.css`, the dark `@media` block equals `:root[data-theme="dark"]`.
**Validates: Requirements 1.1, 1.2, 1.5**

## Error handling

An unparseable colour value (a font, a shadow) is skipped when building a theme's colour table. A pair whose token is missing from a theme throws, so a renamed token fails the test instead of passing quietly.

## Testing strategy

One test file per property, `tests/theme-contrast-p<N>-<topic>.test.mjs`, with fast-check. Mutation testing (`tools/mutation-experiment.mjs`, mutants in `tools/mutants/theme-contrast.json`) targets the helper and the token values, not CSS syntax.
