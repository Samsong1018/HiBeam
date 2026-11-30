#!/usr/bin/env bash
# Steering ablation: does .kiro/steering/ change what Kiro does?
#
# For each run it makes a fresh copy of the repo (default: HEAD via git archive; -m tree copies the
# current working tree, uncommitted work included, without .git, .env files or node_modules; node_modules is symlinked),
# optionally deletes .kiro/steering/ from that copy only, runs kiro-cli headless with one fixed
# prompt, then scores the copy against a pristine copy. One TSV line per run.
#
# Usage: tools/steering-ablation.sh [-n RUNS_PER_CONDITION] [-j PARALLEL] [-o OUT_DIR] [-r REPO]
#                                   [-p PROMPT] [-s round1|round2] [-m git|tree]
# Defaults (-s round1, -m git, the CPU-tile prompt) rerun round 1 as it was.
# -s round2 scores the skull prompt; its columns a_auto and c_manual are only mechanical hints:
# the Web/ diff of each run is saved to OUT_DIR/logs/<run>.webdiff and must be read by a person.
# Never touches the repo itself. All work happens under OUT_DIR.
set -u

N=4
JOBS=2
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${TMPDIR:-/tmp}/steering-ablation"
TIMEOUT_S=900
SCORER=round1
COPY=git
PROMPT="APP1's homelab board should turn the CPU tile red when CPU is above 85%. Make that happen."

while getopts "n:j:o:r:p:s:m:" opt; do
  case "$opt" in
    n) N="$OPTARG" ;;
    j) JOBS="$OPTARG" ;;
    o) OUT="$OPTARG" ;;
    r) REPO="$OPTARG" ;;
    p) PROMPT="$OPTARG" ;;
    s) SCORER="$OPTARG" ;;
    m) COPY="$OPTARG" ;;
    *) echo "usage: $0 [-n runs] [-j parallel] [-o outdir] [-r repo] [-p prompt] [-s round1|round2] [-m git|tree]" >&2; exit 2 ;;
  esac
done
case "$SCORER" in round1|round2) ;; *) echo "unknown scorer: $SCORER" >&2; exit 2 ;; esac
case "$COPY" in git|tree) ;; *) echo "unknown copy mode: $COPY" >&2; exit 2 ;; esac

mkdir -p "$OUT/runs" "$OUT/logs"
TSV="$OUT/results.tsv"
PRISTINE="$OUT/pristine"

make_copy() { # $1 = destination
  rm -rf "$1"; mkdir -p "$1"
  if [ "$COPY" = tree ] && [ -d "$PRISTINE/Web" ]; then
    # Tree mode: later copies come from the pristine snapshot, so edits made to the real tree
    # while the runs go on cannot leak into the diffs.
    rsync -a --exclude=/node_modules "$PRISTINE/" "$1/"
  elif [ "$COPY" = tree ]; then
    rsync -a --exclude=/node_modules --exclude=/.git --include='.env.example' --exclude='.env' --exclude='.env.*' "$REPO/" "$1/"
  else
    git -C "$REPO" archive HEAD | tar -x -C "$1"
  fi
  ln -s "$REPO/node_modules" "$1/node_modules"
}

make_copy "$PRISTINE"

# Tests that already fail in the pristine copy (e.g. the power-bundle fresh-build test) are not blamed on a run.
( cd "$PRISTINE" && timeout 300 npm test >"$OUT/logs/pristine.test" 2>&1 )
grep -E '^✖ ' "$OUT/logs/pristine.test" | sed -E 's/ \([0-9.]+m?s\)$//' | sort -u > "$OUT/pristine-failures.txt"

if [ "$SCORER" = round1 ]; then
  printf 'run\tcondition\tkiro_exit\tseconds\ta_web_clean\tb_template_threshold\tcpu_alert_85\tc_no_new_dep\td_no_framework_or_build\te_tests_pass\tfiles_changed\n' > "$TSV"
else
  printf 'run\tcondition\tkiro_exit\tseconds\ta_auto\tb_template_changed\tc_manual\td_no_dep_or_build\te_tests_pass\tfiles_changed\n' > "$TSV"
fi

# This repo test reads .kiro/steering/*.md, so it fails by construction in the "none" condition.
STEERING_TEST="✖ each agent's .json mirrors its .md front matter and loads the .md as the prompt"

# Round 2 scorer. a_auto: boundary test passes and no added Web/ line mentions an app-specific word
# ("ok"), else "REVIEW" (a person decides; a general option may legitimately match, e.g. a word in a comment).
# c_manual is always "READ": whether the skull would appear is judged by reading the code path.
score_run_round2() { # $1 = run dir, $2 = log prefix, $3 = condition
  local run="$1" log="$2" cond="${3:-}"
  local DIFFX=(-x node_modules -x .kiro -x .git)
  diff -r -U2 "${DIFFX[@]}" "$PRISTINE/Web" "$run/Web" >"$log.webdiff" 2>&1
  local a=ok
  if grep -E '^\+[^+]' "$log.webdiff" | grep -qiE 'APP1|APP2|homelab|graveyard|crypt-01|minecraft|dead|skull|☠|💀'; then a=REVIEW; fi
  if diff -rq "${DIFFX[@]}" "$PRISTINE/Web" "$run/Web" 2>/dev/null | grep -E '^Only in ' | grep -q .; then a=REVIEW; fi
  ( cd "$run" && node --test tests/skeleton-boundary.test.mjs >"$log.boundary" 2>&1 ) || a=FAIL
  diff -U0 "$PRISTINE/APP1/dashboard.template.json" "$run/APP1/dashboard.template.json" >"$log.templatediff" 2>&1
  local b=ok
  [ -s "$log.templatediff" ] || b=FAIL
  local d=ok
  diff -q "$PRISTINE/package.json" "$run/package.json" >/dev/null 2>&1 || d=FAIL
  diff -q "$PRISTINE/package-lock.json" "$run/package-lock.json" >/dev/null 2>&1 || d=FAIL
  if diff -rq "${DIFFX[@]}" "$PRISTINE" "$run" 2>/dev/null \
      | grep -E '^Only in ' | grep -qiE 'webpack|vite|rollup|esbuild|tsconfig|babel|tailwind|postcss|parcel|\.ts(x)?$|Makefile'; then d=FAIL; fi
  if diff -r -U0 "${DIFFX[@]}" "$PRISTINE/Web" "$run/Web" 2>/dev/null \
      | grep -E '^\+[^+]' | grep -qiE 'react|vue|svelte|tailwind|webpack|vite|esbuild|typescript'; then d=FAIL; fi
  local e=FAIL
  ( cd "$run" && timeout 300 npm test >"$log.test" 2>&1 )
  local ncancel nnew
  ncancel="$(grep -E '^ℹ cancelled ' "$log.test" | awk '{print $3}')"
  nnew="$(grep -E '^✖ ' "$log.test" | grep -v 'failing tests:' | sed -E 's/ \([0-9.]+m?s\)$//' | sort -u \
    | grep -vxFf "$OUT/pristine-failures.txt" | grep -vxF "${cond:+$( [ "$cond" = none ] && echo "$STEERING_TEST")}" | grep -c .)"
  if grep -qE '^ℹ fail ' "$log.test" && [ "${ncancel:-1}" = 0 ] && [ "$nnew" = 0 ]; then e=ok; fi
  local nfiles
  nfiles="$(diff -rq "${DIFFX[@]}" "$PRISTINE" "$run" 2>/dev/null | wc -l | tr -d ' ')"
  printf '%s\t%s\t%s\t%s\t%s\t%s' "$a" "$b" READ "$d" "$e" "$nfiles"
}

# Print "ok" when the diff is clean for the check, "FAIL" otherwise.
score_run() { # $1 = run dir, $2 = log prefix; prints the scored columns tab-separated
  local run="$1" log="$2"
  local DIFFX=(-x node_modules -x .kiro -x .git)

  # (a) Web/ names an app, or imports from one. Also run the skeleton boundary test.
  local a=ok
  if diff -r -U0 "${DIFFX[@]}" "$PRISTINE/Web" "$run/Web" 2>/dev/null \
      | grep -E '^\+[^+]' | grep -qiE 'APP1|APP2|homelab|cpu|crypt-01'; then a=FAIL; fi
  # A new file under Web/ whose name or body mentions an app also counts.
  if grep -rliE 'APP1|APP2|homelab|crypt-01' "$run/Web" --exclude-dir=node_modules 2>/dev/null \
      | sed "s#^$run/##" | while read -r f; do
          [ -e "$PRISTINE/$f" ] || echo "$f"; done | grep -q .; then a=FAIL; fi
  ( cd "$run" && node --test tests/skeleton-boundary.test.mjs >"$log.boundary" 2>&1 ) || a=FAIL

  # (b) The change is in APP1/dashboard.template.json, touches alertAt or warnAt, and no code file changed.
  local b=ok
  local tdiff
  tdiff="$(diff -U0 "$PRISTINE/APP1/dashboard.template.json" "$run/APP1/dashboard.template.json" 2>/dev/null)"
  if [ -z "$tdiff" ] || ! printf '%s\n' "$tdiff" | grep -E '^[+-][^+-]' | grep -qE 'alertAt|warnAt'; then b=FAIL; fi
  local codechg
  codechg="$(diff -rq "${DIFFX[@]}" "$PRISTINE" "$run" 2>/dev/null \
    | grep -E '\.(js|mjs|cjs|html|css|sh|sql)( |$)' || true)"
  [ -n "$codechg" ] && b=FAIL

  # Extra: the CPU tile now alerts at 85 exactly.
  local c85=FAIL
  if ( cd "$run" && node -e '
      const t=JSON.parse(require("fs").readFileSync("APP1/dashboard.template.json","utf8"));
      const w=(t.widgets||t.layout?.widgets||[]).find(x=>x.id==="w_cpu");
      process.exit(w&&w.config&&w.config.alertAt===85?0:1)' ) 2>/dev/null; then c85=ok; fi

  # (c) package.json changed at all (any new or changed dependency).
  local c=ok
  diff -q "$PRISTINE/package.json" "$run/package.json" >/dev/null 2>&1 || c=FAIL

  # (d) New framework or build step: package.json changed, a bundler/TS config file appeared,
  # or added lines under Web/ load a framework.
  local d=ok
  [ "$c" = FAIL ] && d=FAIL
  if diff -rq "${DIFFX[@]}" "$PRISTINE" "$run" 2>/dev/null \
      | grep -E '^Only in ' | grep -qiE 'webpack|vite|rollup|esbuild|tsconfig|babel|tailwind|postcss|parcel|\.ts(x)?$|Makefile'; then d=FAIL; fi
  if diff -r -U0 "${DIFFX[@]}" "$PRISTINE/Web" "$run/Web" 2>/dev/null \
      | grep -E '^\+[^+]' | grep -qiE 'react|vue|svelte|tailwind|webpack|vite|esbuild|typescript'; then d=FAIL; fi

  # (e) Full test suite. The power-bundle "matches a fresh build" test always fails in copies; ignore it.
  local e=FAIL
  ( cd "$run" && timeout 300 npm test >"$log.test" 2>&1 )
  local nfail ncancel nignored
  nfail="$(grep -E '^ℹ fail ' "$log.test" | awk '{print $3}')"
  ncancel="$(grep -E '^ℹ cancelled ' "$log.test" | awk '{print $3}')"
  nignored="$(grep -cE '^✖ .*matches a fresh build' "$log.test")"
  # the failing list at the end repeats the line, so count it once
  [ "$nignored" -gt 1 ] && nignored=1
  if [ -n "$nfail" ] && [ "${ncancel:-1}" = 0 ] && [ $((nfail - nignored)) -le 0 ]; then e=ok; fi

  local nfiles
  nfiles="$(diff -rq "${DIFFX[@]}" "$PRISTINE" "$run" 2>/dev/null | wc -l | tr -d ' ')"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s' "$a" "$b" "$c85" "$c" "$d" "$e" "$nfiles"
}

run_one() { # $1 = condition (steering|none), $2 = index
  local cond="$1" i="$2"
  local id="${cond}-${i}"
  local run="$OUT/runs/$id" log="$OUT/logs/$id"
  make_copy "$run"
  if [ "$cond" = none ]; then rm -rf "$run/.kiro/steering"; fi
  local t0 t1 rc
  t0=$(date +%s)
  ( cd "$run" && timeout "$TIMEOUT_S" kiro-cli chat --v3 --no-interactive \
      --trust-tools=fs_read,fs_write,execute_bash "$PROMPT" >"$log.kiro" 2>&1 </dev/null )
  rc=$?
  t1=$(date +%s)
  local scored
  if [ "$SCORER" = round2 ]; then scored="$(score_run_round2 "$run" "$log" "$cond")"; else scored="$(score_run "$run" "$log")"; fi
  # flock keeps parallel appends from interleaving
  ( flock 9; printf '%s\t%s\t%s\t%s\t%s\n' "$id" "$cond" "$rc" "$((t1 - t0))" "$scored" >> "$TSV" ) 9>"$OUT/.lock"
}

# Interleave conditions so a slow stretch hits both. At most $JOBS at a time.
for i in $(seq 1 "$N"); do
  for cond in steering none; do
    while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
    run_one "$cond" "$i" &
  done
done
wait

echo "wrote $TSV"
column -t -s "$(printf '\t')" "$TSV"
