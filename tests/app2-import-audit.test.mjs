// Example tests from the Kiro audit of the APP2 monthly import: the limits and flows no property covers.
// Spec: .kiro/specs/app2-monthly-import/ (results.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ReadWorkbook, MAX_BYTES } from '../APP2/import/workbook.mjs';
import { RunImport } from '../APP2/import/monthly-import.mjs';

const libExcel = createRequire(import.meta.url)('exceljs');
const SAMPLE = new URL('../APP2/John_Doe_finance.xlsx', import.meta.url).pathname;
const TempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'app2-audit-'));

test('1.4: only .xlsx is read, in any letter case; a file over 5 MB is refused before it is parsed, exactly 5 MB is not', async () => {
  const dir = await TempDir();
  try {
    await assert.rejects(ReadWorkbook(path.join(dir, 'book.xls')), /not an \.xlsx/);
    await assert.rejects(ReadWorkbook(path.join(dir, 'book.csv')), /not an \.xlsx/);
    const over = path.join(dir, 'over.xlsx');
    await fs.writeFile(over, Buffer.alloc(MAX_BYTES + 1));
    await assert.rejects(ReadWorkbook(over), /larger than 5 MB/);
    const exact = path.join(dir, 'exact.xlsx');
    await fs.writeFile(exact, Buffer.alloc(MAX_BYTES));
    await assert.rejects(ReadWorkbook(exact), (err) => !/larger than 5 MB/.test(err.message), 'exactly 5 MB passes the size check and fails later, as a bad zip');
    await fs.copyFile(SAMPLE, path.join(dir, 'SAMPLE.XLSX'));
    assert.ok((await ReadWorkbook(path.join(dir, 'SAMPLE.XLSX')))['Budget vs Actual'].length > 0);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('1.6: a sheet or a column named __proto__ is kept as data and does not change a prototype', async () => {
  const dir = await TempDir();
  const file = path.join(dir, 'book.xlsx');
  try {
    const book = new libExcel.Workbook();
    book.addWorksheet('__proto__').addRows([['Category', '__proto__', 'toString'], ['__proto__', 'x', 'y']]);
    await book.xlsx.writeFile(file);
    const sheets = await ReadWorkbook(file);
    assert.equal(Object.getPrototypeOf(sheets), Object.prototype);
    assert.deepEqual(Object.keys(sheets), ['__proto__']);
    const rows = sheets['__proto__'] ?? Object.getOwnPropertyDescriptor(sheets, '__proto__').value;
    assert.equal(Object.getPrototypeOf(rows[0]), Object.prototype);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['Category', '__proto__', 'toString']);
    assert.equal(Object.getOwnPropertyDescriptor(rows[0], '__proto__').value, 'x');
    assert.equal({}.polluted, undefined);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

function FakeClient(pCalls) {
  return {
    baseUrl: 'http://x.test',
    putFile: async (p) => { pCalls.push(`PUT ${p}`); },
    post: async (p, b) => { pCalls.push(`POST ${p}`); return p === '/api/sources' ? { id: `src_${pCalls.length}` } : p === '/api/dashboards' ? { id: 'dash_new' } : { status: 'ok' }; },
    get: async () => { throw new Error('setup reads nothing'); },
    patch: async () => { throw new Error('setup patches nothing'); },
  };
}

test('4.1: --setup makes one Excel source per sheet, uploads and tests each, creates the board with no placeholder left, and writes the state file', async () => {
  const dir = await TempDir();
  const state = path.join(dir, 'state.json');
  const calls = [];
  const bodies = [];
  try {
    const client = FakeClient(calls);
    const post = client.post;
    client.post = async (p, b) => { bodies.push([p, b]); return post(p, b); };
    await RunImport([SAMPLE, '--setup', '--state', state, '--year', '2026'], { createClient: () => client, log: () => {}, hints: false });
    const created = bodies.filter(([p]) => p === '/api/sources').map(([, b]) => b);
    assert.equal(created.length, 5);
    created.forEach((b) => assert.equal(b.type, 'excel'));
    assert.deepEqual(created.map((b) => JSON.parse(b.key).sheet), ['Budget vs Actual', 'Monthly Spending', 'Net Worth', 'Accounts', 'Debts']);
    const board = bodies.find(([p]) => p === '/api/dashboards')[1];
    assert.ok(!JSON.stringify(board).includes('{{'));
    assert.equal(board.widgets.find((w) => w.id === 'w_title').config.text, 'John Doe · November 2026');
    const saved = JSON.parse(await fs.readFile(state, 'utf8'));
    assert.equal(saved.dashboardId, 'dash_new');
    assert.deepEqual(Object.keys(saved.sources), ['budget', 'spending', 'networth', 'accounts', 'debts']);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('4.3: --dry-run prints the report and never creates a client', async () => {
  const lines = [];
  const out = await RunImport([SAMPLE, '--dry-run', '--year', '2026'], { createClient: () => { throw new Error('network'); }, log: (t) => lines.push(t) });
  assert.equal(out.client, null);
  assert.match(lines.join('\n'), /John Doe · November 2026\nSpent \$3,393 of \$3,400 budgeted\nThis month: Clothing/);
});

test('4.2: the closing lines give the view link and the suggested PDF name', async () => {
  const dir = await TempDir();
  const state = path.join(dir, 'state.json');
  const sources = { budget: 'a', spending: 'b', networth: 'c', accounts: 'd', debts: 'e' };
  const template = (await fs.readFile(new URL('../APP2/dashboard.template.json', import.meta.url), 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, k) => sources[k]);
  await fs.writeFile(state, JSON.stringify({ dashboardId: 'dash/1', sources }));
  const lines = [];
  try {
    const client = { baseUrl: 'http://x.test', putFile: async () => {}, post: async () => ({ status: 'ok' }), get: async () => ({ definition: JSON.parse(template) }), patch: async () => {} };
    await RunImport([SAMPLE, '--state', state, '--year', '2026'], { createClient: () => client, log: (t) => lines.push(t) });
    assert.ok(lines.includes('Board: http://x.test/view/dash%2F1'));
    assert.ok(lines.some((l) => l.endsWith('money-report-2026-11.pdf')));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
