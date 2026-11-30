// Shared arbitraries for the generate-dashboard-tool property tests.
// Not a test file (npm test only picks up *.test.mjs).
// Rows are built by role, so a run reliably has rates, levels, flows, ids, two time fields,
// two categories, labels and empty fields, plus the exact limits (100/101 rows, 120/121 character names).
import fc from 'fast-check';

export const RATE_NAMES = ['cpuPct', 'mem_percent', 'Amount (%)'];
export const LEVEL_NAMES = ['Balance ($)', 'price', 'uptime', 'temp'];
export const FLOW_NAMES = ['revenue', 'bytes', 'orderCount', 'total', 'spend', 'hits'];
export const ID_NAMES = ['id', 'user_id', 'sessionId'];
export const TIME_NAMES = ['time', 'created', 'ts'];
export const CATEGORY_NAMES = ['region', 'Category', 'plan'];
export const CODED_NAMES = ['status', 'http_code'];

const LONG_OK = 'a'.repeat(120);
const LONG_BAD = 'b'.repeat(121);

const subset = (names, max) => fc.uniqueArray(fc.constantFrom(...names), { maxLength: max });

const rowCount = fc.oneof(
  fc.constantFrom(0, 1, 2, 3, 6, 12, 13, 99, 100, 101, 102),
  fc.integer({ min: 2, max: 40 }),
);

const spec = fc.record({
  n: rowCount,
  rates: subset(RATE_NAMES, 2),
  levels: subset(LEVEL_NAMES, 2),
  flows: subset(FLOW_NAMES, 5),
  ids: subset(ID_NAMES, 2),
  times: subset(TIME_NAMES, 2),
  categories: subset(CATEGORY_NAMES, 2),
  coded: subset(CODED_NAMES, 1),
  distinct: fc.constantFrom(2, 5, 6, 7, 12),
  ordered: fc.boolean(),
  unique: fc.boolean(),
  descending: fc.boolean(),
  longNames: fc.constantFrom('none', 'ok', 'bad', 'both'),
  empty: fc.boolean(),
  junkEvery: fc.constantFrom(0, 0, 3, 7),
  step: fc.constantFrom(1, 60, 3600, 86400),
});

const DAY = Date.parse('2026-03-01T00:00:00Z');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function build(s) {
  const out = [];
  for (let i = 0; i < s.n; i += 1) {
    const at = s.descending ? s.n - 1 - i : i;
    const row = {};
    s.ids.forEach((name) => { row[name] = i + 1; });
    s.times.forEach((name, k) => { row[name] = new Date(DAY + (at + k) * s.step * 1000).toISOString(); });
    s.categories.forEach((name, k) => { row[name] = `c${(i + k) % s.distinct}`; });
    s.coded.forEach((name) => { row[name] = [200, 404, 500, 301, 302, 418, 503][i % Math.min(s.distinct, 7)]; });
    if (s.ordered) row.Month = MONTHS[i % 12];
    if (s.unique) row.item = `item-${i}`;
    s.rates.forEach((name, k) => { row[name] = (i * 7 + k) % 100; });
    s.levels.forEach((name, k) => { row[name] = 1000 + i * 3 + k; });
    s.flows.forEach((name, k) => { row[name] = i * 2 + k + 1; });
    if (s.empty) { row.blank = null; row.blank2 = ''; }
    if (s.longNames === 'ok' || s.longNames === 'both') row[LONG_OK] = i;
    if (s.longNames === 'bad' || s.longNames === 'both') row[LONG_BAD] = i;
    out.push(row);
  }
  if (s.junkEvery) {
    const mixed = [];
    out.forEach((row, i) => {
      mixed.push(row);
      if ((i + 1) % s.junkEvery === 0) mixed.push([null, 3, 'text', [1, 2]][i % 4]);
    });
    return mixed;
  }
  return out;
}

export const tableRows = spec.map(build);
export const sourceName = fc.oneof(fc.constant(''), fc.constant('S'), fc.string({ maxLength: 30 }), fc.constantFrom('n'.repeat(80), 'n'.repeat(81), 'n'.repeat(200)));
export const sourceOf = sourceName.map((name) => ({ id: 's1', name }));

export const name = (n) => n;
export { LONG_OK, LONG_BAD };

export const counter = () => {
  let n = 0;
  return (prefix = 'w') => `${prefix}_${++n}`;
};

export function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    Object.values(v).forEach(deepFreeze);
  }
  return v;
}
