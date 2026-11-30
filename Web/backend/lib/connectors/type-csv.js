'use strict';

const { CsvTextRows } = require('./spreadsheet');

// CSV by URL, e.g. a Google Sheets "Publish to web -> CSV" link (302s to googleusercontent).
// Parsed exactly like an uploaded .csv.
module.exports = {
  types: ['csv'],
  async handler(pCtx)
  {
    const tmpH = pCtx.helpers;
    const tmpText = await tmpH.fetchFollowingText(pCtx.config, 'text/csv, text/plain;q=0.9, */*;q=0.5', null);
    if (/^\s*</.test(tmpText)) throw tmpH.fail('notCsv'); // an HTML sign-in or error page
    return CsvTextRows(tmpText, tmpH.maxRows);
  }
};
