// Feature: generate-dashboard-tool, Property 2: The explained aggregation is the real aggregation
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { explainSection, generateSection, profileFields } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generate-dashboard-tool-arbitraries.mjs';

// The oracle: its own rules for what a field name means, written from the spec glossary.
const isRate = (n) => /(pct|percent|%\)?)\s*$/i.test(n);
const isLevel = (n) => !isRate(n) && /(balance|worth|price|uptime|inventory|stock|temp)/i.test(n);
const isId = (n) => /^id$/i.test(n) || /_id$/i.test(n) || /[a-z]Id$/.test(n);
const WORD = { avg: /average/, last: /latest value/, sum: /\bsums?\b/ };

function bindingsOf(widgets) {
  return widgets.filter((w) => ['kpi', 'line', 'bar', 'pie'].includes(w.type))
    .flatMap((w) => (w.config.bindings || []).map((b) => ({ type: w.type, ...b })));
}

test('Property 2: a rate is never summed, a level takes the latest value, a flow sums, ids are never aggregated', () => {
  fc.assert(fc.property(arb.tableRows, fc.constantFrom(24, 48, 96), (rows, columns) => {
    const source = { id: 's1', name: 'S' };
    const widgets = generateSection(source, rows, { columns, makeId: arb.counter() });
    const reasons = Object.fromEntries(explainSection(source, rows).reasons.map((r) => [r.field, r]));
    const roles = Object.fromEntries(profileFields(rows).map((p) => [p.name, p]));
    for (const b of bindingsOf(widgets)) {
      if (b.xField) assert.ok(!isId(b.xField), `id ${b.xField} is never an axis`);
      if (!b.yField) continue;
      const name = b.yField;
      assert.ok(!isId(name), `id ${name} is never aggregated`);
      assert.equal(roles[name].role, 'number', `${name} is a number when it is aggregated`);
      const reason = reasons[name].reason;
      if (isRate(name)) {
        assert.notEqual(b.agg, 'sum', `rate ${name} is never summed`);
        assert.doesNotMatch(reason, /sum/i);
        assert.match(reason, /rate/);
      } else if (isLevel(name)) {
        assert.match(reason, /level/);
        if (b.type !== 'kpi') assert.equal(b.agg, 'last', `level ${name} takes the latest value in ${b.type}`);
        else assert.ok(['last', 'sum'].includes(b.agg));
      } else {
        assert.equal(b.agg, 'sum', `flow ${name} sums`);
        assert.match(reason, /flow/);
      }
      // 4.8: the word for the aggregation in the reason is the aggregation on the binding
      assert.match(reason, WORD[b.agg] || /./, `${name}: reason names ${b.agg}`);
    }
    // a KPI shows the latest value of a rate or a level on an ordered axis, and never on a flow
    for (const b of bindingsOf(widgets).filter((x) => x.type === 'kpi' && x.yField)) {
      if (b.agg === 'last') assert.ok(isRate(b.yField) || isLevel(b.yField));
    }
    for (const [name, r] of Object.entries(reasons)) {
      if (isId(name) && r.role !== 'empty') assert.match(r.reason, /identifier, so it's only shown in the table, never charted or summed/);
      if (r.role === 'category' && /(^|_)(status|code|level|type|kind|state)$/i.test(name)) assert.match(r.reason, /never added up/);
    }
  }), { numRuns: 400 });
});

test('Property 2: a rate on an ordered axis shows the latest value in the KPI, and the average without one', () => {
  const rates = [{ n: 'cpuPct' }];
  const days = Array.from({ length: 5 }, (_, i) => ({ day: `2026-03-0${i + 1}`, cpuPct: i * 10, total: i }));
  const flat = Array.from({ length: 5 }, (_, i) => ({ host: `h${i}`, cpuPct: i * 10 }));
  const say = (rows) => explainSection({ id: 's', name: 'S' }, rows).reasons.find((r) => r.field === 'cpuPct').reason;
  assert.match(say(days), /KPI shows the latest value/);
  assert.match(say(flat), /KPI shows the average/);
  assert.equal(rates.length, 1);
});
