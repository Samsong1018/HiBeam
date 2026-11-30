# Results: Theme Contrast

The themes were first built with Claude Code. These results come from the Kiro work against this spec: a contrast checker, five property tests, 12 mutants, and two token fixes.

## Properties

| # | Property | Test file |
|---|---|---|
| 1 | Every pair the UI uses meets 4.5:1 (text) or 3:1 (large text, dots, chart lines, focus rings), in light, dark and Kiroween | `tests/theme-contrast-p1-pairs.test.mjs` |
| 2 | The contrast function is symmetric, within 1 and 21, 1 for equal colours, 21 for black on white, and matches published WCAG values | `tests/theme-contrast-p2-function.test.mjs` |
| 3 | Any two chart colours of a theme are at least 8 apart (OKLab distance x 100) | `tests/theme-contrast-p3-chart-distance.test.mjs` |
| 4 | hex, rgb(), hsl() and oklch() forms of one colour parse to the same sRGB | `tests/theme-contrast-p4-formats.test.mjs` |
| 5 | var() chains, fallbacks, cycles and the theme cascade resolve correctly, and the dark `@media` block equals `[data-theme="dark"]` | `tests/theme-contrast-p5-cascade.test.mjs` |

Property 1 runs every theme and pair, because the domain is only about 100 cases. It also runs a generated-grey check that the checker flags `--color-text` exactly when a ratio is below 4.5, including the greys at the boundary.

## Bugs found

Property 1 failed on two light-theme tokens. Dark and Kiroween had no failing pair.

| Token (light) | Pair | Old value | Ratio before | New value | Ratio after |
|---|---|---|---|---|---|
| `--color-accent` | focus ring on `--color-bg` | `hsl(24 92% 50%)` | 2.76 | `hsl(24 92% 47%)` | 3.10 |
| `--color-accent` | focus ring on `--color-surface` | `hsl(24 92% 50%)` | 3.01 | `hsl(24 92% 47%)` | 3.37 |
| `--chart-c4` (gold) | chart colour on the card | `hsl(42 88% 46%)` | 2.28 | `hsl(42 88% 39%)` | 3.16 |

Only lightness changed. Dark text on the primary button stays above 4.5:1 (6.17 before, 5.50 after). The weakest chart distance in light is still 9.4. `tests/theme-contrast.test.mjs` pins both old values as failing and both new values as passing.

Not changed: light `--chart-c1` is 3.005:1 on the card. It passes, with almost no margin.

Findings that came back null: no failing text pair in any theme, no chart colours too close in any theme, and the dark `@media` block matches the `data-theme="dark"` block.

## Mutation testing

12 mutants: 9 in `tests/theme-contrast-helpers.mjs` and 3 token changes in `style.css`. Run with `tools/mutation-experiment.mjs` on a scratch copy of the working tree, before and after the new tests.

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 9 |
| Killed by example tests only | 0 | 0 |
| Killed by both | 0 | 3 |
| Survived | 12 | 0 |

Before, no test read `style.css` for colour values, and the helper had no tests, so every mutant survived. After, all 12 are killed by the property tests. Mutants 2, 3 and 4 (contrast denominator offset, lost symmetry, gamma exponent) are also killed by `tests/theme-contrast.test.mjs`, which the tool counts as an example suite.

Per-mutant tables: before and after runs are in the scratch dir `copies/tc-before.md` and `copies/tc-after.md`.

## Looked at by eye

A demo board (Monthly Money Report) on https://hibeam.somab.dev, with the local `style.css` served through `page.route`, in light, dark and Kiroween. The focus ring was not exercised in the screenshots. In light, the gold donut slice and legend swatch are now a darker mustard, still distinct from the orange. The Edit button text is still readable. Dark and Kiroween look as before.
