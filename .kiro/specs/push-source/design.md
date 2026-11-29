# Design Document

## Overview

A push source stores the last rows a client POSTed. The ingest route authenticates with a bearer token, validates the body, and overwrites the snapshot. The connector just reads the snapshot back. Everything else (widgets, generator, public links, "gone quiet") works unchanged because the connector returns ordinary rows.

```
agent / cron ──HTTPS POST──▶ /api/ingest/:sourceId ──▶ sources.push_data (JSON), push_received_at
                                                              │
board / viewer ◀── previewSource() ◀── connectors/push.js ◀───┘
```

## Data model

Three nullable columns on `sources` (migration `003_push_sources.sql`, and `schema.sql`):

| Column | Type | Meaning |
|---|---|---|
| `push_token_hash` | `CHAR(64) NULL` | SHA-256 hex of the token. NULL for every non-push source |
| `push_data` | `JSON NULL` | The latest rows, an array of flat objects. NULL until the first push |
| `push_received_at` | `DATETIME(3) NULL` | When the server received it |

No new table. Retention is bounded because a push replaces the previous one and a push is capped at 256 KB. `key_enc` is `NOT NULL`, so a push source stores an encrypted `{}` there. `key_last4` is `NOT NULL` too and holds the fixed placeholder `----`, because `toSourceView` returns it on every read and no part of the token may leak that way.

## Components

### `lib/tokens.js`
Already has `hashToken` and `createToken` (32 random bytes, base64url, hash). Add `tokenMatches(pToken, pStoredHash)`: hashes the token and compares the two 32-byte digests with `crypto.timingSafeEqual`. A missing stored hash compares against a fixed dummy hash, so unknown sources cost the same time as wrong tokens.

### `lib/limits.js`
`INGEST_MAX_BODY_BYTES = 256 * 1024`, `SOURCE_MAX_ROWS = 100` (the read cap, which `source-connector.js` uses as `MAX_ROWS`) and `INGEST_MAX_ROWS = SOURCE_MAX_ROWS`, `INGEST_MAX_COLUMNS = 50`, `INGEST_MAX_COLUMN_NAME = 120`.

### `lib/security.js`
`CreateLimiters` gains:
- `ingestFailures`: per IP, 30 a minute. It is invoked only when authentication has already failed, so a valid token never adds to its count. Before the lookup, the route reads the counter with `getKey(ipKeyGenerator(req.ip))` (the limiter uses the same key function) and answers 429 without touching the database once an address is at the limit. The price: a valid token from an address that is over the limit is refused as well for the rest of the minute, because the lookup is the only way to tell it from a guess. That matters when many clients share one address, for example behind a proxy with `TRUST_PROXY` unset.
- `ingest`: per source id as stored, 12 a minute. It sits after authentication, so only requests that already proved they hold the token can use it up.

### `lib/validators.js`
- `SOURCE_TYPES` gains `push`. `validateSourceInput` does not require `key` for `push`.
- `validatePushBody(pBody)` returns `{ ok: true, value: rows }` or `{ ok: false, fields }`, in the file's existing style. It checks the shape and every limit in Requirement 4, and never throws. It copies the rows, so the caller's input is not shared with the stored value.

### `lib/connectors/push.js`
`PushRows(pSnapshot, pMaxRows)` is pure. It takes `{ rows, receivedAt }` (or null), returns at most `pMaxRows` rows, and adds `received_at` (ISO string) to each. No snapshot returns `[]`. It has no I/O.

### `lib/source-connector.js`
A `push` handler that calls `pOpts.loadPush(pSource)` (default: `repos/sources.getPush(owner_id, id)`) and passes the result to `PushRows`. The existing `FromCode` / reason mapping is unchanged. The handler never touches the transport or DNS.

### `lib/repos/sources.js`
- `createPush(userId, { id, name, keyEnc, keyLast4, tokenHash })`
- `getPushAuth(id)`: `{ id, type, push_token_hash }` by id only, because the token is the credential here. It is used by the ingest route and nowhere else.
- `savePush(id, rows, tokenHash)`: `UPDATE sources SET push_data = ?, push_received_at = NOW(3), status = 'ok', last_sync_at = NOW() WHERE id = ? AND type = 'push' AND push_token_hash = ?`
- `getPush(userId, id)`: owner-scoped, returns `{ rows, receivedAt }` or null
- `setPushToken(userId, id, tokenHash, last4)`: owner-scoped, push sources only

### `lib/routes/ingest.js`
`CreateIngestRouter(pDeps)`. `pDeps` takes `sources`, `limiters`, `tokens`, `now` so tests need no database.

```
POST /:sourceId
  1. authenticate                     (address already at the failure limit → 429, no lookup; else header → lookup →
                                       tokenMatches; a failure goes through limiters.ingestFailures, then 401 "Unauthorized")
  2. limiters.ingest                  (per source id as stored, authenticated only)
  3. express.json({ limit: 256 KB })  (413 over)
  4. validatePushBody                 (400 with the first problem)
  5. sources.savePush(id, rows, hash) → 200 { rows: n }; writes only while `hash` is still the stored one
```

Auth runs before the body is read, so a stranger can't make the server parse a payload and a 413 or 400 is only ever shown to someone holding the token. The id used from step 2 on is the one the database returned, not the one typed, because the database may match ids case-insensitively.

### `lib/routes/sources.js`
- `POST /api/sources` with `type: 'push'` generates the token and returns `{ id, token }` with 201.
- `POST /api/sources/:id/token` regenerates (session, owner-scoped, 404 otherwise, 400 if the source isn't push).

### `server.js`
`/api/ingest` is mounted **before** the global `express.json({ limit: '1mb' })`, so that parser never reads an ingest body, and without the session middleware (it authenticates with the bearer token). It also sits before `sameOriginWrites`, which is for cookie-carrying browsers. A bearer token isn't ambient, so a cross-site page can't use it.

### Frontend
- `source-types.js`: a `push` type with no fields and a `note`.
- `api.js` (editor): `createSource` returns the `token` from the create response. Add `regenerateSourceToken`.
- `source-panel.js`: after creating a push source, the dialog swaps to a one-time reveal (endpoint, token, copy buttons, an example `curl` that reads the token from `$HIBEAM_PUSH_TOKEN`). Closing it clears the DOM nodes. The sidebar row gets a "regenerate token" action.

### APP1 agent
`APP1/agent/push.mjs` holds the pure pieces: `ParsePushArgs`, `BuildPushBody`, `PushOnce` (takes an injected `fetch`). `agent.mjs` calls them when `--push` is present and skips the HTTP server.

## Security notes

| Concern | Decision |
|---|---|
| Token in logs | Header only. Never in the URL, so nginx and proxy access logs don't record it |
| Token at rest | SHA-256 only. Fine for a 256-bit random value, unlike a password |
| Timing | `timingSafeEqual` on fixed-length digests, plus a dummy compare for unknown ids |
| Enumeration | One 401 for every failure, same body, same work |
| Lock-out DoS | The per-source limiter runs after auth, so wrong-token traffic can't spend a real agent's budget. The per-IP failure limiter does block a valid agent whose address is over the limit (see above), so 30 bad tokens a minute from a shared address can pause the agents behind it. Set `TRUST_PROXY` behind a proxy so addresses are real |
| Guessing | Per-IP limiter on failed authentications, checked before the lookup so an address that is over the limit costs no database query. The token has 256 bits of entropy, so this is a cost control, not the defence |
| Rotation during upload | `savePush` checks the hash the request authenticated with, so an old token can't complete an upload after regenerate |
| Caching | The two responses that carry a token are `Cache-Control: no-store` |
| Storage abuse | 256 KB, 100 rows, 50 columns, one snapshot per source, 50 sources per user |
| Injection | Values are scalars only. Stored as JSON through a parameterised query. `__proto__` is rejected as a column |
| SSRF | The connector never makes a request |
| Cross-account | `getPushAuth` is the only unscoped read and returns only the id, type and hash. Reads for boards stay owner-scoped |
| Demo copies | The demo copy query doesn't select the hash or the snapshot, so a copied push source has no valid token |

## Correctness properties

**Property 1: Validator totality and round trip.** For any JSON value, `validatePushBody` either returns `ok` with rows that survive `JSON.parse(JSON.stringify(rows))` unchanged, or returns `ok: false`. It never throws. _Validates 4.2, 4.3, 4.4, 8.1._

**Property 2: Limits are exact.** A body with exactly the maximum rows and columns is accepted. One more of either is rejected, and nothing is truncated. _Validates 4.2._

**Property 3: Snapshot read-back.** For any accepted rows, `PushRows` returns the rows in order (up to the read cap), each with its original values plus `received_at`. _Validates 5.2, 5.3._

**Property 4: Token check.** `tokenMatches(t, hashToken(t))` is true. For any different string it is false. _Validates 2.3._

## Testing

Property tests: `tests/push-source-p1-validator.test.mjs`, `p2-limits`, `p3-readback`, `p4-token`. Unit and integration tests in `tests/push-ingest.test.mjs` and `tests/app1-push.test.mjs`, using an in-memory fake `sources` repo through `pDeps`. No database and no network.

## Open points

- The row limit and the read cap are one constant (`SOURCE_MAX_ROWS = 100`), so a push the connector can't serve in full is refused instead of being accepted and then cut. An earlier draft allowed 1,000 rows and served the first 100, which would have dropped the newest rows silently. Raising the cap would change every connector, so it is left alone.
- `screenshot_dashboard` and the MCP `create_source` don't know about `push`. The bundled power would need a rebuild to add it.
