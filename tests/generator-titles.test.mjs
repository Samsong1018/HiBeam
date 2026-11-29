// Generated widget titles read like labels, not column names:
// cpuPct -> "CPU %", memUsedMb -> "Memory used (MB)". Names a person
// already wrote ("Budget ($)", "Net Worth") are left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fieldTitle, generateSection } from '../Web/frontend/scripts/editor/generator.js';

test('camelCase and snake_case become sentence case', () => {
  assert.equal(fieldTitle('uptimeHours'), 'Uptime hours');
  assert.equal(fieldTitle('response_time'), 'Response time');
  assert.equal(fieldTitle('bytes'), 'Bytes');
  assert.equal(fieldTitle('status'), 'Status');
});

test('known short forms expand to units and acronyms', () => {
  assert.equal(fieldTitle('cpuPct'), 'CPU %');
  assert.equal(fieldTitle('memPct'), 'Memory %');
  assert.equal(fieldTitle('diskPct'), 'Disk %');
  assert.equal(fieldTitle('memUsedMb'), 'Memory used (MB)');
  assert.equal(fieldTitle('diskTotalGb'), 'Disk total (GB)');
  assert.equal(fieldTitle('latency_ms'), 'Latency (ms)');
  assert.equal(fieldTitle('clientIp'), 'Client IP');
});

test('names that already read as labels are kept as written', () => {
  assert.equal(fieldTitle('Budget ($)'), 'Budget ($)');
  assert.equal(fieldTitle('Net Worth'), 'Net Worth');
  assert.equal(fieldTitle('Category'), 'Category');
});

test('odd input never throws and never comes back empty', () => {
  for (const name of ['', '_', '__x__', '123', 'ABC', 'a'.repeat(300)]) {
    const out = fieldTitle(name);
    assert.equal(typeof out, 'string');
    if (name.replace(/_/g, '')) assert.ok(out.length > 0, `empty title for ${JSON.stringify(name)}`);
  }
});

test('generated KPIs and charts use the readable titles but keep raw bindings', () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    time: `2026-11-0${i + 1}`, cpuPct: 10 + i, memPct: 50 + i, host: i % 2 ? 'a' : 'b',
  }));
  let n = 0;
  const ws = generateSection({ id: 'src_1', name: 'Server' }, rows, { columns: 24, makeId: (p = 'w') => `${p}${n++}` });
  const kpis = ws.filter((w) => w.type === 'kpi');
  assert.deepEqual(kpis.map((w) => w.config.title), ['CPU %', 'Memory %']);
  assert.deepEqual(kpis.map((w) => w.config.bindings[0].yField), ['cpuPct', 'memPct']);
  const line = ws.find((w) => w.type === 'line');
  assert.equal(line.config.title, 'CPU %, Memory % over time');
  assert.equal(line.config.bindings[0].xField, 'time');
});

// ------------------------------------------------------------
// Which sources the Generate dialog ticks for you
// ------------------------------------------------------------
import { suggestSources } from '../Web/frontend/scripts/editor/generator.js';

const src = (id, type) => ({ id, type, name: id });

test('three or fewer sources are all suggested', () => {
  const list = [src('a', 'rest'), src('b', 'scrape')];
  assert.deepEqual(suggestSources(list), ['a', 'b']);
  assert.deepEqual(suggestSources([]), []);
});

test('with more than three, sources that usually carry many rows come first', () => {
  const list = [src('metrics', 'rest'), src('debts', 'excel'), src('page', 'scrape'), src('log', 'logs'), src('worth', 'excel')];
  assert.deepEqual(suggestSources(list), ['log', 'debts', 'worth']);
});

test('unknown types rank last and the input is not changed', () => {
  const list = [src('x', 'mystery'), src('a', 'rest'), src('b', 'json'), src('c', 'sql')];
  const copy = structuredClone(list);
  assert.deepEqual(suggestSources(list), ['c', 'b', 'a']);
  assert.deepEqual(list, copy);
});
