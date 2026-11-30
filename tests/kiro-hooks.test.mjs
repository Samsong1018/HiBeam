// Every .kiro/hooks/*.json has the shape the existing hooks use, and command hooks point at real scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK_DIR = path.join(ROOT, '.kiro', 'hooks');
const TRIGGERS = new Set(['PostFileSave', 'PreToolUse', 'SessionStart', 'PostTaskExec']);
const FILES = fs.readdirSync(HOOK_DIR).filter((pF) => pF.endsWith('.json'));

test('there are hook files to check', () => assert.ok(FILES.length >= 8));

for (const tmpFile of FILES)
{
    test(`${tmpFile} has the fields the other hooks use`, () =>
    {
        const tmpDoc = JSON.parse(fs.readFileSync(path.join(HOOK_DIR, tmpFile), 'utf8'));
        assert.equal(tmpDoc.version, 'v1');
        assert.ok(Array.isArray(tmpDoc.hooks) && tmpDoc.hooks.length > 0);
        for (const tmpHook of tmpDoc.hooks)
        {
            assert.ok(tmpHook.name && tmpHook.description, 'name and description');
            assert.ok(TRIGGERS.has(tmpHook.trigger), `trigger ${tmpHook.trigger}`);
            if (tmpHook.trigger === 'PostFileSave' || tmpHook.trigger === 'PreToolUse')
            {
                assert.equal(typeof tmpHook.matcher, 'string');
                assert.doesNotThrow(() => new RegExp(tmpHook.matcher), 'matcher is a valid regex');
            }
            assert.ok(Number.isInteger(tmpHook.timeout) && tmpHook.timeout > 0, 'timeout in seconds');
            assert.ok(['command', 'agent'].includes(tmpHook.action?.type), 'action.type');
            if (tmpHook.action.type === 'command') assert.ok(tmpHook.action.command, 'command');
            else assert.ok(tmpHook.action.prompt, 'prompt');
        }
    });

    test(`${tmpFile}: script paths in command hooks exist`, () =>
    {
        const tmpDoc = JSON.parse(fs.readFileSync(path.join(HOOK_DIR, tmpFile), 'utf8'));
        for (const tmpHook of tmpDoc.hooks.filter((pH) => pH.action.type === 'command'))
        {
            const tmpPaths = tmpHook.action.command.match(/(?:\.kiro|tools|tests|APP1|APP2|Web)\/[\w./-]+\.(?:m?js|sh)/g) || [];
            for (const tmpPath of tmpPaths) assert.ok(fs.existsSync(path.join(ROOT, tmpPath)), `${tmpPath} is missing`);
        }
    });
}

// A property test covers a file if it imports or requires it by its relative path, or reads it
// with readFileSync and names it in a string by at least its last two path segments.
function PropertyTestsFor(pFile, pTests)
{
    const tmpTail = pFile.split('/').slice(-2).join('/');
    const tmpNamed = (pText) => [`'${tmpTail}'`, `"${tmpTail}"`, `/${tmpTail}'`, `/${tmpTail}"`].some((pS) => pText.includes(pS));
    return pTests.filter((pT) => pT.text.includes(`../${pFile}`) || (pT.text.includes('readFileSync') && tmpNamed(pT.text)));
}

function RepoFiles(pDir)
{
    const tmpOut = [];
    for (const tmpEntry of fs.readdirSync(path.join(ROOT, pDir), { withFileTypes: true }))
    {
        if (tmpEntry.name === 'node_modules' || tmpEntry.name.startsWith('.')) continue;
        const tmpRel = `${pDir}/${tmpEntry.name}`;
        if (tmpEntry.isDirectory()) tmpOut.push(...RepoFiles(tmpRel));
        else tmpOut.push(tmpRel);
    }
    return tmpOut;
}

test('the property-test hook only names files that have property tests', () =>
{
    const tmpHook = JSON.parse(fs.readFileSync(path.join(HOOK_DIR, 'property-test-nudge.json'), 'utf8')).hooks[0];
    const tmpRe = new RegExp(tmpHook.matcher);
    const tmpTests = fs.readdirSync(path.join(ROOT, 'tests'))
        .filter((pF) => /-p\d+-.*\.test\.mjs$/.test(pF))
        .map((pF) => ({ name: pF, text: fs.readFileSync(path.join(ROOT, 'tests', pF), 'utf8') }));
    const tmpMatched = ['Web', 'APP1', 'APP2'].flatMap(RepoFiles).filter((pF) => tmpRe.test(pF));
    for (const tmpSource of tmpMatched)
    {
        assert.ok(PropertyTestsFor(tmpSource, tmpTests).length > 0, `${tmpSource} is in the matcher but no tests/*-p*.test.mjs imports or reads it`);
    }
    // The files the generator, table-format, app2-import, app2-report, push-source,
    // branded-public-view and auth property tests import or read.
    const tmpExpected = [
        'APP1/agent/push.mjs', 'APP2/import/report.mjs',
        'Web/frontend/pages/view.html', 'Web/frontend/scripts/editor/generator.js', 'Web/frontend/scripts/editor/kpi.js',
        'Web/frontend/scripts/editor/table-format.js', 'Web/frontend/scripts/view/branding.js',
        'Web/backend/lib/connectors/push.js', 'Web/backend/lib/crypto-box.js', 'Web/backend/lib/envelope.js', 'Web/backend/lib/limits.js',
        'Web/backend/lib/lockout.js', 'Web/backend/lib/page-meta.js', 'Web/backend/lib/passwords.js', 'Web/backend/lib/session.js',
        'Web/backend/lib/source-connector.js', 'Web/backend/lib/static-allowlist.js', 'Web/backend/lib/tokens.js',
        'Web/backend/lib/validators.js', 'Web/backend/lib/views.js',
    ];
    assert.deepEqual([...tmpMatched].sort(), [...tmpExpected].sort());
    assert.ok(tmpTests.some((pT) => pT.name.startsWith('generator-p')) && tmpTests.some((pT) => pT.name.startsWith('table-format-p')));
    assert.ok(!tmpRe.test('Web/frontend/scripts/editor/model.js'), 'model.js has no tests/*-p*.test.mjs');
});

test('the skeleton hook matches saves under Web/, APP1/ and APP2/ only, by relative or absolute path', () =>
{
    const tmpRe = new RegExp(JSON.parse(fs.readFileSync(path.join(HOOK_DIR, 'skeleton-boundary-on-save.json'), 'utf8')).hooks[0].matcher);
    for (const tmpYes of ['Web/backend/server.js', 'APP1/setup/setup.mjs', 'APP2/dashboard.template.json', 'Web/frontend/pages/edit.html', 'Web/frontend/style/style.css']) assert.ok(tmpRe.test(tmpYes), tmpYes);
    for (const tmpYes of ['Web/backend/server.js', 'APP1/setup/setup.mjs']) assert.ok(tmpRe.test(`${ROOT}/${tmpYes}`), `absolute ${tmpYes}`);
    for (const tmpNo of ['tests/x.test.mjs', 'README.md', 'Web/notes.md', 'mcp/hibeam-server.mjs', `${ROOT}/mcp/hibeam-server.mjs`, `${ROOT}/tests/x.test.mjs`, 'MyWeb/x.js']) assert.ok(!tmpRe.test(tmpNo), tmpNo);
});

test('the property-test hook matches a relative and an absolute path to the same file', () =>
{
    const tmpRe = new RegExp(JSON.parse(fs.readFileSync(path.join(HOOK_DIR, 'property-test-nudge.json'), 'utf8')).hooks[0].matcher);
    for (const tmpYes of ['Web/frontend/scripts/editor/generator.js', 'APP2/import/report.mjs', 'Web/backend/lib/validators.js'])
    {
        assert.ok(tmpRe.test(tmpYes), tmpYes);
        assert.ok(tmpRe.test(`${ROOT}/${tmpYes}`), `absolute ${tmpYes}`);
    }
    for (const tmpNo of ['Web/frontend/scripts/editor/model.js', 'XWeb/backend/lib/validators.js', 'tests/generator.js'])
    {
        assert.ok(!tmpRe.test(tmpNo), tmpNo);
        assert.ok(!tmpRe.test(`${ROOT}/${tmpNo}`), `absolute ${tmpNo}`);
    }
});

test('the two save hooks that must report failures are agent hooks', () =>
{
    for (const tmpFile of ['syntax-check-on-save.json', 'skeleton-boundary-on-save.json'])
    {
        const tmpHook = JSON.parse(fs.readFileSync(path.join(HOOK_DIR, tmpFile), 'utf8')).hooks[0];
        assert.equal(tmpHook.action.type, 'agent', tmpFile);
        assert.match(tmpHook.action.prompt, /fix the cause/, tmpFile);
    }
});
