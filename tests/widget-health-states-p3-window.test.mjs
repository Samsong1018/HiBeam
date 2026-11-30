// Feature: widget-health-states, Property 3: Quiet exactly past the window
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { staleState, QUIET_OPTIONS } from '../Web/frontend/scripts/editor/quiet.js';

const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);
const MIN = 60000;
const WINDOWS = QUIET_OPTIONS.map((o) => o.value).filter((v) => v > 0);

const windowMin = fc.constantFrom(...WINDOWS);
// ages in ms: random, plus exactly at the window and one ms either side, plus now and the future
const agesFor = (win) => fc.array(fc.oneof(
  fc.integer({ min: -3 * 86400000, max: win * MIN * 3 }),
  fc.constantFrom(win * MIN - 1, win * MIN, win * MIN + 1, 0, 1, -1),
), { minLength: 1, maxLength: 20 });

const rowsAt = (ages) => ages.map((age, i) => ({ id: i, at: new Date(NOW - age).toISOString() }));

test('Property 3: quiet if and only if the newest row is more than the window old', () => {
  fc.assert(fc.property(windowMin.chain((win) => fc.tuple(fc.constant(win), agesFor(win))), ([win, ages]) => {
    const youngest = Math.min(...ages);
    const st = staleState(rowsAt(ages), { quietAfter: win, quietField: 'at' }, NOW);
    assert.equal(st.quiet, youngest > win * MIN, `ages ${ages} window ${win}`);
    assert.equal(st.lastSeen, NOW - youngest);
  }));
});

test('Property 3: row order does not matter', () => {
  fc.assert(fc.property(windowMin.chain((win) => fc.tuple(fc.constant(win), agesFor(win), fc.boolean())), ([win, ages, flip]) => {
    const cfg = { quietAfter: win, quietField: 'at' };
    const rows = rowsAt(ages);
    const sorted = rowsAt([...ages].sort((a, b) => (flip ? a - b : b - a)));
    assert.deepEqual(staleState(sorted, cfg, NOW), staleState(rows, cfg, NOW));
    assert.deepEqual(staleState([...rows].reverse(), cfg, NOW), staleState(rows, cfg, NOW));
  }));
});

test('Property 3: a window that is off or not offered is never quiet', () => {
  const offOrJunk = fc.oneof(fc.constantFrom(0, -5, 7, 61, NaN, Infinity, null, undefined, '', 'abc', {}, false), fc.integer({ min: -100, max: 100 }).filter((n) => !WINDOWS.includes(n)));
  fc.assert(fc.property(offOrJunk, fc.integer({ min: 0, max: 400 * 86400000 }), (win, age) => {
    const st = staleState(rowsAt([age]), { quietAfter: win, quietField: 'at' }, NOW);
    assert.equal(st.quiet, false);
    assert.equal(st.lastSeen, null);
  }));
});

test('Property 3: a future time is never quiet', () => {
  fc.assert(fc.property(windowMin, fc.array(fc.integer({ min: 1, max: 1e10 }), { minLength: 1, maxLength: 10 }), (win, ahead) => {
    assert.equal(staleState(rowsAt(ahead.map((a) => -a)), { quietAfter: win, quietField: 'at' }, NOW).quiet, false);
  }));
});
