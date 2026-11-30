Baseline: scratch copy made before any power-packaging test existed. Existing suite only (tests/power-bundle.test.mjs). The copy had its power bundle rebuilt first, because the copy's node_modules is a symlink and that changes path comments in the bundle.

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | power-hibeam/mcp.json | delete_dashboard added to autoApprove | no tests | no tests |
| 2 | power-hibeam/mcp.json | generate_dashboard (saves boards) added to autoApprove | no tests | no tests |
| 3 | power-hibeam/mcp.json | autoApprove read tool misspelt | no tests | no tests |
| 4 | power-hibeam/mcp.json | launcher points at a file that does not exist | no tests | no tests |
| 5 | power-hibeam/mcp.json | cwd is an absolute local path | no tests | no tests |
| 6 | power-hibeam/README.md | README tool count says 18 | no tests | no tests |
| 7 | power-hibeam/README.md | README Tools section drops lint_dashboard | no tests | no tests |
| 8 | tools/build-power.mjs | build no longer pins absWorkingDir | no tests | survived |
| 9 | tools/build-power.mjs | playwright no longer external | no tests | killed |
| 10 | tools/build-power.mjs | power default URL changed to localhost | no tests | killed |
| 11 | power-hibeam/plugin.json | plugin license changed | no tests | no tests |
| 12 | tools/build-power.mjs | build target raised to node22 (README says Node 20) | no tests | survived |

Mutants run: 12 of 12

| Outcome | Count |
|---|---|
| Killed by property tests only | 0 |
| Killed by example tests only | 2 |
| Killed by both | 0 |
| Killed by neither (survived) | 10 |

Note: the runner shows "no tests" for the manifest and README mutants because power-bundle.test.mjs reads them through a read() wrapper the runner does not see. Running that test file by hand on each mutant: killed 4 (launcher path) and 11 (license); survived 1, 2, 3, 5, 6, 7.
