// Feature: steering-accuracy, Property 4: The MCP tools the steering names, and which of them need approval, match the server
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ReadSteering, ExtractClaims, McpToolNames, AutoApproveList } from './steering-accuracy-claims.mjs';

const TOOLS = McpToolNames();
const AUTO = AutoApproveList();
const FILES = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) }));
const MCP = FILES.find((pF) => pF.name === 'mcp.md');

// What mcp.md says needs approval: the prefixes and names in its second sentence of the opening paragraph.
function NeedsApprovalBySteering(pTool)
{
    return /^(create|update|upload|delete)_/.test(pTool) || pTool === 'set_dashboard_visibility' || pTool === 'generate_dashboard';
}

test('the server registers tools, and the tool reader finds them', () =>
{
    assert.ok(TOOLS.length >= 15, `found ${TOOLS.length} tools`);
    assert.equal(new Set(TOOLS).size, TOOLS.length, 'no tool is registered twice');
});

for (const tmpFile of FILES)
{
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'tool'))
    {
        test(`${tmpFile.name}: tool ${tmpClaim.value} is registered in mcp/hibeam-server.mjs`, () =>
        {
            assert.ok(TOOLS.includes(tmpClaim.value), `${tmpClaim.value} is not a tool; the server has ${TOOLS.join(', ')}`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'toolglob'))
    {
        test(`${tmpFile.name}: tool pattern ${tmpClaim.value}* matches a registered tool`, () =>
        {
            assert.ok(TOOLS.some((pT) => pT.startsWith(tmpClaim.value)), `no tool starts with ${tmpClaim.value}`);
        });
    }
}

test('mcp.md: the read-only list is exactly the autoApprove list in .kiro/settings/mcp.json', () =>
{
    const tmpList = MCP.claims.find((pC) => pC.kind === 'readonlyList');
    assert.ok(tmpList, 'mcp.md has no "<Number> tools that only read (...)" sentence');
    assert.deepEqual([...tmpList.names].sort(), [...AUTO].sort());
});

test('mcp.md: the number word in front of the read-only list is the length of the list', () =>
{
    const tmpList = MCP.claims.find((pC) => pC.kind === 'readonlyList');
    assert.equal(tmpList.count, tmpList.names.length);
    assert.equal(tmpList.count, AUTO.length);
});

test('every tool the server registers is either autoApproved or one the steering says waits for approval', () =>
{
    for (const tmpTool of TOOLS)
    {
        assert.notEqual(AUTO.includes(tmpTool), NeedsApprovalBySteering(tmpTool), `${tmpTool}: autoApprove says ${AUTO.includes(tmpTool)}, mcp.md says needs approval ${NeedsApprovalBySteering(tmpTool)}`);
    }
});

test('every autoApprove entry is a registered tool', () =>
{
    for (const tmpName of AUTO) assert.ok(TOOLS.includes(tmpName), `${tmpName} is autoApproved but not registered`);
});

test('mcp.md: the loop names the tools in an order that has every step covered by a real tool', () =>
{
    const tmpLoop = MCP.prose.split('## Rules')[0].split('## The loop')[1];
    const tmpSteps = tmpLoop.split('\n').filter((pL) => /^\d+\./.test(pL));
    assert.ok(tmpSteps.length >= 6, `${tmpSteps.length} steps`);
    for (const tmpStep of tmpSteps) assert.ok(/`[a-z]+(_[a-z]+)+`/.test(tmpStep), `step has no tool: ${tmpStep.slice(0, 60)}`);
});

// ---- properties over the real tool list ----
test('property: for any registered tool, autoApprove and "needs approval" are opposites', () =>
{
    fc.assert(fc.property(fc.constantFrom(...TOOLS), (pTool) =>
    {
        assert.notEqual(AUTO.includes(pTool), NeedsApprovalBySteering(pTool), pTool);
    }), { numRuns: 100 });
});

test('property: a generated snake_case name is a tool claim, and a camelCase one is not', () =>
{
    const tmpWord = fc.stringMatching(/^[a-z]{2,8}$/);
    fc.assert(fc.property(tmpWord, tmpWord, (pA, pB) =>
    {
        assert.deepEqual(ExtractClaims('x.md', `Call \`${pA}_${pB}\`.\n`).claims.map((pC) => [pC.kind, pC.value]), [['tool', `${pA}_${pB}`]]);
        assert.deepEqual(ExtractClaims('x.md', `Call \`${pA}${pB[0].toUpperCase()}${pB.slice(1)}\`.\n`).claims.filter((pC) => pC.kind === 'tool'), []);
    }), { numRuns: 200 });
});
