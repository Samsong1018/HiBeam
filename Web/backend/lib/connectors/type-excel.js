'use strict';

const { SpreadsheetRows, SheetError } = require('./spreadsheet');

// Reads the stored workbook only: no fetch, no DNS, no transport.
module.exports = {
  types: ['excel'],
  errorClasses: [SheetError],
  async handler(pCtx)
  {
    const tmpFile = await pCtx.opts.loadFile(pCtx.source);
    return SpreadsheetRows(tmpFile, pCtx.config.sheet, pCtx.helpers.maxRows);
  }
};
