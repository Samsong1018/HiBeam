// Preload for the generate-dashboard-tool P6 test: `node --import <this file> mcp/hibeam-server.mjs`.
// Replaces globalThis.fetch with an in-process fake of the HiBeam API, so no socket is opened.
// Not a test file (npm test only picks up *.test.mjs).
//   HIBEAM_FAKE_FIXTURE  JSON file: { sources: [{id,name,type}], previews: { [id]: rows }, saveStatus }
//   HIBEAM_FAKE_LOG      file that gets one JSON line per request: { method, path, body }
import fs from 'node:fs';

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

globalThis.fetch = async (url, init = {}) => {
  const path = new URL(url).pathname;
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(init.body) : null;
  fs.appendFileSync(process.env.HIBEAM_FAKE_LOG, `${JSON.stringify({ method, path, body })}\n`);
  const fixture = JSON.parse(fs.readFileSync(process.env.HIBEAM_FAKE_FIXTURE, 'utf8'));
  if (path === '/api/auth/login' && method === 'POST') return json(200, { success: true, data: {} }, { 'set-cookie': 'sid=fake; Path=/; HttpOnly' });
  if (path === '/api/sources' && method === 'GET') return json(200, { success: true, data: fixture.sources });
  const preview = /^\/api\/sources\/([^/]+)\/preview$/.exec(path);
  if (preview && method === 'GET') {
    const id = decodeURIComponent(preview[1]);
    if (!(id in fixture.previews)) return json(404, { success: false, error: 'Source not found' });
    return json(200, { success: true, data: fixture.previews[id] });
  }
  if (path === '/api/dashboards' && method === 'POST') {
    if (fixture.saveStatus && fixture.saveStatus !== 200) return json(fixture.saveStatus, { success: false, error: 'Could not save' });
    return json(200, { success: true, data: { id: 'dash_1', definition: body, public: false, updatedAt: '2026-11-29T00:00:00Z' } });
  }
  return json(404, { success: false, error: `No fake for ${method} ${path}` });
};
