// Feature: kpi-alerts-and-status-colours, Property 9: The button says how many rows are hidden
// **Validates: Requirements 4.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { fitRows } from '../Web/frontend/scripts/editor/fit-rows.js';
import { makeBox } from './kpi-alerts-and-status-colours-fake-box.mjs';

const hiddenCount = fc.oneof(fc.constantFrom(1, 2, 3, 999, 1000, 1001, 1234, 12345), fc.integer({ min: 1, max: 3000 }));

test('Property 9: the label is +N more, the noun, and an s unless N is 1', () => {
  assert.equal(typeof fitRows, 'function');
  fc.assert(fc.property(hiddenCount, fc.integer({ min: 1, max: 3 }), (n, fits) => {
    const box = makeBox({ heights: Array(n + fits).fill(10), room: 10 * fits, head: 0, buttonHeight: 0 });
    box.resize();
    assert.equal(box.rows.filter((r) => r.hidden).length, n);
    assert.equal(box.more.hidden, false);
    assert.equal(box.more.textContent, `+${n.toLocaleString()} more row${n === 1 ? '' : 's'}`);
  }), { numRuns: 100 });
});

test('Property 9: the examples read right', () => {
  const label = (n) => {
    const box = makeBox({ heights: Array(n + 1).fill(10), room: 10, head: 0, buttonHeight: 0 });
    box.resize();
    return box.more.textContent;
  };
  assert.equal(label(1), '+1 more row');
  assert.equal(label(2), '+2 more rows');
  assert.equal(label(5), '+5 more rows');
  assert.equal(label(1200), `+${(1200).toLocaleString()} more rows`);
});
