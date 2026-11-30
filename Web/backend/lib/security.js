'use strict';

const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { fail } = require('./envelope');

const MINUTE = 60 * 1000;
const TOO_MANY = 'Too many requests, try again later';

/*
  Security headers. The frontend has no inline scripts, so script-src stays strict. Styles allow
  'unsafe-inline' because gridstack and Chart.js set element styles at runtime. Avatars are shown
  from blob: URLs. Everything else is same-origin except the two CDNs the pages load from.
*/
// Board logos and favicons are https: images chosen by the board owner, shown on the view
// and edit pages only. Every other response keeps the strict img-src.
const LOGO_PAGE_RE = /^\/(view|edit)\//;
function SecurityHeaders()
{
  const tmpStrict = BuildHelmet(["'self'", 'data:', 'blob:']);
  const tmpLogoPages = BuildHelmet(["'self'", 'data:', 'blob:', 'https:']);
  return (pReq, pRes, pNext) => (LOGO_PAGE_RE.test(pReq.path) ? tmpLogoPages : tmpStrict)(pReq, pRes, pNext);
}
function BuildHelmet(pImgSrc)
{
  const tmpProduction = process.env.NODE_ENV === 'production';
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: pImgSrc,
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        ...(tmpProduction ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    // HSTS only in production (behind HTTPS), so it never pins a local dev host.
    strictTransportSecurity: tmpProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false, // CDN assets don't send CORP headers
  });
}

// Same error envelope as every other API response.
function Limiter({ windowMs, limit, keyGenerator })
{
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (pReq, pRes) => fail(pRes, 429, TOO_MANY),
  });
}

// Signed-in limits key on the user, so people sharing one IP (a school, an office) don't
// starve each other. requireSession must run first so req.userId is set.
function ByUser(pReq)
{
  return pReq.userId != null ? `user:${pReq.userId}` : ipKeyGenerator(pReq.ip);
}

// Push limits key on the source id from the route. The ingest router puts it on req.sourceId only
// after the token has been checked.
function BySource(pReq)
{
  return pReq.sourceId != null ? `source:${pReq.sourceId}` : ipKeyGenerator(pReq.ip);
}

/*
  Limits, per window:
    login            30 / 15 min / IP    on top of the per-account lockout
    authSensitive    10 / 15 min / IP    signup, forgot-password, reset-password, email change
    sourceFetch     120 / min / user     source test + preview, owner dashboard data. These make
                                          the server fetch a user-chosen URL, so cap them.
    publicDashboards 120 / min / IP      anonymous share links (data is also cached 15s)
    ingestFailures    30 / min / IP      push endpoint: counts failed authentications only, so a
                                          valid token never adds to it. Once an address is at the
                                          limit the route answers 429 before any lookup, and that
                                          refuses a valid token from that address too
    ingest            12 / min / source  push endpoint, after the token is checked. Only callers
                                          that hold the token can spend it, so a stranger sending
                                          bad tokens can't lock a real agent out.
*/
const INGEST_FAILURES_PER_MINUTE = 30;
const INGEST_PER_SOURCE_PER_MINUTE = 12;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CROSS_ORIGIN = 'Cross-origin request refused';

/*
  CSRF backstop. SameSite=Lax cookies still ride along on POSTs from sibling subdomains
  (same-site), so state-changing API calls must come from this origin. Browsers send
  Sec-Fetch-Site and/or Origin; clients that send neither (curl, the MCP server) are let through,
  since they can't carry a victim's cookie anyway.
*/
function SameOriginWrites()
{
  return (pReq, pRes, pNext) =>
  {
    if (SAFE_METHODS.has(pReq.method)) return pNext();
    const tmpSite = pReq.get('sec-fetch-site');
    if (tmpSite && tmpSite !== 'same-origin' && tmpSite !== 'none') return fail(pRes, 403, CROSS_ORIGIN);
    const tmpOrigin = pReq.get('origin');
    if (tmpOrigin)
    {
      let tmpHost = null;
      try { tmpHost = new URL(tmpOrigin).host; } catch (tmpErr) { tmpHost = null; }
      if (!tmpHost || tmpHost !== pReq.get('host')) return fail(pRes, 403, CROSS_ORIGIN);
    }
    return pNext();
  };
}

function CreateLimiters()
{
  return {
    login: Limiter({ windowMs: 15 * MINUTE, limit: 30 }),
    authSensitive: Limiter({ windowMs: 15 * MINUTE, limit: 10 }),
    sourceFetch: Limiter({ windowMs: MINUTE, limit: 120, keyGenerator: ByUser }),
    publicDashboards: Limiter({ windowMs: MINUTE, limit: 120 }),
    // keyed exactly as routes/ingest.js reads it back with getKey(ipKeyGenerator(req.ip))
    ingestFailures: Limiter({ windowMs: MINUTE, limit: INGEST_FAILURES_PER_MINUTE, keyGenerator: (pReq) => ipKeyGenerator(pReq.ip) }),
    ingest: Limiter({ windowMs: MINUTE, limit: INGEST_PER_SOURCE_PER_MINUTE, keyGenerator: BySource }),
  };
}

/*
  TRUST_PROXY tells Express how many reverse proxies sit in front of it, so req.ip (and so the
  rate limits) see the real client address instead of the proxy's. Unset = no proxy (direct).
  Accepts a hop count ("1") or any value Express understands ("loopback", an address list).
*/
function TrustProxySetting(pValue)
{
  if (pValue == null || pValue === '' || pValue === 'false') return false;
  if (/^\d+$/.test(pValue)) return Number(pValue);
  return pValue;
}

module.exports = {
  SecurityHeaders,
  CreateLimiters,
  TrustProxySetting,
  TOO_MANY,
  INGEST_FAILURES_PER_MINUTE,
  INGEST_PER_SOURCE_PER_MINUTE,
  sameOriginWrites: SameOriginWrites,
};
