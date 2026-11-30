// Feature: generate-dashboard-tool, Property 3: Every claim is backed by a widget
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { explainSection, generateSection } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generate-dashboard-tool-arbitraries.mjs';

function usage(widgets) {
  const y = new Map();
  const x = new Map();
  for (const w of widgets) {
    if (!['kpi', 'line', 'bar', 'pie'].includes(w.type)) continue;
    for (const b of w.config.bindings || []) {
      if (b.yField) {
        const e = y.get(b.yField) || { kpi: false, chart: false };
        if (w.type === 'kpi') e.kpi = true; else e.chart = true;
        y.set(b.yField, e);
      }
      if (b.xField) x.set(b.xField, new Set([...(x.get(b.xField) || []), w.type]));
    }
  }
  return { y, x };
}

test('Property 3: reasons only describe KPIs, charts, axes, bars and pies that were built', () => {
  fc.assert(fc.property(arb.tableRows, (rows) => {
    const source = { id: 's1', name: 'S' };
    const widgets = generateSection(source, rows, { columns: 48, makeId: arb.counter() });
    const { y, x } = usage(widgets);
    for (const { field, role, reason } of explainSection(source, rows).reasons) {
      const has = (type) => (x.get(field) || new Set()).has(type);
      if (role === 'number') {
        const u = y.get(field) || { kpi: false, chart: false };
        assert.equal(/\bKPI\b/.test(reason), u.kpi, `KPI claim for ${field}: ${reason}`);
        assert.equal(/\bcharts?\b/.test(reason), u.chart, `chart claim for ${field}: ${reason}`);
        if (!u.kpi && !u.chart) assert.match(reason, /only shown in the table/);
      } else if (role === 'time') {
        const claimsLine = /x axis of a line chart|lines are flipped/.test(reason);
        assert.equal(claimsLine, has('line'), `line claim for ${field}: ${reason}`);
        if (!has('line')) assert.match(reason, /no line chart is built/);
      } else if (role === 'category') {
        assert.equal(/into a bar/.test(reason), has('bar'), `bar claim for ${field}: ${reason}`);
        assert.equal(/and a pie/.test(reason), has('pie'), `pie claim for ${field}: ${reason}`);
        if (has('bar') && !has('pie')) assert.match(reason, /no pie/);
        if (!has('bar')) assert.match(reason, /only shown in the table/);
      } else if (role === 'label') {
        assert.equal(/x axis|time axis/.test(reason), has('line') || has('bar'), `axis claim for ${field}: ${reason}`);
      }
    }
  }), { numRuns: 500 });
});

test('Property 3: a fourth number field is table only, and one more than six categories has no pie', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    day: `2026-03-0${i + 1}`, a: i, b: i + 1, c: i + 2, d: i + 3, cat: `c${i % 4}`,
  }));
  const said = Object.fromEntries(explainSection({ id: 's', name: 'S' }, rows).reasons.map((r) => [r.field, r.reason]));
  assert.match(said.d, /only shown in the table/);
  assert.doesNotMatch(said.d, /KPI|chart/);
  assert.match(said.a, /KPI/);
  const seven = Array.from({ length: 28 }, (_, i) => ({ cat: `c${i % 7}`, amount: i }));
  const six = Array.from({ length: 24 }, (_, i) => ({ cat: `c${i % 6}`, amount: i }));
  const reason = (rs) => explainSection({ id: 's', name: 'S' }, rs).reasons.find((r) => r.field === 'cat').reason;
  assert.match(reason(seven), /no pie \(7 values is more than 6 slices\)/);
  assert.match(reason(six), /bar and a pie/);
});
