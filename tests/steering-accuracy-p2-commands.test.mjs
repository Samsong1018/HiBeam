// Feature: steering-accuracy, Property 2: Every npm script and command the steering names is real
// **Validates: Requirements 2.1, 2.2, 2.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { ROOT, ReadSteering, ExtractClaims, PackageScripts } from './steering-accuracy-claims.mjs';

const SCRIPTS = new Set(PackageScripts());
const FILES = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) }));
const TECH = FILES.find((pF) => pF.name === 'tech.md');

for (const tmpFile of FILES)
{
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'npm'))
    {
        test(`${tmpFile.name}: npm script "${tmpClaim.value}" is in package.json`, () =>
        {
            assert.ok(SCRIPTS.has(tmpClaim.value), `${tmpFile.name} names "npm run ${tmpClaim.value}" but package.json has no such script`);
        });
    }
}

test('tech.md names the three scripts the working rules depend on', () =>
{
    const tmpNamed = new Set(TECH.claims.filter((pC) => pC.kind === 'npm').map((pC) => pC.value));
    for (const tmpName of ['serve', 'check', 'test']) assert.ok(tmpNamed.has(tmpName), `tech.md does not name npm ${tmpName}`);
});

test('tech.md table: each script does what its row says', () =>
{
    const tmpScripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
    const tmpTable = TECH.prose.split('\n').filter((pL) => pL.startsWith('| `npm'));
    const tmpRow = (pName) => tmpTable.find((pL) => pL.includes(`\`npm run ${pName}\``) || (pName === 'test' && pL.includes('`npm test`')));
    assert.match(tmpRow('serve'), /8000/, 'serve row names the port');
    assert.match(tmpScripts.serve, /server\.js/);
    assert.ok(/process\.env\.PORT\) \|\| 8000/.test(fs.readFileSync(path.join(ROOT, 'Web', 'backend', 'server.js'), 'utf8')), 'server.js default port is 8000');
    assert.match(tmpRow('check'), /node --check/);
    assert.ok(fs.readFileSync(path.join(ROOT, 'tools', 'check-syntax.mjs'), 'utf8').includes("'--check'"), 'check-syntax.mjs runs node --check');
    assert.match(tmpScripts.test, /--test tests\/\*\.test\.mjs/);
    assert.match(tmpRow('test'), /full suite/);
});

test('tech.md: the Node major version matches the Dockerfile', () =>
{
    const tmpMajor = /Node\.js (\d+)\+/.exec(TECH.prose)[1];
    const tmpDocker = /FROM node:(\d+)/.exec(fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8'))[1];
    assert.equal(tmpMajor, tmpDocker);
    assert.ok(Number(process.versions.node.split('.')[0]) >= Number(tmpMajor), 'this runtime is at least the stated version');
});

// ---- properties of the script extractor, over generated script names ----
const SCRIPT_NAME = fc.stringMatching(/^[a-z][a-z0-9]{0,8}(:[a-z][a-z0-9]{0,8})?$/);

test('property: `npm run <name>` yields that name, and `npm test` yields test', () =>
{
    fc.assert(fc.property(SCRIPT_NAME, (pName) =>
    {
        const tmpClaims = ExtractClaims('x.md', `Run \`npm run ${pName}\` then \`npm test\`.\n`).claims.filter((pC) => pC.kind === 'npm').map((pC) => pC.value);
        assert.deepEqual(tmpClaims, [pName, 'test']);
    }), { numRuns: 200 });
});

test('property: a chained `npm run a && npm run b` yields both, in order', () =>
{
    fc.assert(fc.property(SCRIPT_NAME, SCRIPT_NAME, (pA, pB) =>
    {
        const tmpClaims = ExtractClaims('x.md', `\`npm run ${pA} && npm run ${pB}\`\n`).claims.map((pC) => pC.value);
        assert.deepEqual(tmpClaims, [pA, pB]);
    }), { numRuns: 200 });
});

test('property: npm commands outside backticks are not claims', () =>
{
    fc.assert(fc.property(SCRIPT_NAME, (pName) =>
    {
        assert.deepEqual(ExtractClaims('x.md', `Someone ran npm run ${pName} once.\n`).claims, []);
    }), { numRuns: 100 });
});
