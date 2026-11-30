// The two real templates, linted against sample rows: APP1 from the agent's demo readings,
// APP2 from the example workbook. Skipped when the workbook can't be read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { lintDashboard } from '../Web/frontend/scripts/editor/lint.js';
import { DemoMetrics, DemoHistory, DemoServices, DemoAccessLog } from '../APP1/agent/simulate.mjs';
import { ReadWorkbook } from '../APP2/import/workbook.mjs';
import { SHEETS } from '../APP2/import/report.mjs';

const { ParseLogs } = createRequire(import.meta.url)('../Web/backend/lib/connectors/logs.js');
const Template = (pPath) => JSON.parse(fs.readFileSync(new URL(pPath, import.meta.url), 'utf8'));
const summary = (found) => found.map((f) => `${f.severity} ${f.rule} ${f.widgetId}`);

test('APP1 template against the demo agent readings', () => {
  const now = new Date('2026-11-24T18:00:00Z');
  const rowsBySourceId = {
    '{{metrics}}': [DemoMetrics(now, now, 'box')],
    '{{history}}': DemoHistory(now, 30, 100),
    '{{services}}': DemoServices(now),
    '{{logs}}': ParseLogs(DemoAccessLog(now, 200), 'nginx', 200).rows,
  };
  assert.deepEqual(summary(lintDashboard(Template('../APP1/dashboard.template.json'), rowsBySourceId)), []);
});

test('APP2 template against the example workbook', async (t) => {
  let sheets;
  try { sheets = await ReadWorkbook(new URL('../APP2/John_Doe_finance.xlsx', import.meta.url).pathname); } catch { t.skip('workbook not readable'); return; }
  const rowsBySourceId = Object.fromEntries(Object.entries(SHEETS).map(([key, def]) => [`{{${key}}}`, sheets[def.name] || []]));
  assert.deepEqual(summary(lintDashboard(Template('../APP2/dashboard.template.json'), rowsBySourceId)), []);
});
