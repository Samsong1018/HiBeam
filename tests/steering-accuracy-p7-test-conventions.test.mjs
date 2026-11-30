// Feature: steering-accuracy, Property 7: The test conventions testing.md states are the ones the property tests follow
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { ROOT, ReadSteering, ExtractClaims, ListTree } from './steering-accuracy-claims.mjs';

const TREE = ListTree();
const TESTING = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) })).find((pF) => pF.name === 'testing.md');
const SPECS = new Set(fs.readdirSync(path.join(ROOT, '.kiro', 'specs')));
const PROPERTY_FILES = TREE.filter((pT) => /^tests\/.+-p\d+-.+\.test\.mjs$/.test(pT)).map((pT) => pT.slice('tests/'.length));

// Property tests whose header does not follow testing.md, by what is off. They are test files outside this
// spec's list, so they are reported in results.md and left alone. A stale entry fails.
const KNOWN_TEST_ISSUES = {
    'lint-p1-clean-boards.test.mjs': ['spec', 'validates'],   // header names "board lint", not a spec folder, and has no Validates line
};

export function ParseName(pFile)
{
    const tmpM = /^(.+)-p(\d+)-(.+)\.test\.mjs$/.exec(pFile);
    return tmpM ? { prefix: tmpM[1], n: Number(tmpM[2]), topic: tmpM[3] } : null;
}

export function ParseHeader(pText)
{
    const tmpFeature = /^\/\/ Feature: ([^,\n]+), Property (\d+)\b/m.exec(pText);
    return { spec: tmpFeature ? tmpFeature[1] : null, n: tmpFeature ? Number(tmpFeature[2]) : null, validates: /^\/\/ (\*\*)?Validates: Requirements [\d.]+/m.test(pText) };
}

// The short prefixes testing.md says older files use, in backticks, in a line that contains "short".
function ShortPrefixes()
{
    const tmpLine = TESTING.prose.split('\n').find((pL) => /short/i.test(pL) && pL.includes('`'));
    return tmpLine ? [...tmpLine.matchAll(/`([a-z0-9-]+)`/g)].map((pM) => pM[1]).filter((pS) => !pS.includes('<')) : null;
}
const SHORT = ShortPrefixes();

test('testing.md says which short prefixes older property tests use', () =>
{
    assert.ok(SHORT && SHORT.length >= 4, 'testing.md has no line listing short prefixes in backticks');
});

test('there are property tests to check', () => assert.ok(PROPERTY_FILES.length >= 50));

for (const tmpFile of PROPERTY_FILES)
{
    const tmpText = fs.readFileSync(path.join(ROOT, 'tests', tmpFile), 'utf8');
    const tmpName = ParseName(tmpFile);
    const tmpHeader = ParseHeader(tmpText);
    const tmpKnown = KNOWN_TEST_ISSUES[tmpFile] || [];
    test(`${tmpFile}: header says Property <N> matching the file name${tmpKnown.includes('n') ? ' (known issue)' : ''}`, () =>
    {
        if (tmpKnown.includes('n')) return;
        assert.equal(tmpHeader.n, tmpName.n, `file says p${tmpName.n}, header says ${tmpHeader.n}`);
    });
    test(`${tmpFile}: the <spec> part is a spec folder or a short prefix testing.md lists, and the header agrees${tmpKnown.includes('spec') ? ' (known issue)' : ''}`, () =>
    {
        if (tmpKnown.includes('spec')) { assert.ok(!SPECS.has(tmpHeader.spec), 'now a real spec name, remove from KNOWN_TEST_ISSUES'); return; }
        assert.ok(SPECS.has(tmpHeader.spec), `header spec "${tmpHeader.spec}" is not a folder in .kiro/specs/`);
        const tmpOk = tmpName.prefix === tmpHeader.spec || ((SHORT || []).includes(tmpName.prefix) && tmpHeader.spec.split('-').includes(tmpName.prefix.split('-')[0]));
        assert.ok(tmpOk, `file prefix "${tmpName.prefix}" is neither the spec "${tmpHeader.spec}" nor a short prefix listed in testing.md`);
    });
    test(`${tmpFile}: has a Validates: Requirements line${tmpKnown.includes('validates') ? ' (known issue)' : ''}`, () =>
    {
        if (tmpKnown.includes('validates')) { assert.equal(tmpHeader.validates, false, 'now has a Validates line, remove from KNOWN_TEST_ISSUES'); return; }
        assert.ok(tmpHeader.validates);
    });
}

test('every short prefix testing.md lists is used by at least one property test, and is not itself a spec folder', () =>
{
    for (const tmpPrefix of SHORT || [])
    {
        assert.ok(PROPERTY_FILES.some((pF) => ParseName(pF).prefix === tmpPrefix), `no property test starts with ${tmpPrefix}-p<N>`);
        assert.ok(!SPECS.has(tmpPrefix), `${tmpPrefix} is a spec folder, so it is not a short prefix`);
    }
});

test('testing.md: the real fixtures it names exist and the pbt-writer agent is real', () =>
{
    for (const tmpClaim of TESTING.claims.filter((pC) => pC.kind === 'path')) assert.ok(TREE.some((pT) => pT === tmpClaim.value || pT.endsWith(`/${tmpClaim.value}`)), tmpClaim.value);
    assert.ok(fs.existsSync(path.join(ROOT, '.kiro', 'agents', 'pbt-writer.json')));
});

test('testing.md: the suite uses node:test and fast-check, and the property tests import assert/strict', () =>
{
    const tmpPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(tmpPkg.devDependencies['fast-check']);
    assert.match(tmpPkg.scripts.test, /--test/);
    const tmpLoose = PROPERTY_FILES.filter((pF) => !/node:assert\/strict/.test(fs.readFileSync(path.join(ROOT, 'tests', pF), 'utf8')));
    assert.deepEqual(tmpLoose, [], 'property tests that do not use node:assert/strict');
});

// ---- properties of the file-name and header parsers, over generated names ----
// a segment like p3 would make the name ambiguous, so generated segments never look like p<N>
const SEG = fc.stringMatching(/^[a-z][a-z0-9]{1,8}$/).filter((pS) => !/^p\d+$/.test(pS));

test('property: ParseName round-trips <spec>-p<N>-<topic>.test.mjs for any spec, N and topic', () =>
{
    fc.assert(fc.property(fc.array(SEG, { minLength: 1, maxLength: 3 }), fc.integer({ min: 1, max: 99 }), fc.array(SEG, { minLength: 1, maxLength: 3 }), (pSpec, pN, pTopic) =>
    {
        const tmpParsed = ParseName(`${pSpec.join('-')}-p${pN}-${pTopic.join('-')}.test.mjs`);
        assert.equal(tmpParsed.n, pN);
        assert.equal(tmpParsed.prefix, pSpec.join('-'));
        assert.equal(tmpParsed.topic, pTopic.join('-'));
    }), { numRuns: 200 });
});

test('property: ParseHeader reads the spec and N from a header and sees whether Validates is there', () =>
{
    fc.assert(fc.property(fc.array(SEG, { minLength: 1, maxLength: 3 }), fc.integer({ min: 1, max: 99 }), fc.boolean(), (pSpec, pN, pHas) =>
    {
        const tmpText = `// Feature: ${pSpec.join('-')}, Property ${pN}: something\n${pHas ? '// **Validates: Requirements 1.1**\n' : ''}import x from 'y';\n`;
        const tmpHeader = ParseHeader(tmpText);
        assert.deepEqual([tmpHeader.spec, tmpHeader.n, tmpHeader.validates], [pSpec.join('-'), pN, pHas]);
    }), { numRuns: 200 });
});

test('property: a file name that does not follow the pattern does not parse', () =>
{
    fc.assert(fc.property(SEG, SEG, (pA, pB) =>
    {
        assert.equal(ParseName(`${pA}-${pB}.test.mjs`), null);
        assert.equal(ParseName(`${pA}-p-${pB}.test.mjs`), null);
    }), { numRuns: 100 });
});
