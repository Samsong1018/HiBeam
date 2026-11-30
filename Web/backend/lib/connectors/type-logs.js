'use strict';

const { ParseLogs } = require('./logs');

module.exports = {
  types: ['logs'],
  async handler(pCtx)
  {
    const tmpH = pCtx.helpers;
    const tmpText = await tmpH.fetchLogTail(pCtx.config);
    const tmpResult = ParseLogs(tmpText, tmpH.str(pCtx.config.format) || 'json', tmpH.maxRows);
    if (tmpResult.rows.length === 0 && tmpResult.lines > 0) throw tmpH.fail('noLogLines');
    return tmpResult.rows;
  }
};
