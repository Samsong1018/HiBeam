# Requirements Document

> **Retroactive spec.** The steering files in `.kiro/steering/` were rebuilt with Claude Code (see `docs/KIRO.md`, item 10). This spec was written afterwards, by a Kiro session that audited them. It states what the steering must keep true, and the tests in `tests/steering-accuracy-*.test.mjs` check it.

## Introduction

Every Kiro session in this repo loads the steering files first. If a file names a script that is gone, a hook that was renamed, or a rule the code does not follow, the session is steered wrong and nobody notices. This feature checks each concrete claim in the eight steering files against the repo, fixes the ones that are wrong or out of date, and adds tests so the next drift fails a test instead of misleading a session.

It changes the steering and adds tests. It does not change code. If a claim is false because the code breaks a rule the steering states on purpose, the steering stays as it is and the code issue goes into `results.md`.

Out of scope: judging whether a rule is a good one, the wording of the steering beyond its claims, the `.kiro/skills/` and `.kiro/agents/` text, and the other docs.

## Glossary

- **Claim**: a statement in a steering file that the repo can confirm or contradict: a path, an npm script, a hook, an agent, an MCP tool, an identifier, a CSS token, a `#name` reference, a count, or a naming rule.
- **Older files**: backend files written before the naming and brace rules. They keep their style.
- **Known code issue**: code that breaks a rule the steering states on purpose. It is listed in the test with a reason and reported in `results.md`.
- **Drift**: a claim that was true and no longer is, or never was.

## Requirements

### Requirement 1: Paths

**User Story:** As a Kiro session, I want every file and folder the steering names to exist, so I do not open or edit something that is not there.

#### Acceptance Criteria
1.1 EVERY file or folder named in backticks, in a `#[[file:...]]` line, or in the first column of the `structure.md` tree SHALL exist. A path that starts with a top-level repo name SHALL exist from the root. Any other path SHALL match the end of a path in the repo.
1.2 EVERY file or folder named in the description column of a tree row SHALL exist under that row's folder.
1.3 EVERY name a tree row lists as a member of its folder (for example the routes, the pages, the pure modules) SHALL exist in that folder.
1.4 `structure.md` SHALL list every top-level folder of the repo except `node_modules`, `.git`, `.github` and the ignored `.playwright-mcp`.
1.5 `structure.md` SHALL name every file in `Web/backend/lib/routes/` and `Web/frontend/pages/`.

### Requirement 2: Commands

**User Story:** As a Kiro session, I want the commands in the steering to run, so "run `npm run check`" never fails because the script is gone.

#### Acceptance Criteria
2.1 EVERY `npm run <name>` and `npm test` named in the steering SHALL be a script in `package.json`.
2.2 `tech.md` SHALL name `serve`, `check` and `test`, and each row of its command table SHALL describe what the script does: the port is 8000, `check` runs `node --check`, `test` runs the whole `tests/*.test.mjs` set.
2.3 THE Node version in `tech.md` SHALL not be higher than the one the Dockerfile uses or the one running the tests.

### Requirement 3: Hooks and agents

**User Story:** As a Kiro session, I want the hooks and agents the steering relies on to exist and behave as described.

#### Acceptance Criteria
3.1 EVERY hook named as "`<name>` hook" SHALL have a file `.kiro/hooks/<name>.json`.
3.2 EVERY agent named as "`<name>` agent" SHALL have `.kiro/agents/<name>.json` and `.md`.
3.3 `api-contract-sync` SHALL run on save and its matcher SHALL match every file in `Web/backend/lib/routes/`. `guard-tool-use` SHALL be a `PreToolUse` hook whose script has an `.env` rule.
3.4 `product.md` SHALL keep the skeleton rule, and the hook `skeleton-boundary-on-save` and the test `tests/skeleton-boundary.test.mjs` SHALL exist. This spec does not repeat what that test checks.

### Requirement 4: MCP tools

**User Story:** As a Kiro session, I want the tool names and the approval rules in `mcp.md` to match the server, so I do not call a tool that is gone or expect a click that does not come.

#### Acceptance Criteria
4.1 EVERY snake_case tool name in the steering SHALL be registered in `mcp/hibeam-server.mjs`, and every pattern such as `create_*` SHALL match at least one registered tool.
4.2 THE list of read-only tools in `mcp.md` SHALL equal `autoApprove` for the `hibeam` server in `.kiro/settings/mcp.json`, and the number word in front of the list SHALL equal its length.
4.3 EVERY registered tool SHALL be either in `autoApprove` or one that `mcp.md` says waits for approval, and never both.
4.4 EVERY step in the loop in `mcp.md` SHALL name a real tool.

### Requirement 5: Naming and braces

**User Story:** As a Kiro session writing new backend code, I want to know which files the naming rules cover, so I follow them where they apply and do not reformat files where they do not.

#### Acceptance Criteria
5.1 `backend.md` SHALL have an "Older files" section that lists, in backticks, the backend files that predate the rules. EVERY file listed SHALL exist and SHALL still be in the older style.
5.2 EVERY other file under `Web/backend/` and `mcp/` SHALL use Allman braces for functions and blocks.
5.3 IN those files, top-level functions SHALL be PascalCase, plain parameters SHALL be `pName`, and indented locals SHALL be `tmpName` or `libName`.
5.4 A file that breaks 5.2 or 5.3 and is not an older file SHALL be a known code issue in the test. A known code issue that is fixed SHALL fail the test until it is removed from the list.
5.5 `server.js` SHALL use the `libName` and `_name` prefixes `backend.md` says it uses, and the MCP server SHALL use `_name`.

### Requirement 6: Identifiers, tokens, references and front matter

**User Story:** As a Kiro session, I want the functions, CSS tokens and `#` references the steering mentions to be real.

#### Acceptance Criteria
6.1 EVERY capitalised, underscored, dotted or `()` identifier in backticks SHALL appear in the source under `Web/`, `mcp/`, `sdk/`, `tools/`, `APP1/`, `APP2/`, `.kiro/hooks/` or `power-hibeam/`. The naming examples in `backend.md` are exempt.
6.2 EVERY CSS custom property in backticks SHALL be defined in `Web/frontend/style/style.css`.
6.3 EVERY `#name` SHALL be a steering file with `inclusion: manual`. EVERY `fileMatch` pattern SHALL match at least one file. `product`, `structure` and `tech` SHALL be the only `always` files.
6.4 THE pure modules listed in `frontend.md` and in `structure.md` SHALL be the same list. EACH SHALL exist, SHALL use no DOM global, and SHALL be imported by a test.
6.5 THE statements the steering makes about the code SHALL hold: `h()` and `normalizeDashboard()` are exported, every CDN script has `integrity` and `crossorigin`, no backend file other than `api.js` calls `fetch(`, the SQL row cap is 100, `BuildDefinition` and `.strict()` exist.
6.6 `product.md` SHALL describe the 30s refresh as a per-widget option that is off by default, because that is what `widget-types.js` says.

### Requirement 7: Test conventions

**User Story:** As a Kiro session writing a property test, I want the naming and header rules in `testing.md` to be the ones the existing tests follow.

#### Acceptance Criteria
7.1 `testing.md` SHALL say which short prefixes older property tests use in place of the spec folder name. EVERY listed prefix SHALL be used by a test and SHALL not be a spec folder.
7.2 EVERY property test SHALL have a header whose `Property <N>` equals the `p<N>` in its file name, except the ones listed as known issues.
7.3 EVERY property test's `<spec>` SHALL be a spec folder, or a listed short prefix whose first word is part of the header's spec name.
7.4 EVERY property test SHALL have a `Validates: Requirements` line and import `node:assert/strict`, except the ones listed as known issues.

### Requirement 8: The checks themselves

**User Story:** As the team, I want to know the checks catch drift, not only that they pass today.

#### Acceptance Criteria
8.1 EACH claim SHALL be its own test, so a failure names the claim.
8.2 THE claim extractor and the matchers SHALL be tested on generated input, so they do not silently skip claims.
8.3 A set of 8 to 12 mutants, each introducing one realistic drift into a scratch copy of the steering, SHALL be saved in `tools/mutants/steering-accuracy.json`, and the result SHALL be reported.
8.4 THE test results before and after the fixes SHALL be recorded in `results.md`, with each wrong or out-of-date claim shown as old and new text.
