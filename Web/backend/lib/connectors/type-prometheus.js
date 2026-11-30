'use strict';

const { BuildPromUrl, PromRows, PromError } = require('./prometheus');

// PromQL over /api/v1/query (instant) or /api/v1/query_range (1h / 6h / 24h).
module.exports = {
  types: ['prometheus'],
  async handler(pCtx)
  {
    const tmpH = pCtx.helpers;
    try
    {
      const tmpUrl = BuildPromUrl(pCtx.config, Date.now(), tmpH.maxRows);
      const tmpBody = await tmpH.fetchFollowingText({ url: tmpUrl, token: pCtx.config.token }, 'application/json',
        { 400: 'promRejected', 422: 'promRejected' });
      return PromRows(tmpBody, tmpH.maxRows);
    }
    catch (tmpErr)
    {
      if (tmpErr instanceof PromError) throw tmpH.failCode(tmpErr.code, 'badResponse');
      throw tmpErr;
    }
  }
};
