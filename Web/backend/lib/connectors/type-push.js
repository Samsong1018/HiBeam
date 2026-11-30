'use strict';

const { PushRows } = require('./push');

// Rows the owner pushed to /api/ingest. Reads the stored snapshot only: no fetch, no DNS, no
// transport. A source nobody has pushed to yet is an empty result, not an error.
module.exports = {
  types: ['push'],
  keyless: true,
  async handler(pCtx)
  {
    const tmpSnapshot = await pCtx.opts.loadPush(pCtx.source);
    return PushRows(tmpSnapshot, pCtx.helpers.maxRows);
  }
};
