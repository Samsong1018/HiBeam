// Feature: generate-dashboard-tool, Property 6: The tool contract holds end to end
// **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 7.2**
// Starts mcp/hibeam-server.mjs as a child process and talks MCP over stdio. The child's fetch is
// replaced by generate-dashboard-tool-fake-fetch.mjs, so there is no network and no database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { explainSection } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generate-dashboard-tool-arbitraries.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '..', 'mcp', 'hibeam-server.mjs');
const PRELOAD = path.join(HERE, 'generate-dashboard-tool-fake-fetch.mjs');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gdt-p6-'));
const FIXTURE = path.join(DIR, 'fixture.json');
const LOG = path.join(DIR, 'log.jsonl');

let client;
before(async () => {
  fs.writeFileSync(FIXTURE, '{}');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', PRELOAD, SERVER],
    env: {
      PATH: process.env.PATH,
      HOME: DIR,
      HIBEAM_BASE_URL: 'http://fake.invalid',
      HIBEAM_USERNAME: 'tester',
      HIBEAM_PASSWORD: 'not-a-real-password',
      HIBEAM_FAKE_FIXTURE: FIXTURE,
      HIBEAM_FAKE_LOG: LOG,
    },
    stderr: 'ignore',
  });
  client = new Client({ name: 'gdt-p6', version: '1.0.0' });
  await client.connect(transport);
});
after(async () => {
  await client?.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
  .filter((r) => r.path !== '/api/auth/login');
const resetLog = () => fs.writeFileSync(LOG, '');
const text = (res) => res.content[0].text;
const noIds = (def) => JSON.parse(JSON.stringify(def, (k, v) => (k === 'id' ? undefined : v)));

const SENTINEL = 'QZXd34db33f00';
const previewKind = fc.constantFrom('rows', 'rows', 'rows', 'object', 'null');
const sourceCase = fc.record({ name: fc.constantFrom('Services', 'Money', 'n'.repeat(90)), rows: arb.tableRows, kind: previewKind });

async function call(args) {
  resetLog();
  const res = await client.callTool({ name: 'generate_dashboard', arguments: args });
  return { res, log: requests() };
}

test('Property 6: preview writes nothing, create writes one board, and both explain every source', async () => {
  await fc.assert(fc.asyncProperty(
    fc.array(sourceCase, { minLength: 1, maxLength: 3 }),
    fc.constantFrom(undefined, 24, 48, 72, 96),
    fc.constantFrom('omitted', 'false'),
    async (cases, columns, previewMode) => {
      const sources = cases.map((c, i) => ({ id: `s${i}`, name: c.name, type: 'rest' }));
      const planted = cases.map((c) => (c.kind === 'rows' ? c.rows.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? { ...r, secretNote: SENTINEL } : r)) : c.kind === 'object' ? { rows: [1] } : null));
      fs.writeFileSync(FIXTURE, JSON.stringify({ sources, previews: Object.fromEntries(sources.map((s, i) => [s.id, planted[i]])) }));
      const ids = sources.map((s) => s.id);
      const base = { source_ids: ids, name: 'Board', ...(columns ? { columns } : {}) };

      const prev = await call(previewMode === 'false' ? { ...base, create: false } : base);
      assert.ok(!prev.res.isError, text(prev.res));
      assert.deepEqual(prev.log.map((r) => `${r.method} ${r.path}`),
        ['GET /api/sources', ...ids.map((id) => `GET /api/sources/${id}/preview`)]);
      assert.ok(prev.log.every((r) => r.method === 'GET'), 'preview sends no POST');
      const body = JSON.parse(text(prev.res));
      assert.deepEqual(body.reasons, sources.map((s, i) => explainSection(s, Array.isArray(planted[i]) ? planted[i] : [])));
      assert.equal(body.definition.grid.columns, columns || 48);
      assert.equal(body.definition.grid.showGrid, true);
      assert.equal(body.definition.name, 'Board');
      assert.ok(!text(prev.res).includes(SENTINEL), 'preview text holds no row value');

      const made = await call({ ...base, create: true });
      assert.ok(!made.res.isError, text(made.res));
      const posts = made.log.filter((r) => r.method === 'POST');
      assert.equal(posts.length, 1);
      assert.equal(posts[0].path, '/api/dashboards');
      assert.deepEqual(noIds(posts[0].body), noIds(body.definition));
      assert.match(text(made.res), /^Created dashboard/);
      assert.ok(text(made.res).includes('Why it looks like this:'));
      assert.ok(text(made.res).endsWith(JSON.stringify(body.reasons, null, 2)));
      assert.ok(!text(made.res).includes(SENTINEL), 'create text holds no row value');
    },
  ), { numRuns: 12 });
});

test('Property 6: an unknown id lists every missing id and requests no preview', async () => {
  fs.writeFileSync(FIXTURE, JSON.stringify({ sources: [{ id: 'real', name: 'R', type: 'rest' }], previews: { real: [{ a: 1 }] } }));
  await fc.assert(fc.asyncProperty(
    fc.uniqueArray(fc.constantFrom('nope', 'gone', 'x1'), { minLength: 1, maxLength: 3 }),
    fc.boolean(),
    fc.boolean(),
    async (missing, realFirst, create) => {
      const ids = realFirst ? ['real', ...missing] : [...missing, 'real'];
      const { res, log } = await call({ source_ids: ids, name: 'B', create });
      assert.equal(res.isError, true);
      assert.ok(text(res).includes(`Unknown source id(s): ${missing.join(', ')}`), text(res));
      assert.deepEqual(log.map((r) => `${r.method} ${r.path}`), ['GET /api/sources']);
    },
  ), { numRuns: 8 });
});

test('a failed save is an error result (example)', async () => {
  fs.writeFileSync(FIXTURE, JSON.stringify({ sources: [{ id: 's0', name: 'S', type: 'rest' }], previews: { s0: [{ a: 1 }] }, saveStatus: 500 }));
  const { res, log } = await call({ source_ids: ['s0'], name: 'B', create: true });
  assert.equal(res.isError, true);
  assert.match(text(res), /^Error: Could not save/);
  assert.equal(log.filter((r) => r.method === 'POST').length, 1);
});

test('the argument limits are enforced (example)', async () => {
  fs.writeFileSync(FIXTURE, JSON.stringify({ sources: [], previews: {} }));
  const bad = [
    { source_ids: [], name: 'B' },
    { source_ids: Array.from({ length: 11 }, (_, i) => `s${i}`), name: 'B' },
    { source_ids: ['s'], name: '' },
    { source_ids: ['s'], name: 'n'.repeat(121) },
    { source_ids: ['s'], name: 'B', columns: 30 },
  ];
  for (const args of bad) {
    resetLog();
    const res = await client.callTool({ name: 'generate_dashboard', arguments: args }).catch((e) => ({ isError: true, content: [{ text: String(e) }] }));
    assert.equal(res.isError, true, JSON.stringify(args));
    assert.equal(requests().length, 0, 'bad arguments reach no API');
  }
});
