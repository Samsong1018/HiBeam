# Results: power-packaging

## Properties

| # | File | What it checks |
|---|---|---|
| 1 | tests/power-packaging-p1-registered-tools.test.mjs | registeredTools finds every registered name, sorted, no repeats, and throws on an empty list. The real server has 19. |
| 2 | tests/power-packaging-p2-auto-approve-safe.test.mjs | A list is safe exactly when it has no write tool, over generated subsets. Every registered tool is read-only or write, never neither. The real list is the 11 read-only tools. |
| 3 | tests/power-packaging-p3-auto-approve-shape.test.mjs | Unknown names and duplicates are reported exactly when present. The real list has 11 distinct registered names. |
| 4 | tests/power-packaging-p4-tool-count.test.mjs | A stated "N tools" is accepted exactly when N equals the real count. The README states 19. |
| 5 | tests/power-packaging-p5-tools-section.test.mjs | Every name is in the README Tools section exactly once, including names that are prefixes of other names. |
| 6 | tests/power-packaging-p6-tool-mentions.test.mjs | Code-formatted snake_case words that are not registered tools are reported. The README, SKILL and plugin description have none. |
| 7 | tests/power-packaging-p7-launcher-path.test.mjs | The plugin-root substitution is exact for odd folder names (dollar-ampersand, spaces, Unicode), and the inside check rejects absolute and parent-folder paths. The real mcp.json file path exists. |
| 8 | tests/power-packaging-p8-secret-scan.test.mjs | Planted secret shapes are found at the start, middle and end. Clean text and placeholders give nothing. Results are kind names only. The real bundle and manifests are clean. |
| 9 | tests/power-packaging-p9-local-path-scan.test.mjs | Planted absolute paths and env values (lengths 7, 8 and more) are found, and absent ones are not. The real bundle and manifests hold no repo path, home path or env value. |

Example tests are in tests/power-packaging-examples.test.mjs: repeatable rebuild, build from another working directory, shebang and notice lines, Node target, default URL line, skill front matter, manifest fields, folder contents, the started bundle lists the registered tools, and the HIBEAM_BASE_URL override.

Not generated, on purpose: the rebuild checks (no input space) and the default-URL fallback when HIBEAM_BASE_URL is unset. That one would need the public site, and the tests use no network. It is covered by reading the compiled DEFAULT_BASE_URL line.

## Bugs found in the packaging

Null. No property or example failed against tools/build-power.mjs, the manifests, the README, the skill or the bundle. No packaging file was changed and power-hibeam/server.mjs was not rebuilt. No change is needed in mcp/hibeam-server.mjs. Task 3.2 (a unit test pinning a counterexample) had nothing to pin and was skipped.

## Problems found in the spec and the tests (all fixed)

- Requirement 1.6 said the notice is the first line of the bundle. The first line is the shebang and the notice is line 2. The requirement was corrected.
- Requirement 7.1 said no .env value may appear in the bundle. mcp/.env sets HIBEAM_BASE_URL to the public default URL, which is meant to be in the bundle, so the real-file check failed on it. The requirement now exempts the Default URL.
- The first version of the 1.3 example (build after process.chdir) did not catch removing absWorkingDir, because esbuild reads the working directory once per process. It now builds in a child process started in a temp folder.
- Property 8 failed once on "Authorization: Bearer" followed by generated prose, because the prose became the token. The scan was right and the generator was wrong. Fixed in the test.

## Observation, not a bug

The bundle's path comments depend on where node_modules is. With node_modules as a symlink to a folder outside the repo, the comments carry paths such as ../../home/dev/..., so the bundle differs from the committed one and contains the home path. In a normal checkout node_modules is inside the repo and the real bundle is clean. The scratch copies hit this, so the after copy has a copied node_modules.

## Mutation scores (12 mutants, tools/mutants/power-packaging.json)

| Outcome | Before | After |
|---|---|---|
| Killed by property tests only | 0 | 5 |
| Killed by example tests only | 2 | 5 |
| Killed by both | 0 | 2 |
| Killed by neither | 10 | 0 |

Before, the runner showed 7 mutants as "no tests" because tests/power-bundle.test.mjs reads the manifests through a wrapper the runner does not see. Run by hand, that file kills mutants 4 and 11 and misses 1, 2, 3, 5, 6 and 7. So the real baseline was 4 killed (4, 9, 10, 11) and 8 surviving.

After, by mutant:

- Property only: 1 (add delete_dashboard), 2 (add generate_dashboard), 3 (misspelt read tool), 6 (README says 18), 7 (README drops lint_dashboard).
- Examples only: 8 (no absWorkingDir), 9 (playwright not external), 10 (default URL), 11 (license), 12 (Node target).
- Both: 4 (launcher path), 5 (absolute cwd).

Tables: mutation-before.md and mutation-after.md. The after run needed the two scratch-copy adjustments written at the top of that file.

## Other

- npm run build:power was not run. The real bundle was fresh at the start and nothing it is built from was changed by this work.
- tests/steering-accuracy-p1-paths and -p2-commands (another session) have 2 failing tests about structure.md. They are outside this area.
