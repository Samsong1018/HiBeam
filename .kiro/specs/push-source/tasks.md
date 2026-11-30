# Implementation Plan: Push Source

## Code style note
Backend and agent code use the backend style: `tmp` locals, `p` parameters, PascalCase functions, Allman braces. Frontend files use normal camelCase and K&R braces.

## Tasks

- [x] 1. Limits and token helper
  - [x] 1.1 Add the `INGEST_*` constants to `lib/limits.js`
    - _Requirements: 4.7_
  - [x] 1.2 Add `tokenMatches` to `lib/tokens.js` (constant-time, dummy hash for unknown ids)
    - _Requirements: 2.3, 3.2_
  - [x]* 1.3 Property test: token check
    - **Property 4** · **Validates: Requirements 2.3** · `tests/push-source-p4-token.test.mjs`

- [x] 2. Validator
  - [x] 2.1 Add `push` to `SOURCE_TYPES`, make `key` optional for it, add `validatePushBody`
    - _Requirements: 1.3, 4.2, 4.3, 4.4_
  - [x]* 2.2 Property test: totality and round trip
    - **Property 1** · **Validates: Requirements 4.2, 4.3, 4.4, 8.1** · `tests/push-source-p1-validator.test.mjs`
  - [x]* 2.3 Property test: limits are exact
    - **Property 2** · **Validates: Requirements 4.2** · `tests/push-source-p2-limits.test.mjs`

- [x] 3. Storage and connector
  - [x] 3.1 Migration `003_push_sources.sql` and `schema.sql`
    - _Requirements: 1.1, 2.4_
  - [x] 3.2 Repo functions: `createPush`, `getPushAuth`, `savePush`, `getPush`, `setPushToken`
    - _Requirements: 1.1, 1.5, 2.1_
  - [x] 3.3 `lib/connectors/push.js` and the `push` handler in `source-connector.js`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x]* 3.4 Property test: snapshot read-back
    - **Property 3** · **Validates: Requirements 5.2, 5.3** · `tests/push-source-p3-readback.test.mjs`

- [x] 4. Routes
  - [x] 4.1 Ingest limiters in `lib/security.js`
    - _Requirements: 4.5, 4.6_
  - [x] 4.2 `lib/routes/ingest.js` and the mount in `server.js`
    - _Requirements: 2.1, 2.2, 2.5, 2.6, 2.7, 3.1, 3.3, 3.4, 4.1_
  - [x] 4.3 Create and regenerate in `lib/routes/sources.js`
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6_
  - [x] 4.4 Unit and integration tests: 401 sameness, limits at their boundaries, rate limiters, regenerate, rotation during an upload, id spelling, POST then read back
    - _Requirements: 2.6, 2.7, 3.1, 4.1–4.6, 8.2, 8.3, 8.4_

- [x] 5. Editor UI
  - [x] 5.1 `push` source type, API calls, one-time token reveal, regenerate action
    - _Requirements: 6.1–6.4_

- [x] 6. APP1 agent
  - [x] 6.1 `APP1/agent/push.mjs` and the `--push` mode in `agent.mjs`
    - _Requirements: 7.1–7.7_
  - [x]* 6.2 Unit tests for argument parsing, the https rule, the body and failure handling
    - _Requirements: 7.2–7.5_ · `tests/app1-push.test.mjs`

- [x] 7. Docs
  - [x] 7.1 README and `APP1/README.md`: what push is, how to use it, the limits
  - [x] 7.2 `.env.example` for the agent: `HIBEAM_PUSH_TOKEN`

- [x] 8. Checkpoint: `npm run check && npm test` pass

- [x] 9. Review before the live server
  - [x] 9.1 Run the `security-reviewer` agent on the diff and fix what it finds
    - _Requirements: 8.5_
  - [x] 9.2 Apply `003_push_sources.sql` to the live database, deploy, and push once from the real server (done by the owner, not by an agent)
    - Nov 29: migration applied and push confirmed live by the owner. A second `security-reviewer` pass found no Critical or High issues. Follow-up: confirm `TRUST_PROXY` is set in the live `.env` (the per-IP failure limiter locks out valid agents behind an unconfigured proxy).
