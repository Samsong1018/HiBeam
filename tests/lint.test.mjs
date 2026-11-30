// Unit tests for the board lint (Web/frontend/scripts/editor/lint.js): one case per rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintDashboard, MAX_PIE_SLICES } from '../Web/frontend/scripts/editor/lint.js';
import { generateSection, explainSection } from '../Web/frontend/scripts/editor/generator.js';

let nextId = 0;
const makeId = (p = 'w') => `${p}${++nextId}`;

function widget(type, config, box = {}) {
  return { id: config.id || makeId(), type, x: 0, y: 0, w: 10, h: 6, ...box, config: { title: 'T', ...config } };
}
const bind = (yField, agg, xField = '', sourceId = 's') => ({ sourceId, xField, yField, agg });
const board = (...widgets) => ({ name: 'B', grid: { columns: 48, showGrid: true }, widgets });
const rulesOf = (def, rows) => lintDashboard(def, { s: rows }).map((f) => f.rule);

const MONTHS = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'];
const monthly = MONTHS.map((month, i) => ({ month, id: 1000 + i, revenue: 100 + i, cpuPct: 10 + i, balance: 500 + i * 10 }));

test('a clean board returns []', () => {
  const def = board(
    widget('kpi', { bindings: [bind('revenue', 'sum')] }, { x: 0 }),
    widget('kpi', { bindings: [bind('cpuPct', 'last')] }, { x: 10 }),
    widget('kpi', { bindings: [bind('balance', 'last')] }, { x: 20 }),
    widget('line', { bindings: [bind('balance', 'last', 'month')], reverseData: false }, { y: 6 }),
  );
  assert.deepEqual(lintDashboard(def, { s: monthly }), []);
});

test('findings have the documented shape', () => {
  const def = board(widget('kpi', { id: 'k', title: 'Ids', bindings: [bind('id', 'sum')] }));
  const [f] = lintDashboard(def, { s: monthly });
  assert.deepEqual(Object.keys(f).sort(), ['message', 'rule', 'severity', 'widgetId']);
  assert.equal(f.widgetId, 'k');
  assert.equal(f.severity, 'error');
  assert.match(f.message, /"Ids"/);
});

test('sums and averages of an id or a status code are errors', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ user_id: 500 + i, status: [200, 404, 500, 200][i % 4], hits: i }));
  for (const field of ['user_id', 'status']) {
    for (const agg of ['sum', 'avg']) {
      const found = lintDashboard(board(widget('kpi', { bindings: [bind(field, agg)] })), { s: rows });
      assert.deepEqual(found.map((f) => [f.rule, f.severity]), [['sum-id-or-code', 'error']], `${agg} ${field}`);
    }
    assert.deepEqual(rulesOf(board(widget('kpi', { bindings: [bind(field, 'count')] })), rows), [], `count ${field}`);
  }
  const bar = widget('bar', { bindings: [bind('status', 'sum', 'hits')] });
  assert.deepEqual(rulesOf(board(bar), rows), ['sum-id-or-code']);
});

test('a sum over a rate is an error; avg and last are fine', () => {
  assert.deepEqual(rulesOf(board(widget('kpi', { bindings: [bind('cpuPct', 'sum')] })), monthly), ['sum-rate']);
  assert.deepEqual(rulesOf(board(widget('kpi', { bindings: [bind('cpuPct', 'avg')] })), monthly), []);
  assert.deepEqual(rulesOf(board(widget('line', { bindings: [bind('cpuPct', 'sum', 'month')] })), monthly), ['sum-rate']);
});

test('a sum over a level is an error on an ordered axis only', () => {
  assert.deepEqual(rulesOf(board(widget('kpi', { bindings: [bind('balance', 'sum')] })), monthly), ['sum-level']);
  assert.deepEqual(rulesOf(board(widget('line', { bindings: [bind('balance', 'sum', 'month')] })), monthly), ['sum-level']);
  const accounts = [{ account: 'Checking', balance: 100 }, { account: 'Savings', balance: 900 }, { account: 'Cash', balance: 20 }];
  assert.deepEqual(rulesOf(board(widget('kpi', { bindings: [bind('balance', 'sum')] })), accounts), []);
  assert.deepEqual(rulesOf(board(widget('bar', { bindings: [bind('balance', 'sum', 'account')] })), accounts), []);
});

test('a pie over the slice limit is a warning, and topN fixes it', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ region: `r${i}`, sales: 10 + i }));
  const pie = (extra) => board(widget('pie', { bindings: [bind('sales', 'sum', 'region')], ...extra }));
  const found = lintDashboard(pie({}), { s: rows });
  assert.deepEqual(found.map((f) => [f.rule, f.severity]), [['pie-too-many-slices', 'warn']]);
  assert.deepEqual(rulesOf(pie({ topN: 5 }), rows), []);
  assert.deepEqual(rulesOf(pie({}), rows.slice(0, MAX_PIE_SLICES)), []);
});

test('the pie limit matches the generator', () => {
  const make = (n) => Array.from({ length: n * 2 }, (_, i) => ({ kind: `k${i % n}`, amount: i + 1 }));
  const types = (n) => generateSection({ id: 's', name: 'S' }, make(n), { columns: 48, makeId }).map((w) => w.type);
  assert.ok(types(MAX_PIE_SLICES).includes('pie'));
  assert.ok(!types(MAX_PIE_SLICES + 1).includes('pie'));
});

test('the wording lint relies on is still what the generator says', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ user_id: 9000 + i, status: [200, 404][i % 2], cpuPct: 10 + i, balance: 100 + i, revenue: i + 1 }));
  const said = Object.fromEntries(explainSection({}, rows).reasons.map((r) => [r.field, r.reason]));
  assert.match(said.user_id, /is an identifier/);
  assert.match(said.status, /looks like a code/);
  assert.match(said.cpuPct, /is a rate,/);
  assert.match(said.balance, /is a level \(/);
  assert.doesNotMatch(said.revenue, /is a rate,|is a level \(|identifier|looks like a code/);
});

test('a binding to a field that is not in the rows is an error', () => {
  const found = lintDashboard(board(widget('kpi', { bindings: [bind('cpuPcnt', 'last')] })), { s: monthly });
  assert.deepEqual(found.map((f) => f.rule), ['missing-field']);
  assert.match(found[0].message, /cpuPcnt/);
  assert.deepEqual(rulesOf(board(widget('bar', { bindings: [bind('revenue', 'sum', 'regoin')] })), monthly), ['missing-field']);
});

test('sources with no usable rows are not checked', () => {
  const def = board(widget('kpi', { bindings: [bind('nope', 'sum')] }));
  for (const rows of [[], { error: 'x' }, null, 'text']) assert.deepEqual(lintDashboard(def, { s: rows }), []);
  assert.deepEqual(lintDashboard(def, {}), []);
  assert.deepEqual(lintDashboard(def, undefined), []);
});

test('quietAfter without quietField is a warning', () => {
  const found = lintDashboard(board(widget('kpi', { quietAfter: 5, bindings: [bind('revenue', 'sum')] })), { s: monthly });
  assert.deepEqual(found.map((f) => [f.rule, f.severity]), [['quiet-without-field', 'warn']]);
  assert.deepEqual(rulesOf(board(widget('kpi', { quietAfter: 5, quietField: 'month', bindings: [bind('revenue', 'sum')] })), monthly), []);
  assert.deepEqual(rulesOf(board(widget('kpi', { quietAfter: 0, bindings: [bind('revenue', 'sum')] })), monthly), []);
});

test('quietAfter is checked even when there are no rows', () => {
  assert.deepEqual(lintDashboard(board(widget('table', { quietAfter: 15, bindings: [] })), {}).map((f) => f.rule), ['quiet-without-field']);
});

test('overlapping widgets are an error; touching edges are fine', () => {
  const a = widget('text', { id: 'a', title: 'A' }, { x: 0, y: 0, w: 10, h: 5 });
  const touching = widget('text', { id: 'b', title: 'B' }, { x: 10, y: 0, w: 10, h: 5 });
  const below = widget('text', { id: 'c', title: 'C' }, { x: 0, y: 5, w: 10, h: 5 });
  assert.deepEqual(lintDashboard(board(a, touching, below), {}), []);
  const over = widget('label', { id: 'd', text: 'D' }, { x: 5, y: 2, w: 10, h: 5 });
  const found = lintDashboard(board(a, over), {});
  assert.deepEqual(found.map((f) => [f.widgetId, f.rule, f.severity]), [['d', 'overlap', 'error']]);
  assert.match(found[0].message, /"A"/);
});

test('a line over newest-first timestamps needs reverseData', () => {
  const newestFirst = [...monthly].reverse();
  const line = (extra) => board(widget('line', { bindings: [bind('revenue', 'sum', 'month')], ...extra }));
  assert.deepEqual(lintDashboard(line({ reverseData: false }), { s: newestFirst }).map((f) => [f.rule, f.severity]), [['line-newest-first', 'error']]);
  assert.deepEqual(rulesOf(line({ reverseData: true }), newestFirst), []);
  assert.deepEqual(rulesOf(line({ reverseData: false }), monthly), []);
  assert.deepEqual(rulesOf(line({ reverseData: false, bucket: 'day' }), newestFirst), []);
});

test('unknown widget types are skipped, even when they overlap or break rules', () => {
  const odd = { id: 'z', type: 'hologram', x: 0, y: 0, w: 10, h: 6, config: { bindings: [bind('nope', 'sum')], quietAfter: 5 } };
  const def = board(odd, widget('text', { id: 't' }, { x: 0, y: 0, w: 10, h: 6 }));
  assert.deepEqual(lintDashboard(def, { s: monthly }), []);
});

test('lint does not change its inputs', () => {
  const def = board(widget('kpi', { bindings: [bind('id', 'sum')] }));
  const before = JSON.stringify([def, monthly]);
  lintDashboard(def, { s: monthly });
  assert.equal(JSON.stringify([def, monthly]), before);
});

// String() or Number() throws on each of these. {"valueOf":{}} alone does not (toString still works), so it is added to the no-throw checks only.
const HOSTILE = [{ toString: {} }, { toString: false }, { toString: {}, valueOf: {} }];

test('lintDashboard does not throw on a title, quietAfter or field name that cannot be read', () => {
  [...HOSTILE, { valueOf: {} }].forEach((bad) => {
    const def = board(widget('kpi', { title: bad, quietAfter: bad, quietField: bad, bindings: [{ ...bind('revenue', 'sum'), yField: bad, xField: bad }] }));
    assert.doesNotThrow(() => lintDashboard(def, { s: monthly }));
  });
});
