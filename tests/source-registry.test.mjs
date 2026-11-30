// The source-type registry: backend wiring comes from connectors/index.js, and the places that
// still list types by hand (editor, generator, MCP server) are checked against it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registry = require('../Web/backend/lib/connectors');
const { previewSource, testSource, REASONS } = require('../Web/backend/lib/source-connector.js');
const { validateSourceInput } = require('../Web/backend/lib/validators.js');

const read = (pPath) => readFileSync(new URL(`../${pPath}`, import.meta.url), 'utf8');

test('every registered type has a handler and is accepted by the validator', () =>
{
  const types = registry.Types();
  assert.ok(types.length >= 9);
  for (const type of types)
  {
    assert.equal(typeof registry.Get(type).handler, 'function', `type "${type}" has no handler`);
    const r = validateSourceInput({ name: 'n', type, key: 'k' });
    assert.equal(r.ok, true, `validators.js does not accept registered type "${type}"`);
  }
  assert.equal(validateSourceInput({ name: 'n', type: 'nope', key: 'k' }).ok, false);
  assert.equal(validateSourceInput({ name: 'n', type: 'constructor', key: 'k' }).ok, false);
});

test('the keyless type (push) needs no key, others do', () =>
{
  assert.equal(validateSourceInput({ name: 'n', type: 'push' }).ok, true);
  assert.equal(validateSourceInput({ name: 'n', type: 'rest' }).ok, false);
});

// Types the hand-kept lists may leave out on purpose. Each needs a reason.
const NOT_RANKED = new Set(['push']);   // generator.js RICH_TYPES: push rows are a snapshot with no history to chart
const NOT_IN_MCP = new Set(['push']);   // mcp/hibeam-server.mjs: push sources are not creatable through MCP today

function ListFrom(pText, pPattern)
{
  const m = pPattern.exec(pText);
  assert.ok(m, `could not find ${pPattern} to read the list`);
  return [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
}

test('every registered type is also in the editor, the generator ranking and the MCP list', () =>
{
  const editor = [...read('Web/frontend/scripts/editor/source-types.js').matchAll(/^\s*id:\s*'([a-z0-9_]+)'/gm)].map((x) => x[1]);
  const rich = ListFrom(read('Web/frontend/scripts/editor/generator.js'), /const RICH_TYPES = \[([^\]]*)\]/);
  const mcp = ListFrom(read('mcp/hibeam-server.mjs'), /^const SOURCE_TYPES = \[([^\]]*)\]/m);
  const missing = [];
  for (const type of registry.Types())
  {
    if (!editor.includes(type)) missing.push(`"${type}" has no form entry in Web/frontend/scripts/editor/source-types.js`);
    if (!rich.includes(type) && !NOT_RANKED.has(type)) missing.push(`"${type}" has no rank in RICH_TYPES in Web/frontend/scripts/editor/generator.js`);
    if (!mcp.includes(type) && !NOT_IN_MCP.has(type)) missing.push(`"${type}" is missing from SOURCE_TYPES in mcp/hibeam-server.mjs`);
  }
  assert.deepEqual(missing, [], `source type wiring is incomplete:\n${missing.join('\n')}`);
});

test('a fake connector registers and dispatches without touching source-connector.js', async () =>
{
  const seen = [];
  registry.Register({
    types: ['fake_demo'],
    readConfig: (pConfig) => ({ ...pConfig, extra: 1 }),
    async handler(pCtx)
    {
      seen.push(pCtx);
      const body = await pCtx.helpers.fetchText(pCtx.config, 'application/json');
      return [{ got: body, extra: pCtx.config.extra }];
    }
  });
  try
  {
    assert.equal(validateSourceInput({ name: 'n', type: 'fake_demo', key: 'k' }).ok, true);
    assert.throws(() => registry.Register({ types: ['fake_demo'], handler() {} }), /already registered/);
    const requests = [];
    const opts = {
      decrypt: (v) => v,
      resolve: async () => ['93.184.216.34'],
      transport: async (req) => { requests.push(req); return { status: 200, headers: {}, body: 'hi' }; },
      timeoutMs: 2000,
    };
    const src = { id: 's', owner_id: 1, type: 'fake_demo', key_enc: JSON.stringify({ url: 'https://example.com/x' }) };
    assert.deepEqual(await previewSource(src, opts), [{ got: 'hi', extra: 1 }]);
    assert.equal(requests[0].address, '93.184.216.34');
    assert.deepEqual(await testSource(src, opts), { status: 'ok' });

    // The shared SSRF guard applies to the fake type too.
    const blocked = { ...src, key_enc: JSON.stringify({ url: 'http://127.0.0.1/x' }) };
    await assert.rejects(previewSource(blocked, opts), (e) => e.reason === REASONS.blockedUrl);
  }
  finally
  {
    registry.Unregister('fake_demo');
  }
  const gone = { id: 's', owner_id: 1, type: 'fake_demo', key_enc: '{}' };
  await assert.rejects(previewSource(gone, { decrypt: (v) => v }), (e) => e.reason === REASONS.unsupported);
});
