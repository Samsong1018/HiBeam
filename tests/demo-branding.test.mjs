// Demo accounts can't turn branding on; copies of showcase boards keep theirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import express from 'express';
const require = createRequire(import.meta.url);
const CreateDashboardsRouter = require('../Web/backend/lib/routes/dashboards.js');

const BASE = { name: 'Board', grid: { columns: 48, showGrid: true }, widgets: [] };
const ON = { enabled: true, title: 'Status' };
const MESSAGE = "Branding isn't available in the demo";

async function start(email, seed = {}) {
  const rows = new Map(Object.entries(seed));
  const repos = {
    sources: { findOwnedIds: async () => [] },
    users: { getEmail: async () => email },
    dashboards: {
      list: async () => [...rows.values()],
      create: async (u, { id, name, definition }) => { rows.set(id, { id, name, definition, is_public: 0, updated_at: new Date() }); },
      get: async (u, id) => rows.get(id) || null,
      update: async (u, id, { name, definition }) => { Object.assign(rows.get(id), { name, definition }); return true; },
    },
  };
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.userId = 7; next(); });
  app.use('/api/dashboards', CreateDashboardsRouter({ repos, newId: () => 'dash_new' }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  return { server, send };
}

test('a demo user cannot create or enable branding', async () => {
  const { server, send } = await start('demo-abc123@demo.invalid', {
    dash_1: { id: 'dash_1', name: 'Board', definition: BASE, is_public: 0, updated_at: new Date() },
  });
  try {
    const created = await send('POST', '/api/dashboards', { ...BASE, branding: ON });
    assert.equal(created.body.success, false);
    assert.equal(created.body.error, MESSAGE);
    const patched = await send('PATCH', '/api/dashboards/dash_1', { ...BASE, branding: ON });
    assert.equal(patched.body.error, MESSAGE);
    assert.equal((await send('POST', '/api/dashboards', { ...BASE, branding: { enabled: false } })).status, 201);
    assert.equal((await send('POST', '/api/dashboards', BASE)).status, 201);
  } finally { server.close(); }
});

test('a demo copy that already has branding on can still be saved', async () => {
  const { server, send } = await start('demo-abc123@demo.invalid', {
    dash_1: { id: 'dash_1', name: 'Board', definition: { ...BASE, branding: ON }, is_public: 0, updated_at: new Date() },
  });
  try {
    const res = await send('PATCH', '/api/dashboards/dash_1', { ...BASE, name: 'Renamed', branding: ON });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.definition.branding.enabled, true);
  } finally { server.close(); }
});

test('a demo copy cannot change the branding it came with', async () => {
  const { server, send } = await start('demo-abc123@demo.invalid', {
    dash_1: { id: 'dash_1', name: 'Board', definition: { ...BASE, branding: ON }, is_public: 0, updated_at: new Date() },
  });
  try {
    const retitled = await send('PATCH', '/api/dashboards/dash_1', { ...BASE, branding: { ...ON, title: 'PayPal status' } });
    assert.equal(retitled.status, 403);
    assert.equal(retitled.body.error, MESSAGE);
    const relogo = await send('PATCH', '/api/dashboards/dash_1', { ...BASE, branding: { ...ON, logoUrl: 'https://example.com/logo.png' } });
    assert.equal(relogo.status, 403);
    const off = await send('PATCH', '/api/dashboards/dash_1', { ...BASE, branding: { enabled: false } });
    assert.equal(off.status, 200);
  } finally { server.close(); }
});

test('a regular user can still turn branding on', async () => {
  const { server, send } = await start('owner@example.com');
  try {
    const res = await send('POST', '/api/dashboards', { ...BASE, branding: ON });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.definition.branding.enabled, true);
  } finally { server.close(); }
});
