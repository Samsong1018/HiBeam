// Auto-approved MCP tools must be real tools and must not be able to change anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const Read = (pPath) => fs.readFileSync(fileURLToPath(new URL(pPath, ROOT)), 'utf8');

const REAL_TOOLS = new Set([...Read('mcp/hibeam-server.mjs').matchAll(/_server\.tool\(\s*'([a-z_]+)'/g)].map((pM) => pM[1]));
const WRITERS = /^(create|update|upload|delete|set)_/;

for (const tmpFile of ['.kiro/settings/mcp.json', 'power-hibeam/mcp.json'])
{
    test(`${tmpFile}: autoApprove lists only real, non-writing tools`, () =>
    {
        const tmpList = JSON.parse(Read(tmpFile)).mcpServers.hibeam.autoApprove;
        assert.ok(Array.isArray(tmpList) && tmpList.length > 0, 'autoApprove should list the read-only tools');
        for (const tmpName of tmpList)
        {
            assert.ok(REAL_TOOLS.has(tmpName), `${tmpName} is not a tool in mcp/hibeam-server.mjs`);
            assert.ok(!WRITERS.test(tmpName), `${tmpName} can change data and must stay gated`);
        }
        assert.equal(new Set(tmpList).size, tmpList.length, 'no duplicates');
        assert.ok(!tmpList.includes('generate_dashboard'), 'generate_dashboard saves a board when create=true, so it stays gated');
    });
}

test('the server defines the tools this test relies on', () =>
{
    assert.ok(REAL_TOOLS.has('list_sources') && REAL_TOOLS.has('delete_dashboard'));
});
