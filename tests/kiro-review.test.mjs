// tools/kiro-review.mjs: argument parsing and the missing kiro-cli path. The real CLI is never called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ParseArgs, StripFrontMatter, BuildPrompt, BuildCliArgs, Run, DEFAULT_RANGE } from '../tools/kiro-review.mjs';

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

const READ = () => '---\nname: x\n---\n\nYou review things.\n';

test('ParseArgs maps each reviewer name to its agent file', () =>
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

test('the prompt carries the instructions and range, the front matter is dropped', () =>
{
    assert.equal(StripFrontMatter(READ()), 'You review things.');
    const tmpPrompt = BuildPrompt('You review things.', 'HEAD~3..HEAD');
    assert.match(tmpPrompt, /You review things\./);
    assert.match(tmpPrompt, /HEAD~3\.\.HEAD/);
    assert.ok(!tmpPrompt.includes('name: x'));
});

test('kiro-cli runs headless with read-only trust', () =>
{
    const tmpArgs = BuildCliArgs('p');
    assert.deepEqual(tmpArgs.slice(0, 3), ['chat', '--v3', '--no-interactive']);
    const tmpTrust = tmpArgs.find((pA) => pA.startsWith('--trust-tools='));
    assert.ok(tmpTrust);
    assert.ok(!/write|shell|execute|bash|\*/.test(tmpTrust), tmpTrust);
    assert.ok(!tmpArgs.includes('--trust-all-tools') && !tmpArgs.includes('-a'));
});

test('a missing kiro-cli gives a clear message and a non-zero exit', async () =>
{
    const tmpErr = Sink();
    const tmpSpawn = FakeSpawn((pChild) => pChild.emit('error', Object.assign(new Error('spawn kiro-cli ENOENT'), { code: 'ENOENT' })));
    const tmpCode = await Run(['security'], { spawn: tmpSpawn, readFile: READ, stdout: Sink(), stderr: tmpErr, root: '/r' });
    assert.equal(tmpCode, 1);
    assert.match(tmpErr.text, /kiro-cli is not installed/);
    assert.equal(tmpSpawn.calls[0].cmd, 'kiro-cli');
});

test('bad arguments exit 2 without starting kiro-cli', async () =>
{
    const tmpSpawn = FakeSpawn(() => {});
    const tmpErr = Sink();
    assert.equal(await Run(['bogus'], { spawn: tmpSpawn, readFile: READ, stdout: Sink(), stderr: tmpErr }), 2);
    assert.equal(tmpSpawn.calls.length, 0);
    assert.match(tmpErr.text, /Usage/);
});

test('output is passed through and the exit code is kiro-cli\'s', async () =>
{
    const tmpOut = Sink();
    const tmpSpawn = FakeSpawn((pChild) => { pChild.stdout.emit('data', 'report\n'); pChild.emit('close', 0); });
    assert.equal(await Run(['frontend', 'HEAD~1..HEAD'], { spawn: tmpSpawn, readFile: READ, stdout: tmpOut, stderr: Sink(), root: '/r' }), 0);
    assert.equal(tmpOut.text, 'report\n');
    assert.match(tmpSpawn.calls[0].args.at(-1), /HEAD~1\.\.HEAD/);

    const tmpFail = FakeSpawn((pChild) => pChild.emit('close', 3));
    assert.equal(await Run(['frontend'], { spawn: tmpFail, readFile: READ, stdout: Sink(), stderr: Sink() }), 3);
});

test('an unreadable agent file exits 2', async () =>
{
    const tmpSpawn = FakeSpawn(() => {});
    const tmpCode = await Run(['security'], { spawn: tmpSpawn, readFile: () => { throw new Error('nope'); }, stdout: Sink(), stderr: Sink() });
    assert.equal(tmpCode, 2);
    assert.equal(tmpSpawn.calls.length, 0);
});
