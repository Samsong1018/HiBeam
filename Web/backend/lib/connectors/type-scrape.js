'use strict';

const { ScrapeRows, ScrapeError } = require('./scrape');

module.exports = {
  types: ['scrape'],
  errorClasses: [ScrapeError],
  async handler(pCtx)
  {
    const tmpHtml = await pCtx.helpers.fetchText(pCtx.config, 'text/html,application/xhtml+xml');
    return ScrapeRows(tmpHtml, pCtx.config.selector, pCtx.helpers.maxRows);
  }
};
