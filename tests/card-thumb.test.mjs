// Home page card thumbnails: the pure layout -> boxes step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ThumbShapes } = require('../Web/frontend/scripts/card-thumb.js');

test('no layout or no widgets means no thumbnail', () => {
  for (const bad of [null, undefined, {}, { columns: 24 }, { columns: 24, widgets: [] }]) {
    assert.equal(ThumbShapes(bad), null);
  }
});

test('boxes keep their grid position, inset by a small gap', () => {
  const out = ThumbShapes({ columns: 24, widgets: [{ type: 'kpi', x: 0, y: 0, w: 6, h: 4 }, { type: 'line', x: 6, y: 0, w: 18, h: 8 }] });
  assert.equal(out.width, 24);
  assert.equal(out.height, 12);
  assert.deepEqual(out.boxes.map((b) => b.family), ['number', 'line']);
  const [kpi] = out.boxes;
  assert.ok(kpi.x > 0 && kpi.x < 1 && kpi.w < 6 && kpi.w > 5);
});

test('tall boards are cropped to the top and boxes below are dropped', () => {
  const out = ThumbShapes({ columns: 24, widgets: [{ type: 'table', x: 0, y: 8, w: 24, h: 30 }, { type: 'bar', x: 0, y: 50, w: 12, h: 8 }] });
  assert.equal(out.boxes.length, 1);
  assert.ok(out.boxes[0].y + out.boxes[0].h <= out.height);
});

test('unknown widget types draw as plain boxes', () => {
  const out = ThumbShapes({ columns: 48, widgets: [{ type: 'other', x: 0, y: 0, w: 4, h: 4 }] });
  assert.equal(out.boxes[0].family, 'text');
});
