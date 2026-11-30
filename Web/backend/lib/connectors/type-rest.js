'use strict';

// REST / JSON over HTTP: GET, parse JSON, optionally walk a dotted path to the array.
async function Handler(pCtx)
{
  const tmpH = pCtx.helpers;
  const tmpBody = await tmpH.fetchText(pCtx.config, 'application/json');
  let tmpData;
  try
  {
    tmpData = JSON.parse(tmpBody);
  }
  catch (tmpErr)
  {
    throw tmpH.fail('badResponse');
  }
  return tmpH.toRows(tmpH.walkPath(tmpData, pCtx.config.path));
}

module.exports = {
  rest: { types: ['rest'], handler: Handler },
  json: { types: ['json'], handler: Handler }
};
