After: fresh scratch copy of the working tree with the new tests. node_modules was copied, not symlinked (a symlink put /home/dev paths into the bundle comments and failed the path scan in the copy). tests/steering-accuracy-*.test.mjs were deleted in the copy only: they belong to another session, they fail in the real tree too, and they name mcp.json, so they turned the baseline red.

| # | File | Mutant | Property suite | Example suite |
|---|---|---|---|---|
| 1 | power-hibeam/mcp.json | delete_dashboard added to autoApprove | killed | survived |
| 2 | power-hibeam/mcp.json | generate_dashboard (saves boards) added to autoApprove | killed | survived |
| 3 | power-hibeam/mcp.json | autoApprove read tool misspelt | killed | survived |
| 4 | power-hibeam/mcp.json | launcher points at a file that does not exist | killed | killed |
| 5 | power-hibeam/mcp.json | cwd is an absolute local path | killed | killed |
| 6 | power-hibeam/README.md | README tool count says 18 | killed | survived |
| 7 | power-hibeam/README.md | README Tools section drops lint_dashboard | killed | survived |
| 8 | tools/build-power.mjs | build no longer pins absWorkingDir | survived | killed |
| 9 | tools/build-power.mjs | playwright no longer external | survived | killed |
| 10 | tools/build-power.mjs | power default URL changed to localhost | survived | killed |
| 11 | power-hibeam/plugin.json | plugin license changed | survived | killed |
| 12 | tools/build-power.mjs | build target raised to node22 (README says Node 20) | survived | killed |

Mutants run: 12 of 12

| Outcome | Count |
|---|---|
| Killed by property tests only | 5 |
| Killed by example tests only | 5 |
| Killed by both | 2 |
| Killed by neither (survived) | 0 |
