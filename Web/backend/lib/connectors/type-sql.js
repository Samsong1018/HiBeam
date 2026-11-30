'use strict';

const { SqlRows, SqlError } = require('./sql');

module.exports = {
  types: ['sql'],
  errorClasses: [SqlError],
  async handler(pCtx)
  {
    const tmpH = pCtx.helpers;
    return SqlRows(pCtx.config, {
      resolveSafeAddress: tmpH.resolveSafeAddress,
      mysql: pCtx.opts.mysql,
      maxRows: tmpH.maxRows,
      timeoutMs: pCtx.opts.timeoutMs,
      signal: pCtx.signal
    });
  }
};
