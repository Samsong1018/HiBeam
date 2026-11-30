// Feature: steering-accuracy, Property 1: Every path the steering names exists
// **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
    ReadSteering, ExtractClaims, ListTree, TopLevelNames, PathExists, UnderExists, MemberExists, LooksLikePath, FILE_EXTENSIONS,
} from './steering-accuracy-claims.mjs';

const TREE = ListTree();
const TOP = TopLevelNames(TREE);
const FILES = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) }));

// ---- one test per claim ----
for (const tmpFile of FILES)
{
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'path'))
    {
        test(`${tmpFile.name}: path ${tmpClaim.value} exists`, () =>
        {
            assert.ok(PathExists(tmpClaim.value, TREE, TOP), `${tmpClaim.value} is named in ${tmpFile.name} but is not in the repo`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'under'))
    {
        test(`${tmpFile.name}: ${tmpClaim.value} exists under ${tmpClaim.dir}/`, () =>
        {
            assert.ok(UnderExists(tmpClaim.dir, tmpClaim.value, TREE), `${tmpClaim.value} is described next to ${tmpClaim.dir}/ but is not under it`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'member'))
    {
        test(`${tmpFile.name}: ${tmpClaim.dir}/ has a member called ${tmpClaim.value}`, () =>
        {
            assert.ok(MemberExists(tmpClaim.dir, tmpClaim.value, TREE), `${tmpClaim.dir}/ has no ${tmpClaim.value}`);
        });
    }
}

test('the steering names enough paths for this check to mean something', () =>
{
    const tmpPaths = FILES.flatMap((pF) => pF.claims.filter((pC) => pC.kind === 'path'));
    assert.ok(tmpPaths.length >= 40, `only ${tmpPaths.length} path claims found`);
});

// ---- properties of the path matcher, over generated names ----
const SEGMENT = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/);
const FILE_NAME = fc.tuple(SEGMENT, fc.constantFrom(...FILE_EXTENSIONS)).map(([pN, pE]) => `${pN}.${pE}`);
const REL_PATH = fc.tuple(fc.array(SEGMENT, { minLength: 1, maxLength: 4 }), FILE_NAME).map(([pDirs, pFile]) => [...pDirs, pFile].join('/'));

test('property: a generated file path in backticks is extracted as exactly one path claim', () =>
{
    fc.assert(fc.property(REL_PATH, (pPath) =>
    {
        const tmpClaims = ExtractClaims('x.md', `Look at \`${pPath}\` first.\n`).claims;
        assert.deepEqual(tmpClaims.map((pC) => [pC.kind, pC.value]), [['path', pPath]]);
    }), { numRuns: 200 });
});

test('property: placeholders, globs and prose are never read as paths', () =>
{
    fc.assert(fc.property(SEGMENT, fc.constantFrom('<', '*', '{', ' '), FILE_NAME, (pSeg, pBad, pFile) =>
    {
        const tmpToken = `${pSeg}${pBad}${pFile}`;
        assert.equal(LooksLikePath(tmpToken), false, tmpToken);
        // the same text outside backticks is not a claim at all
        assert.deepEqual(ExtractClaims('x.md', `See ${pSeg}/${pFile} for details.`).claims, []);
    }), { numRuns: 200 });
});

test('property: PathExists accepts a path and any suffix of it, and rejects a path with a letter changed', () =>
{
    fc.assert(fc.property(fc.uniqueArray(REL_PATH, { minLength: 1, maxLength: 6 }), fc.nat(), (pPaths, pPick) =>
    {
        const tmpTree = pPaths.flatMap((pP) => pP.split('/').map((pS, pI, pA) => pA.slice(0, pI + 1).join('/')));
        const tmpTop = new Set(tmpTree.filter((pT) => !pT.includes('/')));
        const tmpPath = pPaths[pPick % pPaths.length];
        const tmpParts = tmpPath.split('/');
        for (let tmpI = 0; tmpI < tmpParts.length; tmpI += 1)
        {
            const tmpSuffix = tmpParts.slice(tmpI).join('/');
            // a suffix that starts with a top-level name is checked from the root, so only check the whole path then
            if (tmpI === 0 || !tmpTop.has(tmpParts[tmpI])) assert.ok(PathExists(tmpSuffix, tmpTree, tmpTop), tmpSuffix);
        }
        const tmpBroken = `${tmpPath}x`;
        if (!tmpTree.some((pT) => pT === tmpBroken || pT.endsWith(`/${tmpBroken}`))) assert.equal(PathExists(tmpBroken, tmpTree, tmpTop), false, tmpBroken);
    }), { numRuns: 200 });
});

// ---- the other direction: what exists but is not listed ----
const STRUCTURE = FILES.find((pF) => pF.name === 'structure.md');

test('structure.md lists every top-level folder of the repo', () =>
{
    const tmpIgnored = new Set(['node_modules', '.git', '.playwright-mcp', '.github']);
    const tmpDirs = TREE.filter((pT) => !pT.includes('/') && TREE.some((pU) => pU.startsWith(`${pT}/`)) && !tmpIgnored.has(pT));
    const tmpNamed = new Set(STRUCTURE.claims.filter((pC) => pC.kind === 'path').map((pC) => pC.value.replace(/\/$/, '').split('/')[0]));
    for (const tmpDir of tmpDirs) assert.ok(tmpNamed.has(tmpDir), `${tmpDir}/ is missing from structure.md`);
});

for (const [tmpDir, tmpRow] of [['Web/backend/lib/routes', 'Web/backend/lib/routes/'], ['Web/frontend/pages', 'Web/frontend/pages/']])
{
    test(`structure.md names every file in ${tmpDir}/`, () =>
    {
        const tmpMembers = new Set(STRUCTURE.claims.filter((pC) => pC.kind === 'member' && pC.dir === tmpDir).map((pC) => pC.value));
        assert.ok(STRUCTURE.claims.some((pC) => pC.kind === 'path' && pC.value === tmpRow), `no row for ${tmpRow}`);
        const tmpFiles = TREE.filter((pT) => pT.startsWith(`${tmpDir}/`) && !pT.slice(tmpDir.length + 1).includes('/')).map((pT) => pT.slice(tmpDir.length + 1).replace(/\.[a-z]+$/, ''));
        for (const tmpFileName of tmpFiles) assert.ok(tmpMembers.has(tmpFileName), `${tmpDir}/${tmpFileName} is not listed in structure.md`);
    });
}
