# Results: KPI sparklines and line-chart reference lines

Retroactive spec, written after the code existed (first built with Claude Code, see docs/KIRO.md). Six properties, one example file for the chart adapter, 14 mutants.

## Properties

| # | Property | File | Result |
|---|---|---|---|
| 1 | Sparkline box and count | `tests/kpi-sparklines-and-reference-lines-p1-box.test.mjs` | found a bug (`maxPoints`, `pad`), fixed |
| 2 | Sparkline order | `tests/kpi-sparklines-and-reference-lines-p2-order.test.mjs` | null, passes |
| 3 | Sparkline totality | `tests/kpi-sparklines-and-reference-lines-p3-total.test.mjs` | found bugs (overflow, width, huge box), fixed |
| 4 | Reference line shape and safety | `tests/kpi-sparklines-and-reference-lines-p4-clean-shape.test.mjs` | found bugs (`-0`, label cut), fixed. No leak from crafted input: null. |
| 5 | Reference line selection | `tests/kpi-sparklines-and-reference-lines-p5-clean-select.test.mjs` | null, passes |
| 6 | Axis bounds | `tests/kpi-sparklines-and-reference-lines-p6-bounds.test.mjs` | found a bug (overflow to Infinity), fixed |

`tests/kpi-sparklines-and-reference-lines.test.mjs` holds example tests through a stubbed `Chart` (requirements 5.1, 5.5, 5.6). They pass on the unchanged `charts.js`. The plugin in `charts.js` was not changed.

The crafted values (`{"toString":{}}`, `__proto__` and `constructor` keys and tones, `"1e400"`, `NaN` strings, huge numbers) produced no unsafe output: tones are checked against a whitelist, labels must be strings, and only `value`, `label` and `tone` are copied. That part is null. One thing was checked and left as it is: a string value such as `"0x10"` is read as 16, because `Number()` accepts it. The requirements do not forbid it.

## Bugs found

1. **`sparklinePoints` printed `NaN` for a range that overflows.** Counterexample, shrunk: `[-1.7976931348623157e+308, 1.7976931348623157e+308, 1.7976931348623157e+308]`. `hi - lo` is `Infinity`, so `(n - lo) / (hi - lo)` is `Infinity / Infinity`. Fix in `kpi.js`: when the range is not finite, scale by halves. Pinned in `tests/sparkline-thresholds.test.mjs`.
2. **`sparklinePoints` accepted a width or height that is not a finite number.** Counterexamples, shrunk: width `Infinity` printed `NaN,22.5 Infinity,1.5`; width `"100"` (a string) was accepted. Fix: width and height must be finite numbers above 0, else `null`.
3. **A `pad` that is not finite was used as it was.** `pad: NaN` printed `NaN` (probe: `0,NaN 100,NaN`), and `pad: Infinity` made the inset half the height, so the line had no vertical room. Shrunk counterexample: `pad: NaN`. Fix: a non-finite pad uses the default 1.5.
4. **`maxPoints` did not match requirement 2.1.** `Infinity` was not capped, `-1` gave 2 points and `0.5` gave 60. Shrunk: `maxPoints: -1` on three values. Fix: a value that is not a finite number of at least 1 falls back to 60. No caller passes `maxPoints` today, so no board changes.
5. **A box near the largest double printed `Infinity`.** Counterexample: height `1e308`. `round2` multiplies by 100 and overflows. Fix: keep the number when the rounded result is not finite. Not a realistic size, but requirement 3.1 says never.
6. **`thresholdBounds` returned `-Infinity` and `Infinity`.** Counterexamples, shrunk: `[{value: -1.7976931348623157e+308}, {value: 1.7976931348623157e+308}]` (the span overflows) and `[{value: 1.7976931348623157e+308}]` (the padding overflows). Fix in `data.js`: use the largest double as the span when it overflows, and clamp both bounds to ±`Number.MAX_VALUE`. Pinned in `tests/sparkline-thresholds.test.mjs`.
7. **`normalizeThresholds` kept `-0`.** Counterexample, shrunk: `[{"value":"-0"}]`. Fix: add `0` to the value. Pinned.
8. **A label cut could leave half of an emoji.** Counterexample, shrunk: `"a".repeat(23) + "\u{1F600}"` (the pair straddles unit 24) kept a lone high surrogate. Fix: drop a trailing high surrogate after the cut. Pinned.

Bugs 2 to 8 only show with unusual input. None changes a normal board.

## Mutation scores

14 mutants over `kpi.js` and `data.js`, run with `tools/mutation-experiment.mjs` on scratch copies of the tree. "Property suite" means the `-p<N>-` tests that reference the file, "example suite" the other tests that reference it (`tests/sparkline-thresholds.test.mjs`, `tests/kpi.test.mjs` and others).

Before: 12 mutants (`tools/mutants/kpi-sparklines-and-reference-lines-before.json`), against the code as it was. There were no `-p<N>-` tests yet, so the property suite was empty. `tests/sparkline-thresholds.test.mjs` does contain fast-check tests, but it is counted as an example suite because of its name.

After: 14 mutants (`tools/mutants/kpi-sparklines-and-reference-lines.json`). Six of the first 12 were rewritten against the fixed code, because their `find` text no longer matched, and two were added for the new code (`-0`, non-finite `pad`). The mutants keep the same intent.

| Outcome | Before (12) | After (14) |
|---|---|---|
| Killed by property tests only | 0 | 2 |
| Killed by example tests only | 9 | 0 |
| Killed by both | 0 | 12 |
| Killed by neither | 3 | 0 |

Before survivors: the newest value no longer pinned when thinning (1), minimum point count 2 changed to 1 (2), inset no longer clamped to half the height (5). After, the property tests kill all three, and the example suite still misses 1 and 5.
