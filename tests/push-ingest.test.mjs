// Push sources end to end, with in-memory fakes (no database, no network beyond localhost):
// the ingest route, the limits, the 401 that reveals nothing, the rate limiters, token
// creation and regeneration, and reading a push back through the connector.
// Spec: .kiro/specs/push-source (Requirements 1-5, 8.2-8.4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const express = require('express');
const { CreateIngestRouter } = require('../Web/backend/lib/routes/ingest.js');
const CreateSourcesRouter = require('../Web/backend/lib/routes/sources.js');
const { CreateLimiters, INGEST_FAILURES_PER_MINUTE, INGEST_PER_SOURCE_PER_MINUTE } = require('../Web/backend/lib/security.js');
const { createToken, hashToken } = require('../Web/backend/lib/tokens.js');
const { previewSource, testSource } = require('../Web/backend/lib/source-connector.js');
const { INGEST_MAX_BODY_BYTES, MAX_SOURCES_PER_USER } = require('../Web/backend/lib/limits.js');
const { CreateApp } = require('../Web/backend/server.js');

// ---------------------------------------------------------------- fakes

// A stand-in for repos/sources.js, keyed by source id.
function fakeSources() {
  const rows = new Map();
  const calls = { savePush: 0, getPushAuth: 0 };
  const repo = {
    rows,
    calls,
    addPush(id, owner = 1) {
      const { token, tokenHash } = createToken();
      rows.set(id, { id, owner, type: 'push', push_token_hash: tokenHash, push_data: null, receivedAt: null, name: id });
      return token;
    },
    addOther(id, type = 'rest') {
      rows.set(id, { id, owner: 1, type, push_token_hash: null, name: id });
    },
    // case-insensitive like the database's default collation, and answers with the stored id
    getPushAuth: async (id) => {
      calls.getPushAuth += 1;
      const r = [...rows.values()].find((x) => x.id.toLowerCase() === String(id).toLowerCase());
      return r ? { id: r.id, type: r.type, push_token_hash: r.push_token_hash } : null;
    },
    savePush: async (id, data, tokenHash) => {
      calls.savePush += 1;
      const r = rows.get(id);
      // like the real query: only while the hash the caller authenticated with is still current
      if (!r || r.type !== 'push' || r.push_token_hash !== tokenHash) return false;
      r.push_data = JSON.parse(JSON.stringify(data));
      r.receivedAt = new Date();
      return true;
    },
    getPush: async (userId, id) => {
      const r = rows.get(id);
      return r && r.owner === userId && r.push_data ? { rows: r.push_data, receivedAt: r.receivedAt } : null;
    },
  };
  return repo;
}

async function withIngest(sources, fn, extra = {}) {
  const app = express();
  app.use('/api/ingest', CreateIngestRouter({ sources, limiters: CreateLimiters(), ...extra }));
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (id, token, body, headers = {}) => {
    const res = await fetch(`${base}/api/ingest/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token}` }), ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  try {
    await fn(post, base);
  } finally {
    server.close();
  }
}

// ---------------------------------------------------------------- accepting a push

test('a push with the right token replaces the snapshot and answers with the row count', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    const first = await post('src_a', token, { rows: [{ cpu: 1 }, { cpu: 2 }, { cpu: 3 }] });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { success: true, data: { rows: 3 } });

    const second = await post('src_a', token, { rows: [{ cpu: 9 }] });
    assert.equal(second.status, 200);
    assert.deepEqual(sources.rows.get('src_a').push_data, [{ cpu: 9 }], 'the second push replaced the first');
  });
});

test('an empty rows array is accepted and clears the snapshot', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    await post('src_a', token, { rows: [{ a: 1 }] });
    const res = await post('src_a', token, { rows: [] });
    assert.equal(res.status, 200);
    assert.deepEqual(sources.rows.get('src_a').push_data, []);
  });
});

test('POST then read back through the connector, as the owner, with received_at on every row', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a', 7);
  await withIngest(sources, async (post) => {
    assert.equal((await post('src_a', token, { rows: [{ host: 'box', cpuPct: 12.5, up: true, note: null }, { host: 'nas', cpuPct: 3 }] })).status, 200);
    const src = { id: 'src_a', owner_id: 7, type: 'push', key_enc: 'x' };
    const opts = {
      decrypt: () => '{}',
      loadPush: (s) => sources.getPush(s.owner_id, s.id),
      transport: () => { throw new Error('no fetch for a push source'); },
      resolve: () => { throw new Error('no DNS for a push source'); },
    };
    const rows = await previewSource(src, opts);
    const at = sources.rows.get('src_a').receivedAt.toISOString();
    assert.deepEqual(rows, [
      { host: 'box', cpuPct: 12.5, up: true, note: null, received_at: at },
      { host: 'nas', cpuPct: 3, received_at: at },
    ]);
    assert.deepEqual(await testSource(src, opts), { status: 'ok' });
    // someone else's id reads nothing
    assert.deepEqual(await previewSource({ ...src, owner_id: 8 }, opts), []);
  });
});

// ---------------------------------------------------------------- one 401 for everything

test('unknown source, wrong token, non-push source, no header and bad ids all get the same 401', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  sources.addOther('src_rest');
  await withIngest(sources, async (post, base) => {
    const body = { rows: [] };
    const answers = [
      await post('src_nope', token, body),
      await post('src_a', 'not-the-token', body),
      await post('src_a', null, body),
      await post('src_a', token.slice(0, -1), body),
      await post('src_rest', token, body),
      await post('a.b', token, body),
      await post('x'.repeat(65), token, body),
      await post('src_a', null, body, { Authorization: `Basic ${token}` }),
      await post('src_a', null, body, { Authorization: `Bearer ${token} extra` }),
      await post('src_a', null, body, { Authorization: token }),
    ];
    for (const a of answers) {
      assert.equal(a.status, 401);
      assert.deepEqual(a.body, { success: false, error: 'Unauthorized' });
    }
    // and the token in the URL is not a way in
    const res = await fetch(`${base}/api/ingest/src_a?token=${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(res.status, 401);
    assert.equal(sources.calls.savePush, 0, 'nothing was stored by any of them');
  });
});

test('the token is checked before the body is read: a huge or broken body from a stranger is still just a 401', async () => {
  const sources = fakeSources();
  sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    const huge = await post('src_a', 'wrong', JSON.stringify({ rows: [{ a: 'x'.repeat(INGEST_MAX_BODY_BYTES * 2) }] }));
    assert.equal(huge.status, 401);
    const broken = await post('src_a', 'wrong', '{not json');
    assert.equal(broken.status, 401);
  });
});

test('a source deleted between the token check and the write is also the same 401', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  sources.savePush = async () => false;
  await withIngest(sources, async (post) => {
    const res = await post('src_a', token, { rows: [] });
    assert.deepEqual([res.status, res.body], [401, { success: false, error: 'Unauthorized' }]);
  });
});

test('a database failure answers with a generic envelope, not the error text', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  sources.savePush = async () => { throw new Error('ER_SECRET_TABLE_NAME at 10.0.0.5'); };
  const app = express();
  app.use('/api/ingest', CreateIngestRouter({ sources, limiters: CreateLimiters() }));
  app.use(require('../Web/backend/lib/envelope.js').errorMiddleware);
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/ingest/src_a`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{"rows":[]}',
    });
    const text = await res.text();
    assert.equal(res.status, 500);
    assert.doesNotMatch(text, /SECRET|10\.0\.0\.5/);
  } finally {
    server.close();
  }
});

// ---------------------------------------------------------------- limits

test('the body limit is 256 KB: just under is accepted, over is a 413, and nothing is stored on 413', async () => {
  assert.equal(INGEST_MAX_BODY_BYTES, 256 * 1024);
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    const overhead = JSON.stringify({ rows: [{ a: '' }] }).length;
    const fits = JSON.stringify({ rows: [{ a: 'x'.repeat(INGEST_MAX_BODY_BYTES - overhead) }] });
    assert.equal(fits.length, INGEST_MAX_BODY_BYTES);
    assert.equal((await post('src_a', token, fits)).status, 200);

    const before = sources.calls.savePush;
    const over = JSON.stringify({ rows: [{ a: 'x'.repeat(INGEST_MAX_BODY_BYTES - overhead + 1) }] });
    const res = await post('src_a', token, over);
    assert.equal(res.status, 413);
    assert.equal(res.body.success, false);
    assert.equal(sources.calls.savePush, before);
  });
});

test('too many rows, too many columns, bad shapes and bad JSON are 400s that store nothing', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    const wide = Object.fromEntries(Array.from({ length: 51 }, (_, k) => [`c${k}`, k]));
    const cases = [
      [{ rows: Array.from({ length: 101 }, (_, i) => ({ i })) }, /100 rows/],
      [{ rows: [wide] }, /50 columns/],
      [{ rows: [{ a: { nested: 1 } }] }, /rows\.0\.a/],
      [{ rows: [{ a: [1] }] }, /rows\.0\.a/],
      [{ rows: [{ received_at: 'x' }] }, /reserved/],
      [{ rows: 'x' }, /array/],
      [{ rows: [5] }, /object/],
      [[{ a: 1 }], /array/],
      ['{"rows": [', /not valid JSON/],
    ];
    for (const [body, pattern] of cases) {
      const res = await post('src_a', token, body);
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
      assert.match(res.body.error, pattern);
    }
    assert.equal(sources.calls.savePush, 0);
    // the limits themselves are fine
    const atLimit = await post('src_a', token, { rows: Array.from({ length: 100 }, (_, i) => ({ i })) });
    assert.equal(atLimit.status, 200);
    assert.equal(atLimit.body.data.rows, 100);
  });
});

test('100 rows are accepted and every one is read back; 101 are a 400 that stores nothing', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a', 7);
  await withIngest(sources, async (post) => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ seq: i, label: `row ${i}` }));
    const accepted = await post('src_a', token, { rows });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.data.rows, 100);

    const src = { id: 'src_a', owner_id: 7, type: 'push', key_enc: 'x' };
    const back = await previewSource(src, { decrypt: () => '{}', loadPush: (s) => sources.getPush(s.owner_id, s.id) });
    assert.equal(back.length, 100, 'the connector serves every accepted row');
    assert.deepEqual(back.map((r) => r.seq), rows.map((r) => r.seq), 'in order, newest row included');
    assert.deepEqual(back.at(-1).label, 'row 99');

    const before = sources.calls.savePush;
    const refused = await post('src_a', token, { rows: [...rows, { seq: 100, label: 'row 100' }] });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /100 rows/);
    assert.equal(sources.calls.savePush, before, 'nothing was stored');
    assert.equal(sources.rows.get('src_a').push_data.length, 100, 'the previous snapshot is untouched');
  });
});

// ---------------------------------------------------------------- rate limits

test('a source takes about 12 authenticated pushes a minute, then 429s', async () => {
  assert.equal(INGEST_PER_SOURCE_PER_MINUTE, 12);
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  const other = sources.addPush('src_b');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < INGEST_PER_SOURCE_PER_MINUTE; i += 1) {
      assert.equal((await post('src_a', token, { rows: [] })).status, 200, `push ${i + 1}`);
    }
    const limited = await post('src_a', token, { rows: [] });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.success, false);
    assert.equal((await post('src_b', other, { rows: [] })).status, 200, 'another source has its own budget');
  });
});

test('the responses that carry a token are not cacheable', async () => {
  await withSources(async (call, { state }) => {
    const base = state.base;
    const made = await fetch(`${base}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'a', type: 'push' }) });
    assert.equal(made.headers.get('cache-control'), 'no-store');
    const { data } = await made.json();
    const again = await fetch(`${base}/${data.id}/token`, { method: 'POST' });
    assert.equal(again.headers.get('cache-control'), 'no-store');
  });
});

test('wrong-token traffic cannot use up a real agent\'s budget', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < INGEST_FAILURES_PER_MINUTE - 12; i += 1) {
      assert.equal((await post('src_a', 'guess', { rows: [] })).status, 401);
    }
    for (let i = 0; i < INGEST_PER_SOURCE_PER_MINUTE; i += 1) {
      assert.equal((await post('src_a', token, { rows: [] })).status, 200, `push ${i + 1}`);
    }
  });
});

test('failed requests are limited per IP, which slows down token guessing', async () => {
  assert.equal(INGEST_FAILURES_PER_MINUTE, 30);
  const sources = fakeSources();
  sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < INGEST_FAILURES_PER_MINUTE; i += 1) {
      assert.equal((await post('src_a', `guess${i}`, { rows: [] })).status, 401);
    }
    const lookupsBefore = sources.calls.getPushAuth;
    const blocked = await post('src_a', 'one-more', { rows: [] });
    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.body, { success: false, error: 'Too many requests, try again later' });
    assert.equal(sources.calls.getPushAuth, lookupsBefore, 'the 31st request never reached the database');
    assert.equal(lookupsBefore, INGEST_FAILURES_PER_MINUTE);
  });
});

test('after 30 failures from one IP the 31st request is a 429 and getPushAuth is not called', async () => {
  const sources = fakeSources();
  sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < 30; i += 1) assert.equal((await post('src_a', `guess${i}`, { rows: [] })).status, 401);
    assert.equal(sources.calls.getPushAuth, 30);
    const res = await post('src_a', 'guess30', { rows: [] });
    assert.deepEqual([res.status, res.body], [429, { success: false, error: 'Too many requests, try again later' }]);
    assert.equal(sources.calls.getPushAuth, 30, 'no lookup for the 31st');
    // for any id, however malformed
    assert.equal((await post('a.b', 'x', { rows: [] })).status, 429);
    assert.equal(sources.calls.getPushAuth, 30);
  });
});

test('valid pushes never add to the failure count', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < 10; i += 1) assert.equal((await post('src_a', token, { rows: [{ i }] })).status, 200);
    // ten valid pushes in, all 30 failures are still answered 401: none of those pushes was counted
    for (let i = 0; i < INGEST_FAILURES_PER_MINUTE; i += 1) {
      assert.equal((await post('src_a', `guess${i}`, { rows: [] })).status, 401, `failure ${i + 1}`);
    }
    assert.equal((await post('src_a', 'guess-more', { rows: [] })).status, 429);
  });
});

test('an address that is over the failure limit is refused before the lookup, even with a valid token', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  await withIngest(sources, async (post) => {
    for (let i = 0; i < INGEST_FAILURES_PER_MINUTE; i += 1) await post('src_a', `guess${i}`, { rows: [] });
    const lookups = sources.calls.getPushAuth;
    const real = await post('src_a', token, { rows: [{ a: 1 }] });
    assert.equal(real.status, 429, 'the lookup is how a valid token is told from a guess, so it is skipped for everyone');
    assert.equal(sources.calls.getPushAuth, lookups);
    assert.equal(sources.calls.savePush, 0);
  });
});

test('the per-source limit is one budget however the id is spelled', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_AbC');
  await withIngest(sources, async (post) => {
    const spellings = ['src_AbC', 'src_abc', 'SRC_ABC', 'src_aBc'];
    for (let i = 0; i < INGEST_PER_SOURCE_PER_MINUTE; i += 1) {
      assert.equal((await post(spellings[i % spellings.length], token, { rows: [] })).status, 200);
    }
    assert.equal((await post('SRC_abc', token, { rows: [] })).status, 429);
  });
});

test('a token regenerated while an upload is in flight cannot finish that upload', async () => {
  const sources = fakeSources();
  const token = sources.addPush('src_a');
  const real = sources.savePush;
  // the owner regenerates after authentication, before the write
  sources.savePush = async (id, data, hash) => {
    sources.rows.get(id).push_token_hash = createToken().tokenHash;
    return real(id, data, hash);
  };
  await withIngest(sources, async (post) => {
    const res = await post('src_a', token, { rows: [{ a: 1 }] });
    assert.deepEqual([res.status, res.body], [401, { success: false, error: 'Unauthorized' }]);
    assert.equal(sources.rows.get('src_a').push_data, null);
  });
});

// ---------------------------------------------------------------- creating and regenerating tokens

async function withSources(fn, { type } = {}) {
  const created = [];
  const state = new Map(); // id -> { type, hash }
  const box = { encryptKey: (k) => `enc(${k})`, last4: (k) => String(k).slice(-4) };
  let n = 0;
  const sources = {
    list: async () => (type === 'full' ? Array.from({ length: MAX_SOURCES_PER_USER }, (_, i) => ({ id: `s${i}` })) : []),
    get: async (userId, id) => (userId === 7 && state.has(id) ? { id, type: state.get(id).type } : null),
    create: async (userId, row) => { created.push({ userId, ...row }); state.set(row.id, { type: row.type, hash: null }); },
    createPush: async (userId, row) => { created.push({ userId, type: 'push', ...row }); state.set(row.id, { type: 'push', hash: row.tokenHash }); },
    setPushToken: async (userId, id, hash) => {
      if (userId !== 7 || !state.has(id) || state.get(id).type !== 'push') return false;
      state.get(id).hash = hash;
      return true;
    },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/sources', (req, _res, next) => { req.userId = 7; next(); },
    CreateSourcesRouter({ sources, cryptoBox: box, newId: () => `src_${(n += 1)}` }));
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/sources`;
  const call = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  try {
    state.base = base;
    await fn(call, { created, state });
  } finally {
    server.close();
  }
}

test('creating a push source returns the token once and stores only its hash', async () => {
  await withSources(async (call, { created, state }) => {
    const res = await call('POST', '', { name: 'Homelab', type: 'push' });
    assert.equal(res.status, 201);
    const { id, token } = res.body.data;
    assert.equal(id, 'src_1');
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(state.get(id).hash, hashToken(token));
    assert.equal(created.length, 1);
    const stored = JSON.stringify(created[0]);
    assert.equal(stored.includes(token), false, 'the token itself is not passed to the repo');
    assert.equal(created[0].keyLast4, '----', 'no part of the token is kept as the "last 4"');
    assert.equal(created[0].keyEnc, 'enc({})');
  });
});

test('a push source needs no key, and any key sent is ignored', async () => {
  await withSources(async (call, { created }) => {
    assert.equal((await call('POST', '', { name: 'a', type: 'push' })).status, 201);
    assert.equal((await call('POST', '', { name: 'b', type: 'push', key: 'https://example.com/secret?token=abc' })).status, 201);
    assert.equal(created.every((c) => c.keyEnc === 'enc({})'), true);
    assert.equal(JSON.stringify(created).includes('secret'), false);
    // other types still need one
    assert.equal((await call('POST', '', { name: 'c', type: 'rest' })).status, 400);
  });
});

test('push sources count toward the per-user source limit', async () => {
  await withSources(async (call) => {
    const res = await call('POST', '', { name: 'one more', type: 'push' });
    assert.equal(res.status, 409);
    assert.match(res.body.error, new RegExp(`${MAX_SOURCES_PER_USER}`));
  }, { type: 'full' });
});

test('regenerating gives a new token and the old one stops working', async () => {
  await withSources(async (call, { state }) => {
    const first = (await call('POST', '', { name: 'Homelab', type: 'push' })).body.data;
    const oldHash = state.get(first.id).hash;
    const res = await call('POST', `/${first.id}/token`);
    assert.equal(res.status, 200);
    const fresh = res.body.data.token;
    assert.notEqual(fresh, first.token);
    assert.equal(state.get(first.id).hash, hashToken(fresh));
    assert.notEqual(state.get(first.id).hash, oldHash);
    const { tokenMatches } = require('../Web/backend/lib/tokens.js');
    assert.equal(tokenMatches(first.token, state.get(first.id).hash), false);
    assert.equal(tokenMatches(fresh, state.get(first.id).hash), true);
  });
});

test('regenerating is the owner\'s only: unknown id is 404, a non-push source is 400', async () => {
  await withSources(async (call) => {
    assert.equal((await call('POST', '/src_missing/token')).status, 404);
    assert.equal((await call('POST', '/bad.id/token')).status, 400);
    const rest = await call('POST', '', { name: 'api', type: 'rest', key: 'https://example.com/x' });
    const res = await call('POST', `/${rest.body.data.id}/token`);
    assert.equal(res.status, 400);
    assert.equal(res.body.data, undefined);
  });
});

test('the real app mounts /api/ingest ahead of the app-wide parser and the session check', async () => {
  const app = CreateApp();
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    // 1.5 MB is under the app's 1 MB json limit only if that parser never saw it; and a malformed id
    // means no database lookup. Both end in the ingest router's 401, not a 413 or a login redirect.
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/ingest/not.an.id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nope' },
      body: JSON.stringify({ rows: [{ a: 'x'.repeat(1_500_000) }] }),
    });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { success: false, error: 'Unauthorized' });
  } finally {
    server.close();
  }
});
