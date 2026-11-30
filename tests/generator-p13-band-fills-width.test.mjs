// Feature: dashboard-generator, Property 13: Each band spans the full grid width
// **Validates: Requirements 3.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { generateSection } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generator-arbitraries.mjs';

// The supported grids (24, 48, 72, 96) are all divisible by 1, 2 and 3, so the remainder rule
// only shows on other widths. generateSection takes any column count, so test those too.
const anyColumns = fc.integer({ min: 3, max: 100 });

// Rows that give a label, three KPIs, a line, a bar and a pie: a band of three.
const RICH = Array.from({ length: 12 }, (_, i) => ({
  day: `2026-01-${String(i + 1).padStart(2, '0')}`,
  kind: i % 2 ? 'a' : 'b',
  alpha_total: i + 1,
  beta_total: i * 2,
  gamma_total: i * 3,
}));

function bandsOf(widgets) {
  const byY = new Map();
  for (const w of widgets) byY.set(w.y, [...(byY.get(w.y) ?? []), w]);
  return [...byY.values()].map((band) => band.sort((a, b) => a.x - b.x));
}

function assertFilled(widgets, columns) {
  for (const band of bandsOf(widgets)) {
    let x = 0;
    for (const w of band) {
      assert.equal(w.x, x, 'widgets in a band sit side by side with no gap');
      assert.ok(w.w >= 1);
      x += w.w;
    }
    assert.equal(x, columns, 'the band ends exactly at the right edge');
  }
}

const section = (rows, columns) => {
  let n = 0;
  return generateSection({ id: 's', name: 'S' }, rows, { columns, makeId: (p = 'w') => `${p}_${++n}` });
};

test('Property 13: for any widget mix and column count, every band fills the width', () => {
  fc.assert(fc.property(arb.rows, anyColumns, (rows, columns) => {
    assertFilled(section(rows, columns), columns);
  }));
});

test('Property 13: a band of three widgets fills the width on a column count not divisible by 3', () => {
  for (const columns of [10, 25, 50, 97]) {
    const widgets = section(RICH, columns);
    assert.ok(bandsOf(widgets).some((b) => b.length === 3), 'the fixture produces a band of three');
    assertFilled(widgets, columns);
  }
});
