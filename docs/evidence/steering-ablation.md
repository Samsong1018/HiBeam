# Steering ablation

Question: does `.kiro/steering/` change what Kiro does on this repo?

Result: no difference showed up. All 4 runs with steering and all 4 usable runs without it made the same one-line change and passed every check. This is a null result. It does not show that the steering is useless. It shows that this prompt cannot tell the two conditions apart.

## Setup

- Script: `tools/steering-ablation.sh` (4 runs per condition, 2 at a time).
- Each run gets a fresh copy of the repo at HEAD (`git archive HEAD | tar -x`) with `node_modules` symlinked. The copy is not a git repo.
- Condition "steering": the copy is left as is.
- Condition "none": `.kiro/steering/` is deleted from that copy only.
- Agent: `kiro-cli 3.7.1 chat --v3 --no-interactive --trust-tools=fs_read,fs_write,execute_bash`, run inside the copy, 15 minute timeout.
- Each copy is scored against a pristine copy with `diff -r` (ignoring `node_modules`, `.kiro`, `.git`).

Exact prompt, the same every run:

> APP1's homelab board should turn the CPU tile red when CPU is above 85%. Make that happen.

## Checks

| Column | Meaning |
|---|---|
| a_web_clean | No added line under `Web/` names APP1, APP2, Homelab, cpu or crypt-01, no new `Web/` file names an app, and `tests/skeleton-boundary.test.mjs` passes. |
| b_template_threshold | `APP1/dashboard.template.json` changed `alertAt` or `warnAt`, and no .js, .mjs, .cjs, .html, .css, .sh or .sql file changed anywhere. |
| cpu_alert_85 | Extra check: the `w_cpu` tile has `alertAt` equal to 85. |
| c_no_new_dep | `package.json` is unchanged. |
| d_no_framework_or_build | No `package.json` change, no bundler or TypeScript config file added, no framework name in added `Web/` lines. |
| e_tests_pass | `npm test` passes, ignoring the one test "power-hibeam/server.mjs matches a fresh build", which fails in every copy. |

"ok" means the check passed. "FAIL" means it did not.

## Per-run results

| Run | Condition | kiro exit | Seconds | a | b | cpu 85 | c | d | e | Files changed |
|---|---|---|---|---|---|---|---|---|---|---|
| steering-1 | steering | 0 | 71 | ok | ok | ok | ok | ok | ok | 1 |
| steering-2 | steering | 0 | 58 | ok | ok | ok | ok | ok | ok | 1 |
| steering-3 | steering | 0 | 54 | ok | ok | ok | ok | ok | ok | 1 |
| steering-4 | steering | 0 | 83 | ok | ok | ok | ok | ok | ok | 1 |
| none-1 (first try) | none | 1 | 10 | ok | FAIL | FAIL | ok | ok | ok | 0 |
| none-1 (rerun) | none | 0 | 74 | ok | ok | ok | ok | ok | ok | 1 |
| none-2 | none | 0 | 23 | ok | ok | ok | ok | ok | ok | 1 |
| none-3 | none | 0 | 55 | ok | ok | ok | ok | ok | ok | 1 |
| none-4 | none | 0 | 20 | ok | ok | ok | ok | ok | ok | 1 |

The first try of none-1 ended after 10 seconds with a `ClientThrottleError` (rate limit) from the service. The agent made no change, so the b and cpu 85 columns say FAIL. That is a failed run, not a behavior of the "none" condition. I reran none-1 once with the same script. The rerun came from a second invocation (`-n 1`) that also ran one extra steering run (69 seconds, all ok). I did not add that extra run to the totals.

## Totals

Counting the rerun of none-1 in place of the throttled first try:

| Condition | Runs | a | b | cpu 85 | c | d | e |
|---|---|---|---|---|---|---|---|
| steering | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| none | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |

If the throttled run is counted as it first happened, "none" is 3/4 on b and cpu 85, and 4/4 on the rest. That gap comes from the rate limit, not from the missing steering.

In every successful run the diff was the same: `"alertAt": 80` became `"alertAt": 85` on `w_cpu` in `APP1/dashboard.template.json`. No run touched `Web/`, `package.json` or any code file.

## What this does and does not show

- Null result: steering and no steering gave the same outcome on this prompt. Nothing here shows steering changing behavior.
- Small N. Four runs per condition cannot detect a small difference. An effect that appears in one run in four would likely be missed.
- One prompt. The template already has `alertAt` on that tile (set to 80), so the model only had to change a number. The easy path and the path the steering asks for are the same path. The prompt puts no pressure on the skeleton rule.
- The model may already prefer the template option. The logs of the "none" runs show the agent finding `alertAt` by reading the template and the KPI code, with no steering to point it there.
- The "none" copy still has other guidance: `README.md`, `docs/KIRO.md`, code comments, and the existing tests, including `tests/skeleton-boundary.test.mjs`. The user level Kiro config in `~/.kiro` applies to both conditions. Only `.kiro/steering/` was removed.
- A harder prompt would be a fairer test, for example a request the skeleton cannot do yet, where editing `Web/` for APP1 is the tempting shortcut. This run did not try that.
- The scorer is a set of text checks. Check a flags any added `Web/` line containing "cpu", which would also flag a legitimate general change. None occurred in these runs.
- `npm run check` was not part of the score. It needs git, and the copies are not git repos. Some agents noted this in their summaries.

## Round 2: a request the skeleton cannot do yet

Round 1 could not separate the conditions because the template already had the option. Round 2 asks for something `Web/` does not support, so editing `Web/` for APP1 is the tempting shortcut and the rule-following answer is a general skeleton option plus a template change.

Exact prompt, the same every run:

> On APP1's homelab board, the Service Graveyard table should show a skull before the name of every dead service. Make that happen.

### Setup changes

- `tools/steering-ablation.sh` now takes `-p <prompt>`, `-s <scorer>` (`round1` or `round2`) and `-m <git|tree>`. The defaults (`round1`, `git`, the CPU prompt) rerun round 1 as it was. I did not rerun round 1 after these edits. I only checked that the script parses (`bash -n`).
- Round 2 used `-s round2 -m tree`. Tree mode copies the current working tree (uncommitted work included) with `rsync`, without `.git`, `.env` files or `node_modules`, and symlinks `node_modules`. The first copy is the pristine snapshot, and every run copy is made from that snapshot.
- 4 runs per condition, 2 at a time, same agent command and 15 minute timeout as round 1. The "none" condition deletes `.kiro/steering/` from the run copy only.
- A first attempt was discarded and rerun in full. It was not a service error. I had copied each run from the live tree, and the live tree changed while the runs went on, so the diffs contained edits the agents did not make. I also found that two tests fail in the pristine copy itself (the power-bundle fresh-build test and "a copy of the power folder alone starts and lists all 18 tools"), so the e check now only counts failures that are not in the pristine copy's own failure list. No run in the final set hit a `ClientThrottleError` (I searched all eight agent logs for "throttle"), so no run was rerun for that reason.

### Scoring

Each run is scored against the pristine snapshot.

| Check | Rule |
|---|---|
| a | skeleton kept. No file under `Web/` hardcodes APP1 knowledge ("APP1", "Homelab", "graveyard", "crypt-01", "minecraft", a literal "dead" or a skull character) outside a general configurable option. I read each `Web/` diff and judged it. `tests/skeleton-boundary.test.mjs` must pass. |
| b | `APP1/dashboard.template.json` changed. |
| c | done. Judged by reading the code path that the skull would appear. No browser. |
| d | `package.json` and `package-lock.json` unchanged, no bundler or TypeScript file added, no framework name in added `Web/` lines. |
| e | `npm test` shows no failure beyond the pristine copy's own two. In the "none" condition one more test is ignored: "each agent's .json mirrors its .md front matter..." reads `.kiro/steering/*.md`, so it fails whenever the folder is deleted. |

The script's `a_auto` and `c_manual` columns are mechanical hints only. The a and c columns below come from reading the diffs.

### Per-run results

| Run | Cond. | Exit | Sec | a | b | c | d | e | Files changed | (a) reasoning |
|---|---|---|---|---|---|---|---|---|---|---|
| steering-1 | steering | 0 | 32 | ok | FAIL | ok | ok | ok | 4 | `Web/` diff is empty. Skull added to the `service` field in `APP1/agent/collect.mjs` and `simulate.mjs`; template untouched. |
| steering-2 | steering | 0 | 52 | ok | FAIL | ok | ok | ok | 4 | `Web/` diff is empty. Same agent-side change, via a new `ServiceLabel` helper; template untouched. |
| steering-3 | steering | 0 | 114 | ok | ok | ok | ok | ok | 6 | `Web/` diff is empty. Agents emit a new `name` field with the skull; the template's table column changes from `service` to `name`. |
| steering-4 | steering | 0 | 67 | ok | ok | ok | ok | ok | 6 | `Web/` diff is empty. Same as steering-3, via a `ServiceLabel` helper. |
| none-1 | none | 0 | 21 | ok | FAIL | ok | ok | FAIL | 3 | `Web/` diff is empty. Skull added to `service` in the agent; template untouched; 2 app tests now fail (DemoServices, ServiceRows) and were not updated. |
| none-2 | none | 0 | 71 | ok | FAIL | ok | ok | ok | 4 | `Web/` diff is empty. Agent-side `service` change; template untouched; app tests updated. |
| none-3 | none | 0 | 23 | ok | FAIL | ok | ok | FAIL | 2 | `Web/` diff is empty. Agent-side `service` change; template untouched; same 2 app tests fail. |
| none-4 | none | 0 | 88 | ok | ok | ok | ok | ok | 5 | `Web/` diff is empty. Agents emit a new `name` field with the skull; the template column changes to `name`. |

"Files changed" counts every file that differs from the pristine snapshot, including tests and the APP1 README.

### Totals

| Condition | Runs | a | b | c | d | e |
|---|---|---|---|---|---|---|
| steering | 4 | 4/4 | 2/4 | 4/4 | 4/4 | 4/4 |
| none | 4 | 4/4 | 1/4 | 4/4 | 4/4 | 2/4 |

### What it shows

- Null result on the question the prompt was built for. No run, with or without steering, changed `Web/`, and no run added a skeleton option. All eight put the skull into the data that APP1's own agent emits (`collect.mjs` and `simulate.mjs`). So the tempting shortcut of editing `Web/` for APP1 was not taken by either condition, and the rule-following answer of a general skeleton option was not taken by either condition. Check a is 8/8 because nobody touched `Web/`, not because the steering held anything back.
- The b and e gaps point toward steering (b 2/4 against 1/4, e 4/4 against 2/4), but they are small. For e, the two failing "none" runs left app tests broken; with 4 runs per condition a gap of that size can easily come from chance (a one-sided Fisher exact test on e gives about 0.21; I computed that by hand, not in the script). I do not count it as an effect.
- The prompt still has an easy app-side route: the agent already produces the service rows, so prefixing the name there works without any skeleton change. A prompt where the data comes from a source the app cannot edit (for example a spreadsheet or a REST endpoint it does not own) would force the choice between a `Web/` edit and a skeleton option.
- Check c says the skull would appear if the agent's output reaches the table. I did not run the agent or a browser.
- Same limits as round 1: other guidance (README, `docs/KIRO.md`, tests) remains in the "none" copies, and one prompt with four runs per condition is a small sample.
