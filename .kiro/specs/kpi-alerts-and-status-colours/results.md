# Results: KPI alerts and status colours

Retroactive spec. The feature was first built with Claude Code (see `docs/KIRO.md`). The properties below were written in Kiro against `requirements.md` and `design.md`.

## Properties

One test file per property, `tests/kpi-alerts-and-status-colours-p<N>-*.test.mjs`. All ten pass on the current code. Property 7 ("toneOf never throws for JSON values") failed when the specs were first written, on bug 2 below, and passes now.

| # | Property | Requirements |
|---|---|---|
| 1 | Status follows the threshold rules, equality included, alert below warn included | 1.4 to 1.8, 1.10 |
| 2 | Severity never drops when the value gets worse | 1.9 |
| 3 | Config cleaning is total, idempotent and strict | 1.1 to 1.3 |
| 4 | Delta is the aggregate difference | 2.1 to 2.4 |
| 5 | Delta tone mirrors `higherIs` | 2.5 to 2.7 |
| 6 | Words and HTTP codes map to their tone | 3.1 to 3.5 |
| 7 | Unknown stays uncoloured, `axisTones` is all or nothing | 3.6 to 3.11 |
| 8 | Only whole rows are shown | 4.1 to 4.3, 4.5, 4.6, 4.9 |
| 9 | The button says how many rows are hidden | 4.4 |
| 10 | Expanding is permanent, cleanup disconnects the observer | 4.7, 4.8 |

Properties 8 to 10 run `fitRows` against a fake box (`tests/kpi-alerts-and-status-colours-fake-box.mjs`). The fake models the button taking space from the box. It does not measure real pixels, so it shows the counting and labelling are right, not that a browser lays out as modelled.

## Bugs found

Two. The first was found and fixed in the spec session. The second was found by Property 7 and fixed in the final pass.

**1. `deltaTone` read a non-finite change as a real move.** (fixed)
- Shrunk counterexample: `deltaTone(NaN, { higherIs: 'good' })` gave `'bad'`, and `deltaTone(Infinity, { higherIs: 'good' })` gave `'good'`. Requirement 2.5 says a delta that is not a finite number is `'flat'`.
- Cause: the guard was `delta === null || delta === 0`. `NaN > 0` is false, so `NaN` fell through to the "down" branch. `undefined` did the same.
- Fix: `if (!Number.isFinite(delta) || delta === 0) return 'flat';` in `Web/frontend/scripts/editor/kpi.js`. A unit test in `tests/kpi.test.mjs` pins `NaN`, `Infinity`, `-Infinity` and `undefined`.
- Reach today: none on a board. `kpiDelta` already returns `null` for a non-finite result, and `renderKpi` only calls `deltaTone` with that. The fix makes the function safe to call on its own.

Other properties found nothing: null findings for thresholds (equality, direction, alert below warn, null thresholds), `kpiDelta`, the word lists, HTTP code ranges and `fitRows`.

**2. `toneOf` threw on a JSON object whose `toString` is an object.** (fixed)
- Shrunk counterexample: `toneOf({"toString":{}})` threw "Cannot convert object to primitive value", because `String(value)` throws when neither `toString` nor `valueOf` is callable. A Symbol throws the same way.
- Fix: in `semantic.js`, `toneOf` reads the value inside a `try`, and a value that cannot be turned into text gives `null`. Values that were readable give the same tone as before.
- Pinned by a unit test in `tests/semantic.test.mjs`. Property 7 was run 20 times in a row after the fix and passed each time.

## Behaviour noticed and left as it is

- `alertAt` on the "good" side of `warnAt` is not rejected. With `higherIs: 'bad'`, `warnAt: 80`, `alertAt: 50`, a value of 60 is `'alert'` and 40 is `'ok'`. Requirement 1.8 records this.
- `kpiDelta` with `'last'` and a newest row that is not a number gives `0`, because the latest number did not change. Requirement 2.1 defines it as the aggregate difference, so this follows from it.
- `isToneColumn` needs the name to end in a tone word. A table column named `statusCode` or `code` is not tinted, though `toneOf` reads codes on those names. The inspector and the table use `isToneColumn`, so this is how tables behave today. Not changed.

## Mutation scores

12 mutants in `tools/mutants/kpi-alerts-and-status-colours.json`, run by `tools/mutation-experiment.mjs` on a scratch copy of the working tree. "Property suite" is the `-p<N>-` test files that reach the file. "Example suite" is the other test files that reach it.

Before the new tests:

    | # | File | Mutant | Property suite | Example suite |
    |---|---|---|---|---|
    | 1 | editor/kpi.js | higher is bad: a value equal to a threshold no longer trips it | killed | killed |
    | 2 | editor/kpi.js | higher is good: a value equal to a threshold no longer trips it | survived | survived |
    | 3 | editor/kpi.js | an overflowing change is shown as Infinity instead of hidden | survived | survived |
    | 4 | editor/kpi.js | a single numeric row gets a change figure | survived | killed |
    | 5 | editor/semantic.js | HTTP 300 reads as success instead of redirect | no tests | survived |
    | 6 | editor/semantic.js | HTTP 600 reads as a server error | no tests | survived |
    | 7 | editor/semantic.js | HTTP 500 reads as a client error | no tests | survived |
    | 8 | editor/semantic.js | a field named status_text is read as an HTTP code field | no tests | survived |
    | 9 | editor/semantic.js | the word crashed no longer reads as danger | no tests | survived |
    | 10 | editor/fit-rows.js | a row that exactly fills the box is hidden | no tests | no tests |
    | 11 | editor/fit-rows.js | a box too short for one row shows no rows | no tests | no tests |
    | 12 | editor/fit-rows.js | button says '+1 more rows' and '+5 more row' | no tests | no tests |

    Mutants run: 12 of 12

    | Outcome | Count |
    |---|---|
    | Killed by property tests only | 0 |
    | Killed by example tests only | 1 |
    | Killed by both | 1 |
    | Killed by neither (survived) | 10 |

After the new tests (same mutants, fresh copy of the tree):

    | # | File | Mutant | Property suite | Example suite |
    |---|---|---|---|---|
    | 1 | editor/kpi.js | higher is bad: a value equal to a threshold no longer trips it | killed | killed |
    | 2 | editor/kpi.js | higher is good: a value equal to a threshold no longer trips it | killed | survived |
    | 3 | editor/kpi.js | an overflowing change is shown as Infinity instead of hidden | killed | survived |
    | 4 | editor/kpi.js | a single numeric row gets a change figure | killed | killed |
    | 5 | editor/semantic.js | HTTP 300 reads as success instead of redirect | killed | survived |
    | 6 | editor/semantic.js | HTTP 600 reads as a server error | killed | survived |
    | 7 | editor/semantic.js | HTTP 500 reads as a client error | killed | survived |
    | 8 | editor/semantic.js | a field named status_text is read as an HTTP code field | killed | survived |
    | 9 | editor/semantic.js | the word crashed no longer reads as danger | killed | survived |
    | 10 | editor/fit-rows.js | a row that exactly fills the box is hidden | killed | no tests |
    | 11 | editor/fit-rows.js | a box too short for one row shows no rows | killed | no tests |
    | 12 | editor/fit-rows.js | button says '+1 more rows' and '+5 more row' | killed | no tests |

    Mutants run: 12 of 12

    | Outcome | Count |
    |---|---|
    | Killed by property tests only | 10 |
    | Killed by example tests only | 0 |
    | Killed by both | 2 |
    | Killed by neither (survived) | 0 |

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 10 |
| Killed by example tests only | 1 | 0 |
| Killed by both | 1 | 2 |
| Survived | 10 | 0 |

Notes:
- Before, no `-p<N>-` test existed for `semantic.js` or `fit-rows.js`. `fit-rows.js` had no test of any kind.
- The one "property" kill of mutant 1 before the new tests came from older property files that reach `kpi.js` through other modules (`lint-p1-clean-boards`, `app2-import-p4-apply`, `auth-p10-preferences`).
- Example tests in `tests/kpi.test.mjs` and `tests/semantic.test.mjs` still kill mutants 1 and 4 on their own. Mutants 2, 3 and 5 to 9 survive them. That is what the properties added.
- 12 mutants is a small sample. Zero survivors here does not mean no test gap exists.

IDE re-verification (2026-11-30): all 10 property files pass, 35 of 35 tests (p1 4, p2 1, p3 3, p4 4, p5 2, p6 4, p7 8, p8 5, p9 2, p10 2). `tests/semantic.test.mjs` 9 of 9 and `tests/kpi.test.mjs` 10 of 10 pass. Each property's Validates line matches design.md and every requirement number exists in requirements.md. No source changes.
