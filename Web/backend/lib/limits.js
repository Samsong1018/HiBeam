'use strict';

/*
  Per-user caps and fan-out limits. Anyone can sign up, so these bound how much storage one
  account can use and how many outbound fetches one request can start.
*/
const MAX_SOURCES_PER_USER = 50;
const MAX_DASHBOARDS_PER_USER = 50;
const SOURCE_FETCH_CONCURRENCY = 4;

// The most rows any source gives a board (source-connector.js reads this as MAX_ROWS).
const SOURCE_MAX_ROWS = 100;

/*
  Push sources (POST /api/ingest/:sourceId). One push replaces the source's stored rows, so these
  bound both what one request can send and what one source can hold. Over any of them is rejected,
  never truncated. INGEST_MAX_ROWS is the read cap itself: a push the connector couldn't serve in
  full is refused instead of being accepted and then cut, so the newest rows are never dropped.
*/
const INGEST_MAX_BODY_BYTES = 256 * 1024;
const INGEST_MAX_ROWS = SOURCE_MAX_ROWS;
const INGEST_MAX_COLUMNS = 50;
const INGEST_MAX_COLUMN_NAME = 120;

// Runs pFn over pItems with at most pLimit calls in flight. Resolves when all have settled;
// pFn is expected to handle its own errors.
async function MapLimited(pItems, pLimit, pFn)
{
  let tmpNext = 0;
  const tmpWorker = async () =>
  {
    while (tmpNext < pItems.length)
    {
      const tmpItem = pItems[tmpNext];
      tmpNext += 1;
      await pFn(tmpItem);
    }
  };
  const tmpCount = Math.max(1, Math.min(pLimit, pItems.length));
  await Promise.all(Array.from({ length: tmpCount }, tmpWorker));
}

module.exports = {
  MAX_SOURCES_PER_USER,
  MAX_DASHBOARDS_PER_USER,
  SOURCE_FETCH_CONCURRENCY,
  SOURCE_MAX_ROWS,
  INGEST_MAX_BODY_BYTES,
  INGEST_MAX_ROWS,
  INGEST_MAX_COLUMNS,
  INGEST_MAX_COLUMN_NAME,
  MapLimited,
};
