// The dashboards list carries a small layout summary per board, so the home
// page can draw a thumbnail without loading each board. Only positions and
// widget types go out: no titles, text, bindings or source ids.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { LayoutPreview, MAX_PREVIEW_WIDGETS } = require('../Web/backend/lib/layout-preview.js');

const def = (widgets, columns = 24) => ({ name: 'B', grid: { columns, showGrid: true }, widgets });

test('keeps type and position only', () => {
  const out = LayoutPreview(def([
    { id: 'w1', type: 'kpi', x: 0, y: 0, w: 6, h: 4, config: { title: 'secret', bindings: [{ sourceId: 'src_1' }] } },
    { id: 'w2', type: 'line', x: 6, y: 0, w: 18, h: 8, config: { title: 'x' } },
  ]));
  assert.deepEqual(out, {
    columns: 24,
    widgets: [{ type: 'kpi', x: 0, y: 0, w: 6, h: 4 }, { type: 'line', x: 6, y: 0, w: 18, h: 8 }],
  });
  assert.ok(!JSON.stringify(out).includes('secret'));
  assert.ok(!JSON.stringify(out).includes('src_1'));
});

test('bad definitions give null instead of throwing', () => {
  for (const bad of [null, undefined, 'x', 42, [], {}, { widgets: 'no' }]) {
    assert.equal(LayoutPreview(bad), null, JSON.stringify(bad));
  }
});

test('bad widgets are skipped and numbers are clamped to the grid', () => {
  const out = LayoutPreview(def([
    null,
    'w',
    { type: 'kpi', x: 'a', y: 0, w: 4, h: 4 },
    { type: 'kpi', x: 0, y: 0, w: 4, h: 4 },
    { type: 'bar', x: -5, y: -1, w: 500, h: 9999 },
    { type: '<script>', x: 0, y: 0, w: 2, h: 2 },
  ]));
  assert.equal(out.widgets.length, 3);
  assert.deepEqual(out.widgets[0], { type: 'kpi', x: 0, y: 0, w: 4, h: 4 });
  assert.deepEqual(out.widgets[1], { type: 'bar', x: 0, y: 0, w: 24, h: 200 });
  assert.equal(out.widgets[2].type, 'other');
});

test('unknown column counts fall back to 48', () => {
  assert.equal(LayoutPreview(def([], 13)).columns, 48);
  assert.equal(LayoutPreview({ widgets: [] }).columns, 48);
});

test('caps the number of widgets', () => {
  const many = Array.from({ length: MAX_PREVIEW_WIDGETS + 20 }, (_, i) => ({ type: 'text', x: 0, y: i, w: 2, h: 1 }));
  assert.equal(LayoutPreview(def(many)).widgets.length, MAX_PREVIEW_WIDGETS);
});

// ------------------------------------------------------------
// GET /api/dashboards carries the layout summary
// ------------------------------------------------------------
const express = require('express');
const CreateDashboardsRouter = require('../Web/backend/lib/routes/dashboards.js');

test('the dashboards list adds a layout per board and leaks no widget config', async () => {
  const seen = [];
  const repos = {
    dashboards: {
      listWithDefinitions: async (userId) => {
        seen.push(userId);
        return [
          { id: 'dash_a', name: 'A', updated_at: new Date('2026-11-01T00:00:00Z'), definition: def([{ type: 'kpi', x: 0, y: 0, w: 6, h: 4, config: { title: 'Revenue', bindings: [{ sourceId: 'src_9' }] } }]) },
          { id: 'dash_b', name: 'B', updated_at: new Date('2026-11-02T00:00:00Z'), definition: null },
        ];
      },
    },
    sources: {},
  };
  const app = express();
  app.use((req, _res, next) => { req.userId = 7; next(); });
  app.use('/api/dashboards', CreateDashboardsRouter({ repos, previewSource: async () => [] }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboards`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(seen, [7], 'scoped to the signed-in owner');
    assert.deepEqual(body.data[0], { id: 'dash_a', name: 'A', updatedAt: '2026-11-01T00:00:00.000Z', layout: { columns: 24, widgets: [{ type: 'kpi', x: 0, y: 0, w: 6, h: 4 }] } });
    assert.equal(body.data[1].layout, null);
    assert.ok(!JSON.stringify(body).includes('Revenue'));
    assert.ok(!JSON.stringify(body).includes('src_9'));
  } finally {
    server.close();
  }
});
