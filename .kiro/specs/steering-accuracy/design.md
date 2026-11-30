# Design Document

## Overview

The tests read the eight steering files, turn them into a list of claims, and check each claim against the repo. They need no database and no network. One helper module does the reading, so all seven test files share the same idea of what a claim is.

```
.kiro/steering/*.md ──▶ ExtractClaims() ──▶ [{ kind, value, file, ... }]
                                                │
   path / under / member ──▶ repo tree          │
   npm ──▶ package.json scripts                 │  one test() per claim
   hook / agent ──▶ .kiro/hooks, .kiro/agents   │
   tool / toolglob / readonlyList ──▶ mcp/hibeam-server.mjs, .kiro/settings/mcp.json
   ident / css / ref ──▶ source text, style.css, other steering files
```

The steering text is the thing that changes under test, so every steering file name appears on its own line in the helper. That is how `tools/mutation-experiment.mjs` knows these tests reach each file.

## Components

### `tests/steering-accuracy-claims.mjs` (helper, not a test)
- `ReadSteering()`, `ListTree()`, `PathExists()`, `LooksLikePath()`: reading and path matching. A path that starts with a top-level repo name is checked from the root. Any other path (`lib/envelope.js`, `source-connector.js`) matches the end of a path in the tree.
- `ExtractClaims(name, text)` returns `{ claims, front, blocks, prose }`. It splits off the front matter, takes fenced blocks without a language as tree listings and ignores fenced code samples, and reads the backticks in the rest.
- Backtick classification, in order: `npm ...` (script), `#name` (reference), `--token` (CSS), `snake_case` (tool), `name_*` (tool pattern), path, identifier. An identifier needs a capital, an underscore, a dot or a trailing `()`, so plain words like `sum` are not looked up. "`<x>` hook" and "`<x>` agent" give hook and agent claims. "N tools that only read (...)" gives a list claim with its count.
- Tree rows: the first column is a path claim. File names and folders in the description are `under` claims against the row's folder. For rows that end in `/`, a leading comma list or a list in parentheses gives `member` claims.
- Style checkers: `IsKnrLine`, `IsPascalCase`, `FunctionDeclarations`, `BadLocals`, `StripComments`.
- Repo readers: `PackageScripts`, `HookFileNames`, `McpToolNames`, `AutoApproveList`, `CodeCorpus`.

### Test files, one per property

| File | Property | Style |
|---|---|---|
| `steering-accuracy-p1-paths.test.mjs` | 1: every path named exists; nothing real is left unlisted | Example test per claim, plus fast-check on the path matcher |
| `steering-accuracy-p2-commands.test.mjs` | 2: every npm script and command is real | Example test per claim, plus fast-check on the script extractor |
| `steering-accuracy-p3-hooks.test.mjs` | 3: hooks and agents exist and behave as described | Example tests, plus fast-check on the hook and agent extractor |
| `steering-accuracy-p4-mcp-tools.test.mjs` | 4: tool names and approval rules match the server | Example test per claim, plus fast-check over the real tool list and over generated names |
| `steering-accuracy-p5-naming.test.mjs` | 5: naming and brace rules hold where the steering says they apply | Example test per file, plus fast-check on the style checkers |
| `steering-accuracy-p6-references.test.mjs` | 6: identifiers, CSS tokens, references, front matter, pure modules, statements about the code | Example test per claim, plus fast-check on the extractor over arbitrary text |
| `steering-accuracy-p7-test-conventions.test.mjs` | 7: the test naming and header rules match the tests | Example test per file, plus fast-check on the name and header parsers |

Where a generated input makes sense (the extractors, the path matcher, the style checkers and the name parsers), the test uses fast-check. The claims themselves are checked by plain example tests, because each one is a fact about one file and there is no input to vary. Generated segments are filtered so they cannot look like the thing the test says is absent (for example a segment `p3` in a test file name, or a parameter that already starts with `p` and a capital).

### What is not tested, on purpose
- The skeleton rule itself (no import from `APP1/` or `APP2/` into `Web/`, and the reverse). `tests/skeleton-boundary.test.mjs` already checks it. The only check here is that `product.md` still states the rule and that the hook and test exist.
- Prose. A sentence like "approval is per tool, not per argument" is not a claim a script can confirm, so it is listed in `results.md` under "could not check".

## Known code issues

Code that breaks a rule the steering states on purpose is not excused by rewriting the steering. It is listed in `KNOWN_CODE_ISSUES` (p5) or `KNOWN_TEST_ISSUES` (p7) with the rule it breaks, and reported in `results.md`. A test fails if a listed issue no longer exists, so the list cannot go stale.

## Mutation check

`tools/mutants/steering-accuracy.json` holds mutants in the format `tools/mutation-experiment.mjs` reads (`file`, `find`, `replace`, `note`). Each one changes a single claim in a scratch copy of the steering: a script name, a path, a hook, a tool, a count, a prefix. The experiment runs the property suite (`steering-accuracy-p*.test.mjs`) and counts a mutant as killed when it goes red. It runs on a copy in the scratch folder, never on the repo.

## Fixes

Each wrong or out-of-date claim is fixed in the steering, to match the code. The rules are in `backend.md` (scope of the naming rules, the older-files list), `structure.md` (missing folders, routes and connectors), `frontend.md` (pure module list), `product.md` (the refresh claim), and `testing.md` (the short prefixes). The old and new text is in `results.md`.

## Error handling

A claim the extractor cannot classify is ignored, not failed. The "enough claims" tests (at least 40 paths, 12 identifiers, 6 CSS tokens) make sure a broken extractor fails loudly instead of checking nothing.
