import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreateClient } from '../sdk/hibeam-client.mjs';

const ENV = { HIBEAM_BASE_URL: 'http://hb.test/', HIBEAM_USERNAME: 'u', HIBEAM_PASSWORD: 'p' };

// Fake fetch: login hands out sid1, sid2, ...; pStatuses is the queue of statuses for non-login calls.
function Fake(pStatuses = [])
{
  const tmpCalls = [];
  let tmpLogins = 0;
  const tmpFn = async (pUrl, pInit) =>
  {
    tmpCalls.push({ url: pUrl, init: pInit });
    if (pUrl.endsWith('/api/auth/login'))
    {
      tmpLogins++;
      return new Response('{"success":true}', { status: 200, headers: { 'set-cookie': `sid=sid${tmpLogins}; Path=/; HttpOnly` } });
    }
    const tmpStatus = pStatuses.length ? pStatuses.shift() : 200;
    const tmpBody = tmpStatus === 200 ? { success: true, data: { ok: 1 } } : { success: false, error: 'nope' };
    return new Response(JSON.stringify(tmpBody), { status: tmpStatus });
  };
  return { fn: tmpFn, calls: tmpCalls };
}

test('logs in on first use and sends the sid cookie', async () =>
{
  const tmpF = Fake();
  const tmpC = CreateClient(ENV, tmpF.fn);
  assert.deepEqual(await tmpC.get('/api/x'), { ok: 1 });
  assert.equal(tmpF.calls[0].url, 'http://hb.test/api/auth/login');
  assert.deepEqual(JSON.parse(tmpF.calls[0].init.body), { identifier: 'u', password: 'p' });
  assert.equal(tmpF.calls[1].url, 'http://hb.test/api/x');
  assert.equal(tmpF.calls[1].init.headers.Cookie, 'sid=sid1');
});

test('reuses the cookie: one login for many calls and for session()', async () =>
{
  const tmpF = Fake();
  const tmpC = CreateClient(ENV, tmpF.fn);
  await tmpC.get('/a');
  await tmpC.post('/b', { n: 1 });
  assert.deepEqual(await tmpC.session(), { baseUrl: 'http://hb.test', cookie: 'sid=sid1' });
  assert.equal(tmpF.calls.filter((c) => c.url.endsWith('/api/auth/login')).length, 1);
});

test('session() logs in when nothing has been called yet', async () =>
{
  const tmpF = Fake();
  const tmpS = await CreateClient(ENV, tmpF.fn).session();
  assert.equal(tmpS.cookie, 'sid=sid1');
});

test('a 401 triggers one new login and one retry with the new cookie', async () =>
{
  const tmpF = Fake([401, 200]);
  const tmpC = CreateClient(ENV, tmpF.fn);
  assert.deepEqual(await tmpC.get('/a'), { ok: 1 });
  const tmpPaths = tmpF.calls.map((c) => c.url.replace('http://hb.test', ''));
  assert.deepEqual(tmpPaths, ['/api/auth/login', '/a', '/api/auth/login', '/a']);
  assert.equal(tmpF.calls[3].init.headers.Cookie, 'sid=sid2');
});

test('a second 401 fails and is not retried again', async () =>
{
  const tmpF = Fake([401, 401, 200]);
  const tmpC = CreateClient(ENV, tmpF.fn);
  await assert.rejects(() => tmpC.get('/a'), /GET \/a: nope/);
  assert.equal(tmpF.calls.length, 4);
});

test('a failed login throws without echoing the response body', async () =>
{
  const tmpC = CreateClient(ENV, async () => new Response('secret-body', { status: 403 }));
  await assert.rejects(() => tmpC.get('/a'), (e) => /HTTP 403/.test(e.message) && !/secret-body/.test(e.message));
});
