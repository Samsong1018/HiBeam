import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const SCRIPT = new URL('../.kiro/hooks/scripts/guard-tool-use.mjs', import.meta.url).pathname;

function Run(pCommand)
{
    const tmpRes = spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify({ tool_name: 'execute_bash', tool_input: { command: pCommand } }), encoding: 'utf8' });
    return tmpRes.status;
}

test('every form of git stash is blocked', () =>
{
    for (const tmpCmd of ['git stash', 'git stash -u', 'git stash push -m x', 'git stash pop', 'git stash apply', 'git stash drop', 'git stash list', 'git -C /tmp stash', 'git -c user.name=x stash', 'cd a && git stash --include-untracked'])
    {
        assert.equal(Run(tmpCmd), 2, tmpCmd);
    }
});

test('other git commands still pass', () =>
{
    for (const tmpCmd of ['git status', 'git diff', 'git log --oneline', 'git commit -m "stash notes"', 'git add stash.txt'])
    {
        assert.equal(Run(tmpCmd), 0, tmpCmd);
    }
});
