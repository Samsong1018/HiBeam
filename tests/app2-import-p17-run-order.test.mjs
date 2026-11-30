// Feature: app2-monthly-import, Property 17: The board is updated only after every source is uploaded and tested
// **Validates: Requirements 4.2, 4.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { RunImport } from '../APP2/import/monthly-import.mjs';
import { SHEETS } from '../APP2/import/report.mjs';

const SAMPLE = new URL('../APP2/John_Doe_finance.xlsx', import.meta.url).pathname;
const TEMPLATE = new URL('../APP2/dashboard.template.json', import.meta.url);
const KEYS = ['budget', 'spending', 'networth', 'accounts', 'debts'];
const SOURCES = Object.fromEntries(KEYS.map((k) => [k, `src_${k}`]));

// failAt: which sheet breaks (0-4, or 5 for none); how: the upload throws, the test says error, or the test says nothing
test('with a failure at any sheet, nothing after it runs and the board is never patched; with none, the patch is last and once', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'app2-p17-'));
  const state = path.join(dir, 'state.json');
  await fs.writeFile(state, JSON.stringify({ dashboardId: 'dash_1', sources: SOURCES }));
  const definition = JSON.parse((await fs.readFile(TEMPLATE, 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, k) => SOURCES[k]));
  try {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 5 }), fc.constantFrom('put', 'error', 'silent'), async (failAt, how) => {
      const calls = [];
      const id = (p) => p.split('/')[3];
      const client = {
        baseUrl: 'http://x.test',
        putFile: async (p) => { calls.push(`put:${id(p)}`); if (id(p) === SOURCES[KEYS[failAt]] && how === 'put') throw new Error('upload refused'); },
        post: async (p) => { calls.push(`test:${id(p)}`); return id(p) === SOURCES[KEYS[failAt]] && how !== 'put' ? (how === 'error' ? { status: 'error', reason: 'no such sheet' } : undefined) : { status: 'ok' }; },
        get: async () => { calls.push('get'); return { definition }; },
        patch: async () => { calls.push('patch'); },
      };
      const run = RunImport([SAMPLE, '--state', state, '--year', '2026'], { createClient: () => client, log: () => {}, hints: false });
      if (failAt === 5) {
        await run;
        assert.deepEqual(calls, [...KEYS.flatMap((k) => [`put:src_${k}`, `test:src_${k}`]), 'get', 'patch']);
        return;
      }
      const wantName = SHEETS[KEYS[failAt]].name;
      await assert.rejects(run, (err) => how === 'put' ? /upload refused/.test(err.message) : err.message.includes(`"${wantName}"`));
      assert.ok(!calls.includes('patch') && !calls.includes('get'));
      assert.equal(calls.at(-1), how === 'put' ? `put:src_${KEYS[failAt]}` : `test:src_${KEYS[failAt]}`, 'nothing runs after the failing step');
    }), { numRuns: 40 });
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
