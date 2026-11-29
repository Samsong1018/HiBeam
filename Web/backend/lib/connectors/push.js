'use strict';

/*
  Push connector. A push source holds the rows its owner last POSTed to /api/ingest/:sourceId, so
  there is nothing to fetch: this only shapes the stored snapshot like every other connector's
  output. It never makes a request.

  Every row gets a `received_at` column (ISO 8601) holding when the server received the push.
  The "gone quiet" check finds that column on its own, so a source whose agent stopped pushing
  fades like any other stale source. The ingest validator reserves the name, so a pushed row can't
  collide with it.
*/

function ToIso(pValue)
{
  if (pValue === null || pValue === undefined) return null;
  const tmpDate = pValue instanceof Date ? pValue : new Date(pValue);
  return Number.isNaN(tmpDate.getTime()) ? null : tmpDate.toISOString();
}

// pSnapshot: { rows, receivedAt } or null (never pushed to). Returns at most pMaxRows rows.
function PushRows(pSnapshot, pMaxRows)
{
  if (!pSnapshot || !Array.isArray(pSnapshot.rows)) return [];
  const tmpReceived = ToIso(pSnapshot.receivedAt);
  const tmpMax = Number.isInteger(pMaxRows) && pMaxRows >= 0 ? pMaxRows : pSnapshot.rows.length;
  return pSnapshot.rows
    .slice(0, tmpMax)
    .filter((pRow) => pRow !== null && typeof pRow === 'object' && !Array.isArray(pRow))
    .map((pRow) => (tmpReceived === null ? { ...pRow } : { ...pRow, received_at: tmpReceived }));
}

module.exports = { PushRows };
