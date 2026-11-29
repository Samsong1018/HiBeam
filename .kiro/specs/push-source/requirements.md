# Requirements Document

## Introduction

Every live source in HiBeam today is pulled: the server fetches a URL. For a homelabber that means putting the metrics agent behind nginx or Caddy with a public name, which is the biggest setup cost in APP1. This feature adds a **push source**. HiBeam gives the owner an ingest endpoint and a secret token. The owner's machine makes an outbound HTTPS `POST` of its current rows, and the board reads them like any other source. Nothing inbound has to be opened.

It is a general skeleton feature. Any script or agent can push to it, and `Web/` knows nothing about APP1. APP1's agent gets a `--push` mode as its first user.

Out of scope: history or time series (a push replaces the previous one), more than one token per source, websockets, tunnels or relays, and pushing log text (only rows).

## Glossary

- **Push source**: a source with type `push`. It stores one snapshot of rows and a hash of its token.
- **Snapshot**: the rows from the most recent accepted push, and the time they were received (`received_at`).
- **Token**: 32 random bytes, base64url. Shown to the owner once. Only its SHA-256 hash is stored.
- **Ingest endpoint**: `POST /api/ingest/:sourceId`, with `Authorization: Bearer <token>`.
- **Flat row**: an object whose values are all strings, numbers, booleans or null.

## Requirements

### Requirement 1: Create a push source and its token

**User Story:** As a developer, I want to create a push source and get a token, so my machine can send data without me exposing a web endpoint.

#### Acceptance Criteria
1.1 WHEN the owner creates a source of type `push` THE server SHALL generate a token with `lib/tokens.js`, store only its SHA-256 hash, and return the token in that one response.
1.2 THE server SHALL NOT return, log or store the token in plain text anywhere else, and no later read of the source SHALL include it, its hash or any part of it. The two responses that carry a token SHALL be marked `Cache-Control: no-store`.
1.3 A push source SHALL NOT need a `key` in the create request.
1.4 A push source SHALL count toward `MAX_SOURCES_PER_USER` like any other source.
1.5 WHEN the owner asks to regenerate the token THE server SHALL replace the stored hash with a new one, return the new token once, and from then on reject the old token.
1.6 Regenerating a token SHALL only work for the owner's own push source. Any other id SHALL be a 404.

### Requirement 2: Accept a push

**User Story:** As a developer, I want to POST rows with one header and have the board update, so a cron job or a small agent is enough.

#### Acceptance Criteria
2.1 WHEN `POST /api/ingest/:sourceId` carries the right bearer token and a valid body THE server SHALL replace the source's snapshot with the pushed rows, set `received_at` to the server's time, set the source status to `ok`, and answer 200 with the number of rows stored.
2.2 THE token SHALL be read only from the `Authorization: Bearer` header. The server SHALL NOT accept it in the URL or the query string.
2.3 THE server SHALL compare the hash of the presented token with the stored hash using `crypto.timingSafeEqual`.
2.6 THE server SHALL only store a push while the token it authenticated with is still the current one, so a token regenerated during a slow upload can't finish that upload.
2.7 THE per-source rate limit SHALL be keyed on the source id as stored, so spelling the id with different letter case doesn't give a new budget.
2.4 THE body SHALL be `{ "rows": [ ... ] }`. A push SHALL replace the snapshot completely. The server SHALL NOT keep earlier pushes.
2.5 WHEN the rows array is empty THE server SHALL accept it and store an empty snapshot.

### Requirement 3: Failures reveal nothing

**User Story:** As the owner of a public server, I don't want the endpoint to tell strangers which source ids exist.

#### Acceptance Criteria
3.1 WHEN the source id is unknown, the source is not a push source, the token is wrong, the header is missing or malformed, or the id is not a valid id THE server SHALL answer the same 401 with the same body.
3.2 THE server SHALL do the same amount of hashing and comparison work for an unknown source as for a known one, so response time does not tell them apart.
3.3 THE server SHALL check the token before it reads the body, so an unauthenticated caller can't make it parse a payload.
3.4 Errors SHALL use the standard `{ success: false, error }` envelope and SHALL NOT include stack traces or database text.

### Requirement 4: Hard limits

**User Story:** As the operator of a shared server, I want one account to be unable to fill the database or flood the endpoint.

#### Acceptance Criteria
4.1 THE ingest route SHALL accept a body of at most 256 KB, using its own `express.json` limit on that route only, and SHALL answer 413 when it is over.
4.2 THE server SHALL reject a push with more than 100 rows (the most rows any source gives a board, so nothing accepted is later cut), or more than 50 distinct columns across all rows, with a 400. It SHALL NOT truncate.
4.3 THE server SHALL reject a push where `rows` isn't an array, a row isn't a plain object, or any value is not a string, number, boolean or null, with a 400 that names the first problem.
4.4 THE server SHALL reject a column name that is empty, longer than 120 characters, `__proto__`, or `received_at`, and a string that is not well-formed Unicode.
4.5 THE server SHALL rate-limit authenticated pushes to about 12 a minute per source id. Requests with a bad token SHALL NOT use up that budget, so a stranger can't lock a real agent out.
4.6 THE server SHALL rate-limit failed authentications per IP, to slow down token guessing, and the answer past the limit SHALL be a 429 in the standard envelope. WHEN an address has already failed as often as the limit allows THE server SHALL answer 429 before any database lookup. A request with a valid token SHALL NOT be counted by this limit. Because the lookup is the only way to tell a valid token from a guess, a valid token from an address that is over the limit is refused too, until the one-minute window ends.
4.7 THE limits SHALL be named constants in `lib/limits.js` and `lib/security.js`, not numbers in the route.

### Requirement 5: Reading a push source

**User Story:** As a board owner, I want a push source to behave like any other source in widgets, the generator and "gone quiet".

#### Acceptance Criteria
5.1 THE push connector SHALL only read the stored snapshot. It SHALL NOT fetch anything and SHALL NOT go through the SSRF-guarded transport.
5.2 THE connector SHALL return flat rows in the same shape as the other connectors, with the same read cap (100 rows).
5.3 EACH returned row SHALL include a `received_at` column holding the snapshot's receive time as an ISO 8601 string, so the existing "gone quiet" check works without any frontend change.
5.4 WHEN a push source has never been pushed to THE connector SHALL return an empty result and `test` SHALL report `ok`. It SHALL NOT be an error.
5.5 Public share links, owner dashboard data, preview and the MCP server's read tools SHALL read a push source through the same code path as other sources. (Creating one from the MCP server is not part of this spec.)

### Requirement 6: The editor can create one

**User Story:** As a user, I want to add a push source in the editor and copy its details once.

#### Acceptance Criteria
6.1 THE "Connect a source" dialog SHALL offer a Push type with no connection fields.
6.2 AFTER creating one THE editor SHALL show the endpoint URL and the token, say plainly that the token is shown once, and offer copy buttons.
6.3 THE sources list SHALL offer a "regenerate token" action on push sources, with a confirmation that the old token will stop working.
6.4 THE token SHALL NOT be written to the DOM after the reveal is dismissed, to local storage, or to any URL.

### Requirement 7: APP1 agent push mode

**User Story:** As a homelabber, I want the agent to push its readings out, so I don't need nginx in front of it.

#### Acceptance Criteria
7.1 THE APP1 agent SHALL accept `--push <url>`. In that mode it SHALL send readings by outbound POST and SHALL NOT open a listening port.
7.2 THE agent SHALL read the token from the `HIBEAM_PUSH_TOKEN` environment variable only. It SHALL NOT take it as a command-line argument.
7.3 THE interval SHALL be configurable with `--interval <seconds>`, default 60, with a floor that keeps it under the server's rate limit.
7.4 WHEN a POST fails THE agent SHALL log it without the token and try again at the next tick. It SHALL NOT queue, back off or send bursts.
7.5 THE agent SHALL refuse a `http://` push URL unless the host is loopback, so a token is never sent in clear text over a network.
7.6 THE agent SHALL push one dataset per process (`--dataset metrics|history|services`, default `history`), because a source has one token.
7.7 `AGENT_MODE=demo` SHALL work in push mode and push the simulated readings.

### Requirement 8: Tests and review

**User Story:** As the team, we want evidence the endpoint is safe before it touches the live server.

#### Acceptance Criteria
8.1 THERE SHALL be a property test that, for arbitrary JSON input, the body validator either accepts and round-trips the rows through `JSON.stringify` and `JSON.parse`, or rejects, and never throws.
8.2 THERE SHALL be unit tests for the token hash and compare path, and for each size, row and column limit at its boundary.
8.3 THERE SHALL be an integration test that POSTs to the ingest router and reads the rows back through the push connector.
8.4 THERE SHALL be tests for the 401 sameness, the rate limiters and the token regeneration.
8.5 THE `security-reviewer` agent SHALL review the change before it is deployed to the live server.
