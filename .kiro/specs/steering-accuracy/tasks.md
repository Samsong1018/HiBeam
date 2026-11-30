# Implementation Plan: Steering Accuracy

## Code style note
The tests follow the backend naming (`tmpVar`, `pParam`, PascalCase functions, Allman braces), as `tests/kiro-hooks.test.mjs` does. No code under `Web/`, `APP1/`, `APP2/`, `mcp/` or `tools/` changes. Only the steering, this spec, the tests and the mutants file are edited.

## Tasks

- [x] 1. Audit
  - [x] 1.1 List every concrete claim in the eight steering files and mark it true, out of date or wrong against the repo
    - _Requirements: 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.1_ · `results.md`
  - [x] 1.2 Decide which claims a test can check and which cannot
    - _Requirements: 8.1_ · `design.md`

- [x] 2. The claim helper
  - [x] 2.1 `tests/steering-accuracy-claims.mjs`: reading, claim extraction, path matching, repo readers, style checkers
    - _Requirements: 8.1, 8.2_

- [x] 3. Property tests
  - [x] 3.1 Property 1: every path named exists, nothing real is left unlisted
    - **Property 1** · **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5** · `tests/steering-accuracy-p1-paths.test.mjs`
  - [x] 3.2 Property 2: every npm script and command is real
    - **Property 2** · **Validates: Requirements 2.1, 2.2, 2.3** · `tests/steering-accuracy-p2-commands.test.mjs`
  - [x] 3.3 Property 3: hooks and agents exist and behave as described
    - **Property 3** · **Validates: Requirements 3.1, 3.2, 3.3, 3.4** · `tests/steering-accuracy-p3-hooks.test.mjs`
  - [x] 3.4 Property 4: tool names and approval rules match the server
    - **Property 4** · **Validates: Requirements 4.1, 4.2, 4.3, 4.4** · `tests/steering-accuracy-p4-mcp-tools.test.mjs`
  - [x] 3.5 Property 5: naming and brace rules hold where the steering says they apply
    - **Property 5** · **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5** · `tests/steering-accuracy-p5-naming.test.mjs`
  - [x] 3.6 Property 6: identifiers, CSS tokens, references, front matter, pure modules, statements about the code
    - **Property 6** · **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6** · `tests/steering-accuracy-p6-references.test.mjs`
  - [x] 3.7 Property 7: test naming and header rules match the tests
    - **Property 7** · **Validates: Requirements 7.1, 7.2, 7.3, 7.4** · `tests/steering-accuracy-p7-test-conventions.test.mjs`

- [x] 4. Before
  - [x] 4.1 Run the new tests against the original steering (in a scratch copy) and record the failures
    - _Requirements: 8.4_ · `results.md`

- [x] 5. Fix the steering
  - [x] 5.1 `backend.md`: scope of the naming rules, "Older files" section, `libName` only in `server.js`
    - _Requirements: 5.1, 5.5_
  - [x] 5.2 `structure.md`: routes `demo` and `ingest`, connectors, `.kiro/hooks/`, `.kiro/agents/`, `tools/`, `docs/`, `screenshot.mjs`, `lint` in the pure list
    - _Requirements: 1.3, 1.4, 1.5, 6.4_
  - [x] 5.3 `frontend.md`: add `table-format.js` and `lint.js` to the pure modules
    - _Requirements: 6.4_
  - [x] 5.4 `product.md`: the refresh is per widget and off by default
    - _Requirements: 6.6_
  - [x] 5.5 `testing.md`: `<spec>` is the spec folder, and the six short prefixes
    - _Requirements: 7.1, 7.3_

- [x] 6. After: run the new tests against the fixed steering and record the result
  - _Requirements: 8.4_

- [x] 7. Mutation check
  - [x] 7.1 Write 8 to 12 steering mutants in `tools/mutants/steering-accuracy.json`
    - _Requirements: 8.3_
  - [x] 7.2 Run `tools/mutation-experiment.mjs` on a scratch copy and record how many the tests catch
    - _Requirements: 8.3_

- [x] 8. `results.md`
  - _Requirements: 8.4_

- [x] 9. Checkpoint: `npm run check && npm test`
