// tools/kiro-review.mjs: argument parsing and the missing kiro-cli path. The real CLI is never called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WritesFile, Check } from '../.kiro/agents/hooks/read-only-shell.mjs';
import { ParseArgs, BuildPrompt, BuildCliArgs, Run, DEFAULT_RANGE, AGENTS } from '../tools/kiro-review.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function Sink()
{
    return { text: '', write(pChunk) { this.text += pChunk; } };
}

function FakeSpawn(pBehaviour)
{
    const tmpCalls = [];
    const tmpFn = (pCmd, pArgs, pOpts) =>
    {
        tmpCalls.push({ cmd: pCmd, args: pArgs, opts: pOpts });
        const tmpChild = new EventEmitter();
        tmpChild.stdout = new EventEmitter();
        setImmediate(() => pBehaviour(tmpChild));
        return tmpChild;
    };
    tmpFn.calls = tmpCalls;
    return tmpFn;
}

const EXISTS = () => true;

test('ParseArgs maps each reviewer name to its agent config', () =>
{
    assert.deepEqual(ParseArgs(['security']), { agent: 'security-reviewer', file: 'security-reviewer.md', range: DEFAULT_RANGE });
    assert.equal(ParseArgs(['frontend', 'HEAD~2..HEAD']).file, 'frontend-reviewer.md');
    assert.equal(ParseArgs(['submission', 'main..HEAD']).file, 'submission-checker.md');
    assert.equal(ParseArgs(['security', 'HEAD~3..HEAD']).range, 'HEAD~3..HEAD');
});

test('ParseArgs rejects missing, unknown and unsafe input', () =>
{
    assert.ok(ParseArgs([]).error);
    assert.ok(ParseArgs(['nope']).error);
    assert.ok(ParseArgs(['__proto__']).error);
    assert.ok(ParseArgs(['security', 'a', 'b']).error);
    assert.ok(ParseArgs(['security', '--output=x']).error);
    assert.ok(ParseArgs(['security', 'HEAD; rm -rf x']).error);
});

test('the prompt carries the range and no agent instructions', () =>
{
    const tmpPrompt = BuildPrompt('HEAD~3..HEAD');
    assert.match(tmpPrompt, /HEAD~3\.\.HEAD/);
    assert.match(tmpPrompt, /read-only/);
});

test('kiro-cli runs headless as the named agent, with no blanket trust', () =>
{
    const tmpArgs = BuildCliArgs('security-reviewer', 'p');
    assert.deepEqual(tmpArgs, ['chat', '--v3', '--no-interactive', '--agent', 'security-reviewer', 'p']);
    assert.ok(!tmpArgs.some((pA) => pA.startsWith('--trust-tools')));
    assert.ok(!tmpArgs.includes('--trust-all-tools') && !tmpArgs.includes('-a'));
});

// The .md front matter is what kiro-cli runs; each value is on one line, JSON-compatible YAML.
function FrontMatter(pName)
{
    const tmpText = fs.readFileSync(path.join(ROOT, '.kiro', 'agents', `${pName}.md`), 'utf8');
    const tmpBlock = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(tmpText);
    assert.ok(tmpBlock, `${pName}.md has no front matter`);
    const tmpOut = {};
    for (const tmpLine of tmpBlock[1].split(/\r?\n/))
    {
        const tmpAt = tmpLine.indexOf(': ');
        const tmpValue = tmpLine.slice(tmpAt + 2);
        try { tmpOut[tmpLine.slice(0, tmpAt)] = JSON.parse(tmpValue); }
        catch { tmpOut[tmpLine.slice(0, tmpAt)] = tmpValue; }
    }
    return tmpOut;
}

function Json(pName)
{
    return JSON.parse(fs.readFileSync(path.join(ROOT, '.kiro', 'agents', `${pName}.json`), 'utf8'));
}

const ALL_AGENTS = { ...AGENTS, pbt: 'pbt-writer' };
const STEERING = { 'security-reviewer': 'security', 'frontend-reviewer': 'frontend', 'submission-checker': 'product', 'pbt-writer': 'testing' };

test('each agent\'s .json mirrors its .md front matter and loads the .md as the prompt', () =>
{
    for (const tmpName of Object.values(ALL_AGENTS))
    {
        const tmpMd = FrontMatter(tmpName);
        const tmpJson = Json(tmpName);
        assert.equal(tmpMd.name, tmpName);
        assert.equal(tmpJson.name, tmpName);
        assert.equal(tmpJson.prompt, `file://./${tmpName}.md`);
        for (const tmpKey of ['description', 'tools', 'resources', 'includeMcpJson', 'permissions', 'hooks']) assert.deepEqual(tmpJson[tmpKey], tmpMd[tmpKey], `${tmpName}: ${tmpKey} differs`);
        assert.deepEqual(tmpMd.resources, [`file://.kiro/steering/${STEERING[tmpName]}.md`]);
        assert.ok(fs.existsSync(path.join(ROOT, '.kiro', 'steering', `${STEERING[tmpName]}.md`)));
        assert.ok(!tmpMd.tools.includes('*') && !tmpMd.tools.includes('@builtin'));
    }
});

test('every agent denies any shell command outside its allowlist', () =>
{
    for (const tmpName of Object.values(ALL_AGENTS))
    {
        const tmpRules = FrontMatter(tmpName).permissions.rules.filter((pR) => pR.capability === 'shell');
        const tmpAllow = tmpRules.find((pR) => pR.effect === 'allow');
        const tmpDeny = tmpRules.find((pR) => pR.effect === 'deny');
        assert.deepEqual(tmpDeny.match, ['*']);
        assert.deepEqual(tmpDeny.exclude, tmpAllow.match);
        for (const tmpCmd of tmpAllow.match) assert.ok(!/^(rm|touch|mv|cp|sh|bash|curl|git (push|commit|reset|checkout|stash|clean|add))\b/.test(tmpCmd), tmpCmd);
    }
});

test('every agent may read the workspace but never a .env file', () =>
{
    for (const tmpName of Object.values(ALL_AGENTS))
    {
        const tmpReads = FrontMatter(tmpName).permissions.rules.filter((pR) => pR.capability === 'fs_read');
        assert.ok(tmpReads.some((pR) => pR.effect === 'allow' && pR.match.join() === './**'), tmpName);
        assert.ok(tmpReads.some((pR) => pR.effect === 'deny' && pR.match.includes('**/.env')), tmpName);
    }
});

test('the reviewers have no write tool and deny every file write', () =>
{
    for (const tmpName of Object.values(AGENTS))
    {
        const tmpMd = FrontMatter(tmpName);
        assert.ok(!tmpMd.tools.includes('write'), tmpName);
        assert.ok(tmpMd.permissions.rules.some((pR) => pR.capability === 'fs_write' && pR.effect === 'deny' && pR.match.join() === '**' && !pR.exclude), tmpName);
    }
});

test('pbt-writer may write only under tests/', () =>
{
    const tmpWrites = FrontMatter('pbt-writer').permissions.rules.filter((pR) => pR.capability === 'fs_write');
    assert.ok(tmpWrites.some((pR) => pR.effect === 'allow' && pR.match.join() === 'tests/**'));
    assert.ok(tmpWrites.some((pR) => pR.effect === 'deny' && pR.match.join() === '**' && pR.exclude?.join() === 'tests/**'));
    assert.equal(tmpWrites.length, 2);
});

test('a missing kiro-cli gives a clear message and a non-zero exit', async () =>
{
    const tmpErr = Sink();
    const tmpSpawn = FakeSpawn((pChild) => pChild.emit('error', Object.assign(new Error('spawn kiro-cli ENOENT'), { code: 'ENOENT' })));
    const tmpCode = await Run(['security'], { spawn: tmpSpawn, exists: EXISTS, stdout: Sink(), stderr: tmpErr, root: '/r' });
    assert.equal(tmpCode, 1);
    assert.match(tmpErr.text, /kiro-cli is not installed/);
    assert.equal(tmpSpawn.calls[0].cmd, 'kiro-cli');
});

test('bad arguments exit 2 without starting kiro-cli', async () =>
{
    const tmpSpawn = FakeSpawn(() => {});
    const tmpErr = Sink();
    assert.equal(await Run(['bogus'], { spawn: tmpSpawn, exists: EXISTS, stdout: Sink(), stderr: tmpErr }), 2);
    assert.equal(tmpSpawn.calls.length, 0);
    assert.match(tmpErr.text, /Usage/);
});

test('output is passed through and the exit code is kiro-cli\'s', async () =>
{
    const tmpOut = Sink();
    const tmpSpawn = FakeSpawn((pChild) => { pChild.stdout.emit('data', 'report\n'); pChild.emit('close', 0); });
    assert.equal(await Run(['frontend', 'HEAD~1..HEAD'], { spawn: tmpSpawn, exists: EXISTS, stdout: tmpOut, stderr: Sink(), root: '/r' }), 0);
    assert.equal(tmpOut.text, 'report\n');
    assert.match(tmpSpawn.calls[0].args.at(-1), /HEAD~1\.\.HEAD/);

    const tmpFail = FakeSpawn((pChild) => pChild.emit('close', 3));
    assert.equal(await Run(['frontend'], { spawn: tmpFail, exists: EXISTS, stdout: Sink(), stderr: Sink() }), 3);
});

test('a missing agent config exits 2', async () =>
{
    const tmpSpawn = FakeSpawn(() => {});
    const tmpCode = await Run(['security'], { spawn: tmpSpawn, exists: () => false, stdout: Sink(), stderr: Sink() });
    assert.equal(tmpCode, 2);
    assert.equal(tmpSpawn.calls.length, 0);
});

test('every agent runs the read-only-shell hook before shell calls', () =>
{
    for (const tmpName of Object.values(ALL_AGENTS))
    {
        const tmpHook = FrontMatter(tmpName).hooks.find((pH) => pH.name === 'read-only-shell');
        assert.ok(tmpHook, tmpName);
        assert.equal(tmpHook.trigger, 'PreToolUse');
        assert.equal(tmpHook.matcher, 'shell');
        assert.equal(tmpHook.action.command, 'node .kiro/agents/hooks/read-only-shell.mjs');
    }
});

test('the read-only-shell hook blocks redirects and --output, and passes reads', () =>
{
    for (const tmpCmd of ['git log > x.txt', 'git log>>x', 'git diff 2> err.txt', 'grep -r a . &> out', 'git diff --output=x.patch', 'git log --output x', 'git status; ls > y'])
    {
        assert.ok(WritesFile(tmpCmd), tmpCmd);
    }
    for (const tmpCmd of ['git diff HEAD~1..HEAD', 'git log -1 2>&1 | head -5', 'grep -n "=>" Web/backend/server.js', 'grep -- "->" x', 'npm test 2>&1 | tail -20', 'echo x >&2'])
    {
        assert.ok(!WritesFile(tmpCmd), tmpCmd);
    }
    assert.equal(Check(JSON.stringify({ tool_input: { command: 'git log > a' } })), 'git log > a');
    assert.equal(Check(JSON.stringify({ tool_input: { command: 'git log' } })), null);
});
