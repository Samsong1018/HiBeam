'use strict';

/*
  POST /api/ingest/:sourceId  { "rows": [ { "col": scalar, ... }, ... ] }
  Authorization: Bearer <token>

  A push source's token is the only credential here: no session, no cookie. Order matters:

    1. authenticate     one 401 for every failure, same body, same work (nothing says which ids
                        exist). An address that has already failed 30 times in the minute gets a
                        429 before any database lookup. Below that, a failure goes through the
                        per-IP ingestFailures limiter and then answers 401. A valid token never
                        adds to the count, but it is refused while its address is over the limit.
    2. ingest           per-source limit, after the token is proven, so strangers can't spend it
    3. express.json     256 KB, 413 when over. Only a caller holding the token gets this far
    4. validatePushBody the limits and the shape, 400 naming the first problem
    5. savePush         replaces the stored snapshot, only while the checked token is still current

  Mounted before the app-wide JSON parser (server.js), so that parser never reads these bodies.

  deps (all optional; defaults load the real modules):
    sources     { getPushAuth, savePush }
    limiters    { ingestFailures, ingest }   default lib/security CreateLimiters()
    tokens      { tokenMatches }
    maxBytes    body limit in bytes
*/

const express = require('express');
const { ipKeyGenerator } = require('express-rate-limit');
const { ok, fail } = require('../envelope');
const { INGEST_MAX_BODY_BYTES } = require('../limits');
const { validatePushBody, isValidId } = require('../validators');
const { TOO_MANY, INGEST_FAILURES_PER_MINUTE } = require('../security');

const UNAUTHORIZED = 'Unauthorized';
const TOO_LARGE = 'Body is larger than the push limit';
const BAD_JSON = 'Request body is not valid JSON';

function Passthrough(pReq, pRes, pNext)
{
  return pNext();
}

// The token from "Authorization: Bearer <token>", or '' when the header isn't in that shape.
function BearerToken(pReq)
{
  const tmpMatch = /^Bearer ([^\s]+)$/i.exec(pReq.get('authorization') || '');
  return tmpMatch ? tmpMatch[1] : '';
}

function CreateIngestRouter(pDeps)
{
  const tmpDeps = pDeps || {};
  const tmpSources = tmpDeps.sources || require('../repos/sources');
  const tmpTokens = tmpDeps.tokens || require('../tokens');
  const tmpLimiters = tmpDeps.limiters || require('../security').CreateLimiters();
  const tmpFailures = tmpLimiters.ingestFailures || Passthrough;
  const tmpPerSource = tmpLimiters.ingest || Passthrough;
  const tmpParser = express.json({ limit: tmpDeps.maxBytes || INGEST_MAX_BODY_BYTES });
  const tmpRouter = express.Router();

  // True when this address has already failed authentication as often as the limit allows. Reads the
  // limiter's counter without adding to it, so a valid request never counts. Without a limiter (a
  // test that passes none) nobody is over.
  async function OverFailureLimit(pReq)
  {
    if (typeof tmpFailures.getKey !== 'function') return false;
    const tmpHits = await tmpFailures.getKey(ipKeyGenerator(pReq.ip));
    return Boolean(tmpHits) && tmpHits.totalHits >= INGEST_FAILURES_PER_MINUTE;
  }

  // Proves the caller holds this source's token. Every failure takes the same path.
  async function Authenticate(pReq, pRes, pNext)
  {
    // An address that is already over the failure limit gets a 429 before any database lookup. The
    // lookup is the only way to tell a valid token from a guess, so a valid agent behind an address
    // that is over the limit is refused too, until the one-minute window ends.
    if (await OverFailureLimit(pReq)) return fail(pRes, 429, TOO_MANY);
    const tmpId = pReq.params.sourceId;
    const tmpToken = BearerToken(pReq);
    // An unusable id still goes through the same hashing, so it can't be told from a wrong token.
    const tmpRow = isValidId(tmpId) ? await tmpSources.getPushAuth(tmpId) : null;
    const tmpIsPush = Boolean(tmpRow) && tmpRow.type === 'push';
    const tmpMatches = tmpTokens.tokenMatches(tmpToken, tmpIsPush ? tmpRow.push_token_hash : null);
    // Only a failure goes through the per-IP limiter, so a caller holding a valid token is never
    // blocked by what strangers sharing its address (or a proxy's) are doing. Past the limit the
    // answer is a 429 instead of the 401.
    if (!tmpIsPush || !tmpMatches) return tmpFailures(pReq, pRes, () => fail(pRes, 401, UNAUTHORIZED));
    // The id as stored, not as typed: the database may match ids case-insensitively, and the
    // per-source limit must not have a separate budget for every spelling.
    pReq.sourceId = tmpRow.id;
    // The hash that was just checked. savePush only writes while it is still the stored one, so
    // a token regenerated during a slow upload can't be used to finish it.
    pReq.tokenHash = tmpRow.push_token_hash;
    return pNext();
  }

  tmpRouter.post('/:sourceId', Authenticate, tmpPerSource, tmpParser, async (pReq, pRes) =>
  {
    const tmpResult = validatePushBody(pReq.body);
    if (!tmpResult.ok)
    {
      const tmpText = Object.entries(tmpResult.fields).map(([pName, pMsg]) => `${pName}: ${pMsg}`).join('; ');
      return fail(pRes, 400, tmpText);
    }
    const tmpSaved = await tmpSources.savePush(pReq.sourceId, tmpResult.value, pReq.tokenHash);
    // The source was deleted, or its token regenerated, between the token check and the write.
    if (!tmpSaved) return fail(pRes, 401, UNAUTHORIZED);
    return ok(pRes, 200, { rows: tmpResult.value.length });
  });

  // Body errors become the usual envelope. Anything else goes to the app error middleware, which
  // answers with a generic 500.
  tmpRouter.use((pErr, pReq, pRes, pNext) =>
  {
    if (pErr && pErr.type === 'entity.too.large') return fail(pRes, 413, TOO_LARGE);
    if (pErr && (pErr.type === 'entity.parse.failed' || pErr.type === 'encoding.unsupported' || pErr.type === 'charset.unsupported'))
    {
      return fail(pRes, 400, BAD_JSON);
    }
    return pNext(pErr);
  });

  return tmpRouter;
}

module.exports = { CreateIngestRouter, UNAUTHORIZED };
