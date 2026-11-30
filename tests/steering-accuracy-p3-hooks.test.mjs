// Feature: steering-accuracy, Property 3: Every hook and agent the steering names exists and does what the steering says
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { ROOT, ReadSteering, ExtractClaims, HookFileNames } from './steering-accuracy-claims.mjs';

const HOOKS = new Set(HookFileNames());
const FILES = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) }));
const ReadHook = (pName) => JSON.parse(fs.readFileSync(path.join(ROOT, '.kiro', 'hooks', `${pName}.json`), 'utf8')).hooks[0];

for (const tmpFile of FILES)
{
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'hook'))
    {
        test(`${tmpFile.name}: hook ${tmpClaim.value} has a file in .kiro/hooks/`, () =>
        {
            assert.ok(HOOKS.has(tmpClaim.value), `${tmpFile.name} names the ${tmpClaim.value} hook; .kiro/hooks has ${[...HOOKS].join(', ')}`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'agent'))
    {
        test(`${tmpFile.name}: agent ${tmpClaim.value} has a profile in .kiro/agents/`, () =>
        {
            assert.ok(fs.existsSync(path.join(ROOT, '.kiro', 'agents', `${tmpClaim.value}.json`)), `no .kiro/agents/${tmpClaim.value}.json`);
            assert.ok(fs.existsSync(path.join(ROOT, '.kiro', 'agents', `${tmpClaim.value}.md`)), `no .kiro/agents/${tmpClaim.value}.md`);
        });
    }
}

test('the steering names at least the two hooks it depends on', () =>
{
    const tmpNamed = new Set(FILES.flatMap((pF) => pF.claims.filter((pC) => pC.kind === 'hook').map((pC) => pC.value)));
    for (const tmpName of ['api-contract-sync', 'guard-tool-use']) assert.ok(tmpNamed.has(tmpName), `${tmpName} is no longer named in the steering`);
});

test('backend.md: api-contract-sync runs when a route file is saved', () =>
{
    const tmpHook = ReadHook('api-contract-sync');
    assert.equal(tmpHook.trigger, 'PostFileSave');
    const tmpRe = new RegExp(tmpHook.matcher);
    const tmpRoutes = fs.readdirSync(path.join(ROOT, 'Web', 'backend', 'lib', 'routes')).filter((pF) => pF.endsWith('.js'));
    assert.ok(tmpRoutes.length > 0);
    for (const tmpRoute of tmpRoutes) assert.ok(tmpRe.test(`Web/backend/lib/routes/${tmpRoute}`), `${tmpRoute} does not trigger the hook`);
    assert.ok(!tmpRe.test('Web/backend/lib/validators.js'), 'a non-route file should not trigger it');
});

test('security.md: guard-tool-use blocks reading and writing .env', () =>
{
    const tmpHook = ReadHook('guard-tool-use');
    assert.equal(tmpHook.trigger, 'PreToolUse');
    const tmpScript = fs.readFileSync(path.join(ROOT, '.kiro', 'hooks', 'scripts', 'guard-tool-use.mjs'), 'utf8');
    assert.ok(tmpScript.includes('ENV_FILE') && tmpScript.includes('.env'), 'the script has an .env rule');
    assert.ok(/cat[^\n]*\\\.env/.test(tmpScript), 'it covers reading with cat');
    assert.ok(/changing \$\{envPath\}/.test(tmpScript), 'it covers writing');
});

test('product.md: the skeleton rule is enforced by a hook and by a test, not only by this text', () =>
{
    const tmpProduct = FILES.find((pF) => pF.name === 'product.md');
    assert.ok(tmpProduct.prose.includes('An app never changes `Web/`'), 'the rule sentence is still in product.md');
    assert.ok(HOOKS.has('skeleton-boundary-on-save'));
    assert.ok(fs.existsSync(path.join(ROOT, 'tests', 'skeleton-boundary.test.mjs')));
});

// ---- properties of the hook-claim extractor, over generated names ----
const KEBAB = fc.stringMatching(/^[a-z]{2,8}(-[a-z]{2,8}){0,3}$/);

test('property: "`<name>` hook" is a hook claim and "`<name>` agent" is an agent claim, for any name', () =>
{
    fc.assert(fc.property(KEBAB, KEBAB, (pHook, pAgent) =>
    {
        const tmpClaims = ExtractClaims('x.md', `The \`${pHook}\` hook checks it. Ask the \`${pAgent}\` agent.\n`).claims;
        assert.deepEqual(tmpClaims.map((pC) => [pC.kind, pC.value]), [['hook', pHook], ['agent', pAgent]]);
    }), { numRuns: 200 });
});

test('property: a name that is not followed by the word hook is not a hook claim', () =>
{
    fc.assert(fc.property(KEBAB, (pName) =>
    {
        assert.deepEqual(ExtractClaims('x.md', `See \`${pName}\` and the ${pName} hook.\n`).claims.filter((pC) => pC.kind === 'hook'), []);
    }), { numRuns: 100 });
});
