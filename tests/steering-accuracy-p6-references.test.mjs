// Feature: steering-accuracy, Property 6: Identifiers, CSS tokens, # references, front matter and pure-module lists in the steering match the code
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { ROOT, STEER_DIR, ReadSteering, ExtractClaims, ListTree, CodeCorpus, StripComments } from './steering-accuracy-claims.mjs';

const TREE = ListTree();
const CORPUS = CodeCorpus();
const CSS = fs.readFileSync(path.join(ROOT, 'Web', 'frontend', 'style', 'style.css'), 'utf8');
const FILES = ReadSteering().map((pF) => ({ name: pF.name, ...ExtractClaims(pF.name, pF.text) }));
const NAMES = new Set(FILES.map((pF) => pF.name.replace(/\.md$/, '')));
const TEST_TEXT = TREE.filter((pT) => /^tests\/[^/]+\.(test\.)?mjs$/.test(pT)).map((pT) => fs.readFileSync(path.join(ROOT, pT), 'utf8')).join('\n');

// ---- identifiers and CSS tokens ----
for (const tmpFile of FILES)
{
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'ident'))
    {
        test(`${tmpFile.name}: \`${tmpClaim.value}\` appears in the code`, () =>
        {
            assert.ok(CORPUS.includes(tmpClaim.value), `${tmpClaim.value} is named in ${tmpFile.name} but appears in no source file`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'css'))
    {
        test(`${tmpFile.name}: CSS token ${tmpClaim.value} is defined in style.css`, () =>
        {
            assert.ok(CSS.includes(`${tmpClaim.value}:`), `${tmpClaim.value} is not defined in Web/frontend/style/style.css`);
        });
    }
    for (const tmpClaim of tmpFile.claims.filter((pC) => pC.kind === 'ref'))
    {
        test(`${tmpFile.name}: #${tmpClaim.value} is a manual steering file`, () =>
        {
            assert.ok(NAMES.has(tmpClaim.value), `#${tmpClaim.value} has no .kiro/steering/${tmpClaim.value}.md`);
            const tmpTarget = FILES.find((pF) => pF.name === `${tmpClaim.value}.md`);
            assert.equal(tmpTarget.front.inclusion, 'manual', `${tmpClaim.value}.md is pulled in with #, so it must be inclusion: manual`);
        });
    }
}

test('the steering names enough identifiers and tokens for this check to mean something', () =>
{
    assert.ok(FILES.flatMap((pF) => pF.claims.filter((pC) => pC.kind === 'ident')).length >= 12);
    assert.ok(FILES.flatMap((pF) => pF.claims.filter((pC) => pC.kind === 'css')).length >= 6);
});

// ---- front matter ----
function GlobToRegExp(pGlob)
{
    const tmpSrc = pGlob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0002').replace(/\*/g, '[^/]*').replace(/\u0001/g, '(?:.*/)?').replace(/\u0002/g, '.*');
    return new RegExp(`^${tmpSrc}$`);
}

for (const tmpFile of FILES)
{
    test(`${tmpFile.name}: front matter is valid and its patterns match real files`, () =>
    {
        const tmpInclusion = tmpFile.front.inclusion;
        assert.ok(['always', 'fileMatch', 'manual', 'auto'].includes(tmpInclusion), `inclusion: ${tmpInclusion}`);
        if (tmpInclusion === 'fileMatch')
        {
            const tmpPatterns = [].concat(tmpFile.front.fileMatchPattern || []);
            assert.ok(tmpPatterns.length > 0, 'fileMatch needs fileMatchPattern');
            for (const tmpPattern of tmpPatterns) assert.ok(TREE.some((pT) => GlobToRegExp(tmpPattern).test(pT)), `${tmpPattern} matches no file`);
        }
    });
}

test('product, structure and tech are always on; the rest are not (the load order the docs describe)', () =>
{
    const tmpAlways = FILES.filter((pF) => pF.front.inclusion === 'always').map((pF) => pF.name).sort();
    assert.deepEqual(tmpAlways, ['product.md', 'structure.md', 'tech.md']);
});

test('every steering file is in the list this test reads (a new steering file must be added to the helper)', () =>
{
    const tmpOnDisk = fs.readdirSync(STEER_DIR).filter((pF) => pF.endsWith('.md')).sort();
    assert.deepEqual(FILES.map((pF) => pF.name).sort(), tmpOnDisk);
});

// ---- pure modules: frontend.md and structure.md list them, and they must be pure and tested ----
function PureList(pFileName)
{
    const tmpFile = FILES.find((pF) => pF.name === pFileName);
    const tmpLine = tmpFile.prose.split('\n').find((pL) => /pure modules|pure ones/.test(pL));
    assert.ok(tmpLine, `${pFileName} has no line about pure modules`);
    const tmpNames = pFileName === 'frontend.md'
        ? [...tmpLine.matchAll(/`([\w-]+)\.js`/g)].map((pM) => pM[1])
        : (/\(([^)]*)\)/.exec(tmpLine) || [, ''])[1].split(',').map((pS) => pS.trim()).filter(Boolean);
    return tmpNames;
}

test('frontend.md and structure.md list the same pure modules', () =>
{
    const tmpFrontend = PureList('frontend.md');
    const tmpStructure = ReadSteering().find((pR) => pR.name === 'structure.md').text;
    const tmpRow = tmpStructure.split('\n').find((pL) => pL.includes('pure ones')) || '';
    const tmpFromStructure = ((/\(([^)]*)\)/.exec(tmpRow) || [, ''])[1]).split(',').map((pS) => pS.trim()).filter(Boolean);
    assert.ok(tmpFrontend.length >= 7);
    assert.deepEqual([...tmpFromStructure].sort(), [...tmpFrontend].sort());
});

test('structure.md names its pure modules in a row of the tree listing', () =>
{
    const tmpBlocks = ExtractClaims('structure.md', ReadSteering().find((pR) => pR.name === 'structure.md').text).blocks;
    assert.ok(tmpBlocks.some((pB) => pB.code.includes('pure ones (')), 'no tree row with "pure ones (...)"');
});

for (const tmpModule of PureList('frontend.md'))
{
    test(`pure module ${tmpModule}.js exists, touches no DOM global, and has a test that imports it`, () =>
    {
        const tmpFile = `Web/frontend/scripts/editor/${tmpModule}.js`;
        assert.ok(TREE.includes(tmpFile), `${tmpFile} is listed as a pure module but does not exist`);
        const tmpCode = StripComments(fs.readFileSync(path.join(ROOT, tmpFile), 'utf8'));
        assert.deepEqual(tmpCode.match(/\b(document|window|localStorage|navigator|HTMLElement)\b/g) || [], [], `${tmpFile} uses a DOM global`);
        assert.ok(new RegExp(`editor/${tmpModule}\\.js`).test(TEST_TEXT), `no test imports ${tmpFile}`);
    });
}

test('frontend.md: h() in dom.js and normalizeDashboard() in model.js are exported', () =>
{
    assert.match(fs.readFileSync(path.join(ROOT, 'Web/frontend/scripts/editor/dom.js'), 'utf8'), /export function h\(/);
    assert.match(fs.readFileSync(path.join(ROOT, 'Web/frontend/scripts/editor/model.js'), 'utf8'), /export function normalizeDashboard\(/);
});

test('frontend.md: every CDN script tag has integrity and crossorigin, and only jsDelivr is used', () =>
{
    for (const tmpPage of TREE.filter((pT) => /^Web\/frontend\/pages\/.*\.html$/.test(pT)))
    {
        const tmpHtml = fs.readFileSync(path.join(ROOT, tmpPage), 'utf8');
        for (const tmpTag of tmpHtml.match(/<script[^>]*\ssrc="https?:[^>]*>/g) || [])
        {
            assert.ok(tmpTag.includes('https://cdn.jsdelivr.net/'), `${tmpPage}: ${tmpTag}`);
            assert.ok(/integrity="sha/.test(tmpTag) && /crossorigin/.test(tmpTag), `${tmpPage} has a CDN script without integrity and crossorigin`);
        }
    }
});

test('backend.md: BuildDefinition in the MCP server and .strict() in validators.js exist as described', () =>
{
    assert.match(fs.readFileSync(path.join(ROOT, 'mcp/hibeam-server.mjs'), 'utf8'), /^function BuildDefinition\(/m);
    assert.ok((fs.readFileSync(path.join(ROOT, 'Web/backend/lib/validators.js'), 'utf8').match(/\}\)\.strict\(\)/g) || []).length >= 1);
});

test('security.md: source-connector.js has no second fetch path and the SQL row cap is 100', () =>
{
    const tmpOthers = TREE.filter((pT) => /^Web\/backend\/.*\.js$/.test(pT) && !pT.endsWith('/api.js')).map((pT) => fs.readFileSync(path.join(ROOT, pT), 'utf8')).join('\n');
    assert.ok(!/\bfetch\(/.test(StripComments(tmpOthers)), 'a backend file calls fetch(); outbound requests belong in source-connector.js');
    assert.match(fs.readFileSync(path.join(ROOT, 'Web/backend/lib/limits.js'), 'utf8'), /SOURCE_MAX_ROWS = 100\b/);
    assert.ok(fs.existsSync(path.join(ROOT, 'Web/backend/lib/public-projection.js')));
});

// ---- properties of the claim extractor, over arbitrary text ----
test('property: ExtractClaims never throws and every claim has a kind, a value and the file name, for any text', () =>
{
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (pText) =>
    {
        for (const tmpClaim of ExtractClaims('x.md', pText).claims)
        {
            assert.equal(typeof tmpClaim.kind, 'string');
            assert.equal(typeof tmpClaim.value, 'string');
            assert.equal(tmpClaim.file, 'x.md');
        }
    }), { numRuns: 300 });
});

test('property: text inside a fenced code sample (with a language) is never a claim', () =>
{
    fc.assert(fc.property(fc.stringMatching(/^[a-zA-Z]{3,10}\/[a-z]{3,8}\.js$/), (pPath) =>
    {
        assert.deepEqual(ExtractClaims('x.md', `Example:\n\`\`\`js\n\`${pPath}\`\n\`\`\`\n`).claims, []);
    }), { numRuns: 100 });
});

test('property: an identifier with a capital letter in backticks is an ident claim; a plain lower-case word is not', () =>
{
    const tmpWord = fc.stringMatching(/^[a-z]{3,9}$/);
    fc.assert(fc.property(tmpWord, tmpWord, (pA, pB) =>
    {
        const tmpCamel = `${pA}${pB[0].toUpperCase()}${pB.slice(1)}`;
        assert.deepEqual(ExtractClaims('x.md', `Use \`${tmpCamel}\`.\n`).claims.map((pC) => [pC.kind, pC.value]), [['ident', tmpCamel]]);
        assert.deepEqual(ExtractClaims('x.md', `Use \`${pA}\`.\n`).claims, []);
    }), { numRuns: 200 });
});

test('product.md: the 30s refresh it names is a real widget option, and refresh is off by default', () =>
{
    const tmpProduct = FILES.find((pF) => pF.name === 'product.md');
    assert.ok(/\b30s\b/.test(tmpProduct.prose), 'product.md no longer names the 30s refresh; update this check');
    const tmpTypes = fs.readFileSync(path.join(ROOT, 'Web/frontend/scripts/editor/widget-types.js'), 'utf8');
    assert.match(tmpTypes, /\{ value: 30, label: 'Every 30s' \}/);
    assert.match(tmpTypes, /\{ value: 0, label: 'Off' \}/);
    assert.ok(/per widget/.test(tmpProduct.prose) && /off until/.test(tmpProduct.prose), 'product.md should say the refresh is per widget and off by default');
});
