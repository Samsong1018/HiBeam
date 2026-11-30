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

test('the property-test hook only names files that have property tests', () =>
{
    const tmpHook = JSON.parse(fs.readFileSync(path.join(HOOK_DIR, 'property-test-nudge.json'), 'utf8')).hooks[0];
    const tmpRe = new RegExp(tmpHook.matcher);
    const tmpTests = fs.readdirSync(path.join(ROOT, 'tests')).filter((pF) => /-p\d+-.*\.test\.mjs$/.test(pF));
    for (const [tmpSource, tmpKey] of [['Web/frontend/scripts/editor/generator.js', 'generator-p'], ['Web/frontend/scripts/editor/table-format.js', 'table-format-p']])
    {
        assert.ok(tmpRe.test(tmpSource), tmpSource);
        assert.ok(tmpTests.some((pF) => pF.startsWith(tmpKey)), `no property test for ${tmpSource}`);
    }
    assert.ok(!tmpRe.test('Web/frontend/scripts/editor/model.js'), 'model.js has no tests/*-p*.test.mjs');
});

test('the skeleton hook matches saves under Web/, APP1/ and APP2/ only', () =>
{
    const tmpRe = new RegExp(JSON.parse(fs.readFileSync(path.join(HOOK_DIR, 'skeleton-boundary-on-save.json'), 'utf8')).hooks[0].matcher);
    for (const tmpYes of ['Web/backend/server.js', 'APP1/setup/setup.mjs', 'APP2/dashboard.template.json', 'Web/frontend/pages/edit.html', 'Web/frontend/style/style.css']) assert.ok(tmpRe.test(tmpYes), tmpYes);
    for (const tmpNo of ['tests/x.test.mjs', 'README.md', 'Web/notes.md', 'mcp/hibeam-server.mjs']) assert.ok(!tmpRe.test(tmpNo), tmpNo);
});
