// The Kiro power installs from its own folder (power-hibeam/), with no clone
// and no npm install, so power-hibeam/server.mjs must be a complete, current
// bundle of mcp/hibeam-server.mjs. Rebuild with: npm run build:power
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BuildPower } from '../tools/build-power.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const powerDir = path.join(root, 'power-hibeam');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('power-hibeam/server.mjs matches a fresh build (run npm run build:power)', async () => {
  const { outputFiles } = await BuildPower({ write: false });
  const fresh = outputFiles.find((f) => f.path.endsWith('server.mjs')).text;
  assert.ok(fresh === read('power-hibeam/server.mjs'), 'power-hibeam/server.mjs is stale: run npm run build:power');
});

test('the bundle imports nothing outside its folder except Node built-ins and optional Playwright', async () => {
  const { metafile } = await BuildPower({ write: false });
  const externals = Object.values(metafile.outputs).flatMap((o) => o.imports).filter((i) => i.external).map((i) => i.path);
  const bad = externals.filter((s) => !s.startsWith('node:') && s !== 'playwright' && !NODE_BUILTINS.has(s.split('/')[0]));
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(externals.includes('playwright'), 'Playwright stays external');
  assert.ok(!read('power-hibeam/server.mjs').includes('../mcp/'), 'no path back into the repo');
});

test('the power defaults to the public site; the repo server defaults to localhost', () => {
  assert.match(read('power-hibeam/server.mjs'), /"https:\/\/hibeam\.somab\.dev"/);
  assert.match(read('mcp/hibeam-server.mjs'), /'http:\/\/localhost:8000'/);
});

test('plugin.json has every field the Kiro registry asks for', () => {
  const p = JSON.parse(read('power-hibeam/plugin.json'));
  assert.equal(p.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.match(p.name, /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
  assert.match(p.version, /^\d+\.\d+\.\d+$/);
  assert.ok(p.description.length > 20);
  assert.ok(p.author?.name && p.author?.url);
  assert.ok(Array.isArray(p.keywords) && p.keywords.length >= 3);
  assert.equal(p.license, 'MIT');
  assert.match(p.repository, /github\.com\/Samsong1018\/HiBeam$/);
});

test('mcp.json starts the bundled server from the power folder', () => {
  const m = JSON.parse(read('power-hibeam/mcp.json'));
  const s = m.mcpServers.hibeam;
  assert.equal(s.type, 'stdio');
  assert.ok(s.args.includes('${PLUGIN_ROOT}/server.mjs'));
});

test('the READMEs link a privacy policy and a support contact', () => {
  assert.ok(fs.existsSync(path.join(root, 'PRIVACY.md')));
  for (const f of ['README.md', 'power-hibeam/README.md']) {
    const src = read(f);
    assert.match(src, /\[Privacy Policy\]\([^)]*PRIVACY\.md\)/, f);
    assert.match(src, /github\.com\/Samsong1018\/HiBeam\/issues/, f);
  }
});

test('a copy of the power folder alone starts and lists all 18 tools', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibeam-power-'));
  try {
    fs.cpSync(powerDir, dir, { recursive: true });
    // no credentials and an unreachable server: listing tools must not need either
    const env = { PATH: process.env.PATH, HOME: dir, HIBEAM_BASE_URL: 'http://127.0.0.1:9' };
    const child = spawn(process.execPath, [path.join(dir, 'server.mjs')], { cwd: dir, env });
    const replies = new Map();
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const msg = JSON.parse(line); replies.get(msg.id)?.(msg); } catch { /* not JSON-RPC */ }
      }
    });
    let next = 0;
    const call = (method, params) => new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 10000);
      replies.set(id, (msg) => { clearTimeout(timer); resolve(msg); });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
    try {
      const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
      assert.equal(init.result.serverInfo.name, 'hibeam');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      const list = await call('tools/list', {});
      assert.equal(list.result.tools.length, 18);
    } finally {
      child.kill();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const NODE_BUILTINS = new Set((await import('node:module')).builtinModules);
