// Feature: steering-accuracy, Property 5: The naming and brace rules in backend.md hold for the backend code they cover
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import {
    ROOT, ReadSteering, ExtractClaims, ListTree, IsKnrLine, IsPascalCase, StripComments, FunctionDeclarations, BadLocals, SplitFrontMatter,
} from './steering-accuracy-claims.mjs';

const TREE = ListTree();
const BACKEND_MD = ReadSteering().find((pF) => pF.name === 'backend.md');

// Code files the front matter of backend.md says it covers: Web/backend/**/*.js and mcp/**/*.mjs.
const COVERED = TREE.filter((pT) => /^Web\/backend\/.*\.js$/.test(pT) || /^mcp\/.*\.mjs$/.test(pT));

// backend.md has a section "Older files" that lists, in backticks, the files written before the rules.
// Names are relative to Web/backend/lib/ or Web/backend/.
export function OlderFiles(pText)
{
    const tmpSection = /^## Older files[^\n]*\n([\s\S]*?)(?=^## |\n#\[\[|$(?![\s\S]))/m.exec(SplitFrontMatter(pText).body);
    if (!tmpSection) return null;
    return [...tmpSection[1].matchAll(/`([\w./-]+\.js)`/g)].map((pM) => pM[1]);
}

function Resolve(pName)
{
    return [`Web/backend/lib/${pName}`, `Web/backend/${pName}`].find((pP) => TREE.includes(pP)) || null;
}

// Code that breaks a rule backend.md states on purpose. Each is reported in
// .kiro/specs/steering-accuracy/results.md; the code was not changed by this spec. A stale entry fails.
const KNOWN_CODE_ISSUES = {
    'Web/backend/lib/page-meta.js': ['braces', 'function-name', 'param', 'local'],
    'Web/backend/lib/repos/demo.js': ['braces', 'function-name', 'param', 'local'],
    'Web/backend/lib/layout-preview.js': ['function-name'],
    'Web/backend/lib/connectors/scrape.js': ['param'],
};

export function Violations(pText)
{
    const tmpCode = StripComments(pText);
    const tmpOut = new Set();
    if (tmpCode.split('\n').some((pL) => IsKnrLine(pL))) tmpOut.add('braces');
    const tmpDecls = FunctionDeclarations(tmpCode);
    if (tmpDecls.some((pD) => !IsPascalCase(pD.name)) || /^const [a-z][A-Za-z0-9]* = (async )?(\(|[a-z]+ =>)/m.test(tmpCode)) tmpOut.add('function-name');
    if (tmpDecls.some((pD) => pD.params.some((pP) => !/^p[A-Z]\w*$/.test(pP)))) tmpOut.add('param');
    if (BadLocals(tmpCode).length > 0) tmpOut.add('local');
    return [...tmpOut].sort();
}

const OLDER = OlderFiles(BACKEND_MD.text);

test('backend.md has an "Older files" section that lists the files the rules do not cover', () =>
{
    assert.ok(OLDER && OLDER.length >= 10, 'no "## Older files" section with a list of backticked .js files');
});

const OLDER_PATHS = [];
for (const tmpName of OLDER || [])
{
    test(`backend.md: older file ${tmpName} exists`, () =>
    {
        const tmpPath = Resolve(tmpName);
        assert.ok(tmpPath, `${tmpName} is listed as an older file but is not in Web/backend/`);
    });
    const tmpPath = Resolve(tmpName);
    if (tmpPath) OLDER_PATHS.push(tmpPath);
}

for (const tmpFile of COVERED.filter((pF) => !OLDER_PATHS.includes(pF)))
{
    const tmpFound = Violations(fs.readFileSync(path.join(ROOT, tmpFile), 'utf8'));
    const tmpKnown = KNOWN_CODE_ISSUES[tmpFile] || [];
    test(`${tmpFile} follows backend.md (braces, function, parameter and local names)`, () =>
    {
        assert.deepEqual(tmpFound.filter((pV) => !tmpKnown.includes(pV)), [], `${tmpFile} breaks a rule backend.md states and is not listed as an older file`);
    });
}

for (const [tmpFile, tmpRules] of Object.entries(KNOWN_CODE_ISSUES))
{
    test(`known code issue still real: ${tmpFile}`, () =>
    {
        assert.ok(TREE.includes(tmpFile), `${tmpFile} is gone, remove it from KNOWN_CODE_ISSUES`);
        assert.ok(!OLDER_PATHS.includes(tmpFile), `${tmpFile} is listed as an older file, remove it from KNOWN_CODE_ISSUES`);
        const tmpFound = Violations(fs.readFileSync(path.join(ROOT, tmpFile), 'utf8'));
        assert.deepEqual(tmpRules.filter((pR) => !tmpFound.includes(pR)), [], `${tmpFile} no longer breaks these rules: remove them from KNOWN_CODE_ISSUES`);
    });
}

for (const tmpFile of OLDER_PATHS)
{
    test(`older file ${tmpFile} really is in the older style`, () =>
    {
        const tmpFound = Violations(fs.readFileSync(path.join(ROOT, tmpFile), 'utf8'));
        assert.ok(tmpFound.length > 0, `${tmpFile} already follows the rules; take it off the older list`);
    });
}

test('backend.md states the naming prefixes the checks above rely on', () =>
{
    for (const tmpWord of ['`tmpName`', '`pName`', 'PascalCase', 'Allman']) assert.ok(BACKEND_MD.text.includes(tmpWord), `backend.md no longer mentions ${tmpWord}`);
});

test('server.js uses the _name and libName prefixes backend.md names for it', () =>
{
    const tmpServer = fs.readFileSync(path.join(ROOT, 'Web', 'backend', 'server.js'), 'utf8');
    assert.ok(/^const lib[A-Z]\w* = require\(/m.test(tmpServer), 'server.js has no libName require');
    assert.ok(/^const _[a-z]\w* = /m.test(tmpServer), 'server.js has no _name global');
    const tmpMcp = fs.readFileSync(path.join(ROOT, 'mcp', 'hibeam-server.mjs'), 'utf8');
    assert.ok(/^(const|let) _[a-z]\w* = /m.test(tmpMcp), 'the MCP server has no _name global');
});

// ---- properties of the style checkers ----
const IDENT = fc.stringMatching(/^[a-z][A-Za-z0-9]{0,10}$/);
// a name that already looks like a p- or tmp- name would pass the 'bad' version of the generated file
const PLAIN = IDENT.filter((pN) => !/^(p[A-Z]|tmp[A-Z]|lib[A-Z])/.test(pN));
const KEYWORD = fc.constantFrom('if', 'for', 'while', 'else if', 'catch', 'switch');

test('property: a block that opens with { at the end of the line is K&R; with { on its own line it is not', () =>
{
    fc.assert(fc.property(KEYWORD, IDENT, fc.nat(6), (pKeyword, pName, pIndent) =>
    {
        const tmpPad = ' '.repeat(pIndent * 2);
        assert.equal(IsKnrLine(`${tmpPad}${pKeyword} (${pName}) {`), true);
        assert.equal(IsKnrLine(`${tmpPad}${pKeyword} (${pName})`), false);
        assert.equal(IsKnrLine(`${tmpPad}{`), false);
        assert.equal(IsKnrLine(`${tmpPad}// ${pKeyword} (${pName}) {`), false);
    }), { numRuns: 200 });
});

test('property: function declarations are K&R when the brace trails and Allman when it does not', () =>
{
    fc.assert(fc.property(IDENT, fc.boolean(), (pName, pAsync) =>
    {
        const tmpHead = `${pAsync ? 'async ' : ''}function ${pName}(pX)`;
        assert.equal(IsKnrLine(`${tmpHead} {`), true);
        assert.equal(IsKnrLine(tmpHead), false);
    }), { numRuns: 200 });
});

test('property: IsPascalCase accepts a capitalised word and rejects the same word starting lower-case or with an underscore', () =>
{
    fc.assert(fc.property(IDENT, (pName) =>
    {
        const tmpPascal = pName[0].toUpperCase() + pName.slice(1);
        assert.equal(IsPascalCase(tmpPascal), true);
        assert.equal(IsPascalCase(pName), false);
        assert.equal(IsPascalCase(`_${tmpPascal}`), false);
    }), { numRuns: 200 });
});

test('property: a generated file with Allman braces, PascalCase functions, pName params and tmp locals has no violations', () =>
{
    fc.assert(fc.property(PLAIN, PLAIN, PLAIN, (pFn, pParam, pLocal) =>
    {
        const tmpFn = pFn[0].toUpperCase() + pFn.slice(1);
        const tmpParam = `p${pParam[0].toUpperCase()}${pParam.slice(1)}`;
        const tmpLocal = `tmp${pLocal[0].toUpperCase()}${pLocal.slice(1)}`;
        const tmpGood = `function ${tmpFn}(${tmpParam})\n{\n  const ${tmpLocal} = ${tmpParam};\n  if (${tmpLocal})\n  {\n    return 1;\n  }\n  return 0;\n}\n`;
        assert.deepEqual(Violations(tmpGood), []);
        const tmpBad = `function ${pFn}(${pParam}) {\n  const ${pLocal} = ${pParam};\n  return ${pLocal};\n}\n`;
        assert.deepEqual(Violations(tmpBad), ['braces', 'function-name', 'local', 'param']);
    }), { numRuns: 200 });
});
