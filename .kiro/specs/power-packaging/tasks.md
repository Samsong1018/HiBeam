# Implementation Plan: Power Packaging

## Overview

This is a retroactive spec. The packaging already exists, so these tasks add tests and measure them. They do not build the packaging. The language is JavaScript (ES modules, `.mjs` tests) on `node:test`, `node:assert/strict` and `fast-check`.

Order of work: write the mutants and measure the current suite (before), write the property tests, fix any bug they find, measure again (after), write `results.md`, then run the full suite.

## Code style note
Tests are `.mjs` with camelCase and K&R braces. No database and no network. Property files are named `tests/power-packaging-p<N>-<topic>.test.mjs` and open with the two comment lines from the testing rule.

## Edit limits
- Allowed for fixes: `tools/build-power.mjs`, `power-hibeam/plugin.json`, `power-hibeam/mcp.json`, `power-hibeam/README.md`, `power-hibeam/skills/**`. `power-hibeam/server.mjs` changes only through `npm run build:power`.
- Never edit `mcp/hibeam-server.mjs`. If a fix needs a change there, describe it in `results.md`.
- Never edit `package.json`, the repo root `README.md`, `docs/`, `.env` or `mcp/.env`.

## Tasks

- [x] 1. Mutants and the "before" mutation score
  - [x] 1.1 Write `tools/mutants/power-packaging.json`: 12 mutants in the `{ file, find, replace, note }` shape from the design table, each `find` matching exactly once
    - Cover the auto-approve list (add a write tool, misspell a read tool), the launcher path and `cwd`, the README count and Tools section, and `build-power.mjs` (`absWorkingDir`, `external`, `POWER_DEFAULT_URL`, `target`), plus the `plugin.json` license
    - _Requirements: 8.2, 8.3_
  - [x] 1.2 Run the baseline on a scratch copy and save the table
    - `rsync -a` the tree into a new folder under `/tmp/claude-1000/-home-dev-Desktop-Dev-KiroweenHackathon/f80e4bc9-7c86-4c94-9e75-9f4714f42999/scratchpad/kiro4/copies/`, excluding `node_modules`, `.git`, `.env` and `mcp/.env`
    - Symlink `node_modules` into the copy, then run `node tools/mutation-experiment.mjs --root <copy> --mutants tools/mutants/power-packaging.json`
    - Make the copy before any new test file exists, so the table shows what the existing suite catches
    - Save the table to `.kiro/specs/power-packaging/mutation-before.md`
    - _Requirements: 8.1, 8.5_

- [x] 2. Shared helper and property tests
  - [x] 2.1 Create `tests/power-packaging-helpers.mjs`
    - Export `registeredTools`, `READ_ONLY`, `WRITE_TOOLS`, `toolMentions`, `NON_TOOL_TERMS`, `autoApproveOf`, `scanSecrets`, `scanLocalPaths`, `resolvePluginRoot`, and the pure checks the properties call (`isSafeAutoApprove`, `statedCountOk`, `unknownToolMentions`)
    - `registeredTools` throws when it finds no tool. Scanners return kinds and indexes, never matched values
    - Name `mcp.json`, `plugin.json`, `README.md` and `build-power.mjs` on read lines here so the mutation runner links them to these tests
    - _Requirements: 2.2, 3.3, 4.5, 7.7, 8.2_
  - [x] 2.2 Property 1: registered tools are found and match the running bundle
    - **Property 1: Registered tools are found and match the running bundle**
    - **Validates: Requirements 2.2, 2.3, 2.4**
    - `tests/power-packaging-p1-registered-tools.test.mjs`. Arbitraries: lists of generated names including duplicates, a single name, and an empty list (must throw). Finish with the real file (19 names)
  - [x] 2.3 Property 2: auto-approve never contains a write tool
    - **Property 2: Auto-approve never contains a write tool**
    - **Validates: Requirements 4.1, 4.4, 4.5**
    - `tests/power-packaging-p2-auto-approve-safe.test.mjs`. Arbitraries: `fc.subarray` of the tool list, including the empty set, the full set and every single write tool alone. Finish with the real `mcp.json`
  - [x] 2.4 Property 3: auto-approve lists are well formed
    - **Property 3: Auto-approve lists are well formed**
    - **Validates: Requirements 4.1, 4.2, 4.3**
    - `tests/power-packaging-p3-auto-approve-shape.test.mjs`. Arbitraries: lists mixing real names, near-miss misspellings and duplicates. Finish with the real list (11 names, equal to `READ_ONLY`)
  - [x] 2.5 Property 4: a stated tool count matches the count of registered tools
    - **Property 4: A stated tool count matches the count of registered tools**
    - **Validates: Requirements 3.1, 4.6**
    - `tests/power-packaging-p4-tool-count.test.mjs`. Arbitraries: N from 0 to 99 (boundaries 0, 1, 9, 10, 99), list lengths around N. Finish with the real README and SKILL
  - [x] 2.6 Property 5: a Tools section lists every tool exactly once
    - **Property 5: A Tools section lists every tool exactly once**
    - **Validates: Requirements 3.2**
    - `tests/power-packaging-p5-tools-section.test.mjs`. Arbitraries: each name mentioned 0, 1 or 2 times, and names that are prefixes of other names. Finish with the real README Tools section
  - [x] 2.7 Property 6: tool-like code words are real tools
    - **Property 6: Tool-like code words are real tools**
    - **Validates: Requirements 3.3, 3.4**
    - `tests/power-packaging-p6-tool-mentions.test.mjs`. Arbitraries: prose with code-formatted words from tools, `NON_TOOL_TERMS` and generated `snake_case` words. Finish with the real README, SKILL and `plugin.json`
  - [x] 2.8 Property 7: the launcher path stays inside the power folder
    - **Property 7: The launcher path stays inside the power folder**
    - **Validates: Requirements 5.3, 5.5**
    - `tests/power-packaging-p7-launcher-path.test.mjs`. Arbitraries: folder names with spaces, dots, `$`, braces and Unicode (no `/`, no `..` segment), and args with absolute paths and `..`. Finish with the real `mcp.json`
  - [x] 2.9 Property 8: the secret scan finds every planted shape and nothing in clean text
    - **Property 8: The secret scan finds every planted shape and nothing in clean text**
    - **Validates: Requirements 7.2, 7.6, 7.7**
    - `tests/power-packaging-p8-secret-scan.test.mjs`. Arbitraries: prose with a planted shape at the start, middle and end, placeholders and empty `password=` as clean text. Assert results never contain the planted value. Finish with the real Bundle and Manifests
  - [x] 2.10 Property 9: the local-path scan finds every planted path
    - **Property 9: The local-path scan finds every planted path**
    - **Validates: Requirements 7.1, 7.3, 7.4, 7.7**
    - `tests/power-packaging-p9-local-path-scan.test.mjs`. Arbitraries: absolute paths, and generated env file text with values of length 7, 8 and longer. Skip a missing env file. Finish with the real Bundle against the repo root, `os.homedir()` and existing env values
  - [x] 2.11 Example tests in `tests/power-packaging-examples.test.mjs`
    - Cover 1.2, 1.3 (restore `cwd` and remove the temp folder in `finally`), 2.2 against a started bundle copy with `HIBEAM_BASE_URL` set to `http://127.0.0.1:9`, 3.4 to 3.6, 5.1 to 5.4, 5.6, 5.7, 6.1, 6.3 to 6.6, 7.5 and 7.6
    - Kill the child process in `finally`, 10 second timeout
    - _Requirements: 1.2, 1.3, 2.2, 3.4, 3.5, 3.6, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 6.1, 6.3, 6.4, 6.5, 6.6, 7.5, 7.6, 8.2_

- [x] 3. Fix what the properties find
  - [x] 3.1 Run `node --test tests/power-packaging-*.test.mjs`. For each failure, decide whether it is a test bug or a packaging bug, and fix the packaging bug inside the edit limits
    - Rebuild the bundle with `npm run build:power` when `build-power.mjs` or the source changes
    - If the fix needs a change in `mcp/hibeam-server.mjs`, do not edit it. Write the needed change down for `results.md`
    - If nothing fails, record a null finding for `results.md`
    - _Requirements: 1.4, 2.2, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 5.3, 5.5, 7.2, 7.4_
  - [x] 3.2 For each packaging bug fixed, add a unit test that pins the shrunk counterexample, in `tests/power-packaging-examples.test.mjs`
    - Skip this task when 3.1 found no bug
    - _Requirements: 8.2_

- [x] 4. Run the same mutants on a fresh scratch copy and save the "after" table
  - Make a new folder under the same `copies/` path (new name), `rsync -a` with the same excludes, symlink `node_modules`, run the same `tools/mutation-experiment.mjs` command
  - Save the table to `.kiro/specs/power-packaging/mutation-after.md`
  - For each mutant record whether the property tests, the example tests, both or neither killed it. For any mutant that survives, add a test to `tests/power-packaging-*` and rerun
  - _Requirements: 8.2, 8.3_

- [x] 5. Write `.kiro/specs/power-packaging/results.md`
  - List the nine properties and their files
  - For each bug found, give the shrunk counterexample and the fix, or state a null finding. Include any change needed in `mcp/hibeam-server.mjs`
  - Give before and after mutation scores, split into killed by property tests, killed by example tests, both, and neither
  - Use plain short sentences, no em dashes
  - _Requirements: 8.2, 8.3_

- [x] 6. Final check: `npm run check && npm test`
  - Rebuild the power bundle if `tests/power-bundle.test.mjs` says it is stale
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 8.5_

## Notes

- The property and example tests are not marked optional. They are the point of this spec.
- Review by the `security-reviewer` agent before commit (Requirement 8.4) is a manual step and is not a task here.
- Each property file ends by running its check on the real files, so a packaging change that breaks a rule fails the suite.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8", "2.9", "2.10"] },
    { "id": 4, "tasks": ["2.11"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6"] }
  ]
}
```
