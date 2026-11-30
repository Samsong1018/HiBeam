// Feature: chart-options, Property 8: The uptime strip keeps the newest N checks and counts them right
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { statusStrips, uptimeText, SLOT_OPTIONS, DEFAULT_SLOTS, MAX_SERVICES } from '../Web/frontend/scripts/editor/status-strip.js';

// Statuses and the tone each one has, written out here and not read from semantic.js.
const TONES = { up: 'ok', ok: 'ok', alive: 'ok', down: 'danger', failed: 'danger', warn: 'warn', '200': 'ok', '204': 'ok', '301': 'info', '404': 'warn', '503': 'danger', weird: 'unknown', '7': 'unknown' };
const STATUSES = [...Object.keys(TONES), '', '   ', null, undefined];
const toneOfStatus = (v) => (v === null || v === undefined || String(v).trim() === '' ? null : TONES[String(v).trim()]);
const SERVICES = ['api', 'db', 'web', ' cache ', '', '   ', null];
const nameOf = (v) => (v === null || String(v).trim() === '' ? '(blank)' : String(v).trim());

// A feed: checks in time order, each with its own minute, then optionally shuffled.
const feed = fc.record({
  checks: fc.array(fc.record({ svc: fc.constantFrom(...SERVICES), status: fc.constantFrom(...STATUSES) }, { noNullPrototype: true }), { maxLength: 260 }),
  slots: fc.oneof(fc.constantFrom(...SLOT_OPTIONS), fc.integer({ min: 0, max: 100 })),
  timed: fc.boolean(),
  order: fc.array(fc.nat(), { minLength: 260, maxLength: 260 }),
}, { noNullPrototype: true });

const T0 = Date.UTC(2026, 10, 1);
const make = (f) => {
  const rows = f.checks.map((c, i) => ({ svc: c.svc, status: c.status, at: new Date(T0 + i * 60000).toISOString() }));
  // permute the rows; with a time column the strip must put them back in order
  const shuffled = f.timed ? rows.map((r, i) => ({ r, k: f.order[i] })).sort((a, b) => a.k - b.k).map((x) => x.r) : rows;
  return { rows: shuffled, inOrder: rows };
};

test('Property 8: every strip holds the newest N checks of its service, in time order, counted right', () => {
  fc.assert(fc.property(feed, (f) => {
    const { rows, inOrder } = make(f);
    const snapshot = structuredClone(rows);
    const count = SLOT_OPTIONS.includes(f.slots) ? f.slots : DEFAULT_SLOTS;
    const strips = statusStrips(rows, { xField: 'svc', yField: 'status', timeField: f.timed ? 'at' : '', slots: f.slots });
    assert.deepEqual(rows, snapshot, 'rows were mutated');

    // services in first-seen order (first seen in time order when the feed is timed)
    const seen = [...new Set(inOrder.map((r) => nameOf(r.svc)))];
    const source = f.timed ? inOrder : rows;
    const names = [...new Set(source.map((r) => nameOf(r.svc)))];
    assert.deepEqual(strips.map((s) => s.name), names);
    assert.ok(seen.length >= names.length);

    strips.forEach((s) => {
      // 7.1: always exactly `count` slots, padded on the left
      assert.equal(s.slots.length, count);
      const mine = source.filter((r) => nameOf(r.svc) === s.name);
      const newest = mine.slice(-count);
      // 7.2: the newest `count` checks, oldest first, blanks as empty slots
      const expected = [...Array(count - newest.length).fill(null), ...newest.map((r) => (toneOfStatus(r.status) === null ? null : { value: String(r.status).trim(), tone: toneOfStatus(r.status) }))];
      assert.deepEqual(s.slots.map((x) => (x ? { value: x.value, tone: x.tone } : null)), expected, `service ${s.name}`);
      // 7.3: the counts
      const filled = expected.filter(Boolean);
      const ok = filled.filter((x) => x.tone === 'ok' || x.tone === 'info').length;
      assert.equal(s.filled, filled.length);
      assert.equal(s.ok, ok);
      assert.equal(s.uptime, filled.length ? ok / filled.length : null);
      // slots with a time are ascending
      const times = s.slots.filter(Boolean).map((x) => x.at).filter((a) => a !== null);
      for (let i = 1; i < times.length; i += 1) assert.ok(times[i - 1] <= times[i]);
    });
  }), { numRuns: 500 });
});

test('Property 8: a service with N - 1, N and N + 1 checks keeps the newest N', () => {
  fc.assert(fc.property(fc.constantFrom(...SLOT_OPTIONS), fc.constantFrom(-1, 0, 1), fc.array(fc.constantFrom('up', 'down'), { minLength: 100, maxLength: 100 }), (count, delta, statuses) => {
    const n = count + delta;
    const rows = statuses.slice(0, n).map((status, i) => ({ svc: 'api', status, at: new Date(T0 + i * 1000).toISOString() }));
    const [s] = statusStrips(rows, { xField: 'svc', yField: 'status', timeField: 'at', slots: count });
    assert.equal(s.slots.length, count);
    assert.equal(s.filled, Math.min(n, count));
    assert.deepEqual(s.slots.filter(Boolean).map((x) => x.value), statuses.slice(0, n).slice(-count));
    // the newest check is always the last slot
    assert.equal(s.slots[count - 1].value, statuses[n - 1]);
  }));
});

test('Property 8: at most MAX_SERVICES strips', () => {
  fc.assert(fc.property(fc.integer({ min: MAX_SERVICES - 1, max: MAX_SERVICES + 3 }), (n) => {
    const rows = Array.from({ length: n }, (_, i) => ({ svc: `s${i}`, status: 'up' }));
    assert.equal(statusStrips(rows, { xField: 'svc', yField: 'status' }).length, Math.min(n, MAX_SERVICES));
  }), { numRuns: 20 });
});

// 7.4: the exact floor of the percent, computed with whole numbers.
const exactText = (ok, filled) => {
  if (ok === filled) return '100%';
  const whole = Math.floor((ok * 100) / filled);
  if (whole >= 99) return `${Math.min(Math.floor((ok * 1000) / filled) / 10, 99.9)}%`;
  return `${whole}%`;
};

// Found by this property: uptimeText floored a float, so 57 of 100 read 56%. Fixed in status-strip.js.
test('Property 8: uptimeText is the exact floor percent and shows 100% only when nothing failed', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 400 }), fc.integer({ min: 0, max: 400 }), (filled, raw) => {
    const ok = Math.min(raw, filled);
    assert.equal(uptimeText(ok / filled), exactText(ok, filled), `${ok} of ${filled}`);
  }), { numRuns: 3000 });
});

test('Property 8: uptimeText never shows more than the true percent and 100% only for a perfect strip', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 5000 }), fc.integer({ min: 0, max: 5000 }), (filled, raw) => {
    const ok = Math.min(raw, filled);
    const text = uptimeText(ok / filled);
    const shown = Number(text.replace('%', ''));
    assert.ok(shown <= (ok * 100) / filled + 1e-9, `${ok} of ${filled} showed ${text}`);
    if (text === '100%') assert.equal(ok, filled);
    if (ok === filled) assert.equal(text, '100%');
    // a miss never reads as full, even 1 of 5000
    if (ok < filled) assert.ok(shown <= 99.9);
  }), { numRuns: 3000 });
  assert.equal(uptimeText(null), '—');
  assert.equal(uptimeText(NaN), '—');
});
