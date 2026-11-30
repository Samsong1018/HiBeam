// Feature: kpi-alerts-and-status-colours, Property 8: Only whole rows are shown
// **Validates: Requirements 4.1, 4.2, 4.3, 4.5, 4.6, 4.9**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { makeBox } from './kpi-alerts-and-status-colours-fake-box.mjs';
import { fitRows } from '../Web/frontend/scripts/editor/fit-rows.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// A box whose height is, on purpose, often exactly the height of the first k rows (plus header and button), +/- 1.
const scenario = fc.record({
  heights: fc.array(fc.oneof(fc.integer({ min: 1, max: 60 }), fc.constantFrom(0, 1, 20, 20, 20)), { maxLength: 40 }),
  head: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 40 })),
  buttonHeight: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 40 })),
  k: fc.nat({ max: 40 }),
  nudge: fc.constantFrom(-1, 0, 0, 1),
  loose: fc.option(fc.integer({ min: 0, max: 600 }), { nil: null }),
}).map((s) => {
  const k = Math.min(s.k, s.heights.length);
  const exact = s.head + sum(s.heights.slice(0, k)) + (k < s.heights.length ? s.buttonHeight : 0) + s.nudge;
  return { ...s, room: Math.max(0, s.loose ?? exact) };
});

function check(box, { heights, head, buttonHeight }) {
  const hiddenFlags = box.rows.map((r) => r.hidden);
  const shown = hiddenFlags.filter((h) => !h).length;
  assert.deepEqual(hiddenFlags, heights.map((_, i) => i >= shown), 'shown rows are the first ones, hidden rows are the rest');
  if (heights.length === 0) {
    assert.equal(box.more.hidden, true, 'no rows, no button');
    return;
  }
  assert.ok(shown >= 1, 'the first row is always shown');
  const hiddenCount = heights.length - shown;
  assert.equal(box.more.hidden, hiddenCount === 0, 'the button shows exactly when rows are hidden');
  const room = box.room - head - (hiddenCount > 0 ? buttonHeight : 0);
  const used = sum(heights.slice(0, shown));
  if (shown > 1 || used <= room) assert.ok(used <= room, `shown rows ${used} fit in ${room}`);
  if (hiddenCount > 0) {
    assert.ok(used + heights[shown] > room, `the next row (${heights[shown]}) would not fit in ${room - used} left`);
  } else {
    assert.ok(sum(heights) <= box.room - head || heights.length === 1, 'all rows fit, or there is a single oversized row');
  }
}

test('Property 8: after fitting, the shown rows are a whole-row prefix that fits, and the button matches', () => {
  fc.assert(fc.property(scenario, fc.array(fc.integer({ min: 0, max: 700 }), { maxLength: 3 }), (s, laterRooms) => {
    const box = makeBox(s);
    box.resize();
    check(box, s);
    for (const r of laterRooms) {
      box.resize(r);
      check(box, s);
    }
    box.cleanup();
  }), { numRuns: 1000 });
});

test('Property 8: a row that exactly fills the box is shown', () => {
  const box = makeBox({ heights: [10, 10, 10], room: 30, head: 0, buttonHeight: 0 });
  box.resize();
  assert.deepEqual(box.rows.map((r) => r.hidden), [false, false, false]);
  assert.equal(box.more.hidden, true);
});

test('Property 8: a box too short for one row still shows the first row', () => {
  const box = makeBox({ heights: [50, 50, 50], room: 20, head: 5, buttonHeight: 10 });
  box.resize();
  assert.deepEqual(box.rows.map((r) => r.hidden), [false, true, true]);
  assert.equal(box.more.textContent, '+2 more rows');
});

test('Property 8: the button takes room, so one row less is shown when it appears', () => {
  const box = makeBox({ heights: [10, 10, 10, 10], room: 35, head: 0, buttonHeight: 10 });
  box.resize();
  assert.deepEqual(box.rows.map((r) => r.hidden), [false, false, true, true]);
  assert.equal(box.more.hidden, false);
});

test('Property 8: fitRows is the function the table imports', () => {
  assert.equal(typeof fitRows, 'function');
});
