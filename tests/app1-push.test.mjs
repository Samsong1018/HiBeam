// APP1 agent push mode: argument parsing, the https rule, the request it sends, and what a
// failure looks like. Pure functions and an injected fetch; no network.
// Spec: .kiro/specs/push-source (Requirements 7.1-7.7)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import {
  ParsePushArgs, PushConfigError, PushOnce, BuildPushBody, ToPushRows,
  DEFAULT_INTERVAL_SECONDS, MIN_INTERVAL_SECONDS, MAX_PUSH_ROWS,
} from '../APP1/agent/push.mjs';
import { DemoMetrics, DemoHistory, DemoServices } from '../APP1/agent/simulate.mjs';

const require = createRequire(import.meta.url);
const { validatePushBody } = require('../Web/backend/lib/validators.js');

const URL_OK = 'https://hibeam.example/api/ingest/src_abc123';
const ENV = { HIBEAM_PUSH_TOKEN: 'tok_secret_value_123' };
const parse = (args, env = ENV) => ParsePushArgs(args, env);
const refuses = (args, env, pattern) => assert.throws(() => parse(args, env), (e) => e instanceof PushConfigError && pattern.test(e.message));

test('without --push the agent runs as before', () => {
  assert.deepEqual(ParsePushArgs([], ENV), { enabled: false });
  assert.deepEqual(ParsePushArgs(['--other'], {}), { enabled: false });
});

test('--push takes a URL, defaults to the history dataset every 60 seconds, and reads the token from the environment', () => {
  const cfg = parse(['--push', URL_OK]);
  assert.deepEqual(cfg, { enabled: true, url: URL_OK, dataset: 'history', intervalSeconds: DEFAULT_INTERVAL_SECONDS, token: ENV.HIBEAM_PUSH_TOKEN });
  assert.equal(DEFAULT_INTERVAL_SECONDS, 60);
  assert.deepEqual(parse([`--push=${URL_OK}`, '--dataset=services', '--interval=30']).dataset, 'services');
  assert.equal(parse(['--push', URL_OK, '--interval', '30']).intervalSeconds, 30);
  assert.equal(parse(['--push', URL_OK, '--dataset', 'metrics']).dataset, 'metrics');
});

test('the token is never taken from the command line', () => {
  refuses(['--push', URL_OK, '--token', 'abc'], ENV, /HIBEAM_PUSH_TOKEN/);
  refuses(['--push', URL_OK, '--token=abc'], ENV, /HIBEAM_PUSH_TOKEN/);
  refuses(['--token', 'abc'], ENV, /HIBEAM_PUSH_TOKEN/); // even without --push
  refuses(['--push', URL_OK], {}, /HIBEAM_PUSH_TOKEN/);
  refuses(['--push', URL_OK], { HIBEAM_PUSH_TOKEN: '   ' }, /HIBEAM_PUSH_TOKEN/);
});

test('the token never appears in an error message', () => {
  for (const args of [['--push', 'not a url'], ['--push', 'http://hibeam.example/x'], ['--push', URL_OK, '--interval', '1'], ['--push', URL_OK, '--dataset', 'logs']]) {
    try {
      parse(args);
      assert.fail('should have refused');
    } catch (e) {
      assert.equal(e.message.includes(ENV.HIBEAM_PUSH_TOKEN), false);
    }
  }
});

test('clear-text http:// is refused except for localhost', () => {
  refuses(['--push', 'http://hibeam.example/api/ingest/src_a'], ENV, /https/);
  refuses(['--push', 'http://192.168.1.10/api/ingest/src_a'], ENV, /https/);
  refuses(['--push', 'ftp://hibeam.example/x'], ENV, /https/);
  assert.equal(parse(['--push', 'http://localhost:8000/api/ingest/src_a']).enabled, true);
  assert.equal(parse(['--push', 'http://127.0.0.1:8000/api/ingest/src_a']).enabled, true);
  assert.equal(parse(['--push', 'http://[::1]:8000/api/ingest/src_a']).enabled, true);
  refuses(['--push', 'http://localhost.evil.example/api/ingest/src_a'], ENV, /https/);
});

test('a URL with credentials or a query string is refused, so a secret can\'t ride in it', () => {
  refuses(['--push', 'https://user:pw@hibeam.example/api/ingest/src_a'], ENV, /username or password/);
  refuses(['--push', 'https://hibeam.example/api/ingest/src_a?token=abc'], ENV, /query string/);
  refuses(['--push', 'https://hibeam.example/api/ingest/src_a#frag'], ENV, /query string/);
  refuses(['--push'], ENV, /needs a value/);
  refuses(['--push', 'nope'], ENV, /full URL/);
});

test('the interval has a floor that keeps the agent under the server\'s rate limit', () => {
  assert.equal(MIN_INTERVAL_SECONDS, 10);
  assert.equal(parse(['--push', URL_OK, '--interval', '10']).intervalSeconds, 10);
  for (const bad of ['9', '0', '-5', '1.5', 'abc', '', '86401']) {
    refuses(['--push', URL_OK, `--interval=${bad}`], ENV, /--interval/);
  }
  // 10s is 6 a minute; the server takes about 12
  assert.ok(60 / MIN_INTERVAL_SECONDS <= 12);
});

test('only the datasets that are rows can be pushed', () => {
  refuses(['--push', URL_OK, '--dataset', 'logs'], ENV, /--dataset/);
  refuses(['--push', URL_OK, '--dataset', ''], ENV, /--dataset/);
});

// ---------------------------------------------------------------- the request

function fakeFetch(answer) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  fn.calls = calls;
  return fn;
}

test('one POST, with the token in the Authorization header and nowhere else', async () => {
  const cfg = parse(['--push', URL_OK]);
  const f = fakeFetch({ ok: true, status: 200 });
  const result = await PushOnce(cfg, [{ host: 'crypt-01', cpuPct: 12.5 }], f);
  assert.deepEqual(result, { ok: true });
  assert.equal(f.calls.length, 1);
  const { url, init } = f.calls[0];
  assert.equal(url, URL_OK);
  assert.equal(url.includes(ENV.HIBEAM_PUSH_TOKEN), false);
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, `Bearer ${ENV.HIBEAM_PUSH_TOKEN}`);
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.equal(init.body.includes(ENV.HIBEAM_PUSH_TOKEN), false);
  assert.equal(init.redirect, 'error', 'a redirect must not carry the token somewhere else');
  assert.deepEqual(JSON.parse(init.body), { rows: [{ host: 'crypt-01', cpuPct: 12.5 }] });
});

test('a failed POST is reported and not retried, queued or repeated', async () => {
  const cfg = parse(['--push', URL_OK]);
  for (const [answer, pattern] of [
    [{ ok: false, status: 401 }, /HTTP 401/],
    [{ ok: false, status: 429 }, /HTTP 429/],
    [{ ok: false, status: 503 }, /HTTP 503/],
    [Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }), /ECONNREFUSED/],
    [Object.assign(new Error('timed out'), { name: 'TimeoutError' }), /TimeoutError/],
  ]) {
    const f = fakeFetch(answer);
    const result = await PushOnce(cfg, [{ a: 1 }], f);
    assert.equal(result.ok, false);
    assert.match(result.reason, pattern);
    assert.equal(result.reason.includes(ENV.HIBEAM_PUSH_TOKEN), false);
    assert.equal(f.calls.length, 1, 'exactly one attempt per call');
  }
});

// ---------------------------------------------------------------- the rows

test('what the agent sends passes HiBeam\'s own validator', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const sets = {
    metrics: [DemoMetrics(now, new Date(now.getTime() - 3600_000), 'crypt-01')],
    history: DemoHistory(now, 30, 100),
    services: DemoServices(now),
  };
  for (const [name, rows] of Object.entries(sets)) {
    assert.ok(rows.length > 0, name);
    const result = validatePushBody(JSON.parse(BuildPushBody(rows)));
    assert.equal(result.ok, true, `${name}: ${JSON.stringify(result.fields)}`);
    assert.equal(result.value.length, rows.length);
  }
});

test('values HiBeam would refuse are sent as null, and an oversized set is cut here', () => {
  const rows = ToPushRows([{ a: 1, b: { x: 1 }, c: [1], d: undefined, e: Number.NaN, f: Infinity, g: 'ok', h: true, i: null }, 'junk', null, [1]]);
  assert.deepEqual(rows, [{ a: 1, b: null, c: null, d: null, e: null, f: null, g: 'ok', h: true, i: null }]);
  assert.equal(ToPushRows(Array.from({ length: MAX_PUSH_ROWS + 5 }, (_, i) => ({ i }))).length, MAX_PUSH_ROWS);
  assert.deepEqual(ToPushRows(undefined), []);
});

// ---------------------------------------------------------------- the agent file

test('agent.mjs opens no port in push mode and never reads the token from argv', () => {
  const src = readFileSync(new URL('../APP1/agent/agent.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(_push\.enabled\)\s*\{\s*RunPush\(_push\);\s*\}\s*else\s*\{\s*http\.createServer/);
  assert.match(src, /!_push\.enabled && _config\.token\.length < 24/);
  assert.equal(/process\.argv[^;\n]*TOKEN|HIBEAM_PUSH_TOKEN[^;\n]*argv/i.test(src), false);
  // one timer chain, not setInterval, so a slow POST can't overlap the next
  const run = src.slice(src.indexOf('function RunPush'), src.indexOf('if (!_demo) StartSampling()'));
  assert.equal(run.includes('setInterval'), false);
});
