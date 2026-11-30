// Feature: kpi-alerts-and-status-colours, Property 10: Expanding is permanent
// **Validates: Requirements 4.7, 4.8**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { fitRows } from '../Web/frontend/scripts/editor/fit-rows.js';
import { makeBox } from './kpi-alerts-and-status-colours-fake-box.mjs';

test('Property 10: after a click every row stays visible through any later resize', () => {
  assert.equal(typeof fitRows, 'function');
  fc.assert(fc.property(
    fc.array(fc.integer({ min: 0, max: 60 }), { maxLength: 30 }),
    fc.integer({ min: 0, max: 400 }),
    fc.array(fc.integer({ min: 0, max: 700 }), { maxLength: 5 }),
    (heights, room, laterRooms) => {
      const box = makeBox({ heights, room, head: 8, buttonHeight: 12 });
      box.resize();
      box.click();
      const open = () => {
        assert.ok(box.rows.every((r) => r.hidden === false), 'every row visible');
        assert.ok(box.classes.has('is-expanded'));
        assert.equal(box.more.hidden, true);
      };
      open();
      for (const r of laterRooms) {
        box.resize(r);
        open();
      }
    },
  ), { numRuns: 300 });
});

test('Property 10: the cleanup disconnects the resize observer', () => {
  const box = makeBox({ heights: [10, 10], room: 100 });
  assert.equal(box.observers.length, 1);
  assert.equal(box.observers[0].disconnected, false);
  box.cleanup();
  assert.equal(box.observers[0].disconnected, true);
});
