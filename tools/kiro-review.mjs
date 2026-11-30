// Runs one of the repo's custom review agents headlessly over a git range and prints its report.
//   node tools/kiro-review.mjs <security|frontend|submission> [git range]
// Each reviewer is a kiro-cli agent in .kiro/agents/<name>.md: the front matter holds the tool
// allowlist, the permission rules (read-only shell, no file writes) and the steering resources,
// and the body is the prompt. kiro-cli 3.7.1 runs the .md when a .json of the same name also
// exists; the .json mirrors the front matter so `kiro-cli agent list` and `agent validate`
// see the agent (tests/kiro-review.test.mjs keeps the two in sync). This script only names the
// agent and the range, and passes no --trust flags, so the agent's own rules decide.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const AGENTS = {
    security: 'security-reviewer',
    frontend: 'frontend-reviewer',
    submission: 'submission-checker',
};

export const DEFAULT_RANGE = 'HEAD';

export const USAGE = 'Usage: node tools/kiro-review.mjs <security|frontend|submission> [git range]';

// Returns { agent, file, range } or { error }.
export function ParseArgs(pArgv)
{
    const tmpArgs = pArgv.filter((pA) => pA !== '--');
    if (tmpArgs.length === 0 || tmpArgs.length > 2) return { error: USAGE };
    const [tmpKind, tmpRange] = tmpArgs;
    if (!Object.hasOwn(AGENTS, tmpKind)) return { error: `Unknown reviewer "${tmpKind}". ${USAGE}` };
    if (tmpRange !== undefined && (tmpRange === '' || tmpRange.startsWith('-') || /\s/.test(tmpRange)))
    {
        return { error: `Bad git range "${tmpRange}". ${USAGE}` };
    }
    return { agent: AGENTS[tmpKind], file: `${AGENTS[tmpKind]}.md`, range: tmpRange || DEFAULT_RANGE };
}

export function BuildPrompt(pRange)
{
    return [
        `Review this range: ${pRange}`,
        `Use \`git diff ${pRange}\` and \`git log ${pRange}\` to see it. This is a headless, read-only run: do not edit, create or delete files, and print your report as your final answer.`,
    ].join('\n');
}

export function BuildCliArgs(pAgent, pPrompt)
{
    return ['chat', '--v3', '--no-interactive', '--agent', pAgent, pPrompt];
}

// pDeps lets tests replace the filesystem, spawn and output.
export function Run(pArgv, pDeps = {})
{
    const tmpSpawn = pDeps.spawn || spawn;
    const tmpExists = pDeps.exists || ((pPath) => fs.existsSync(pPath));
    const tmpOut = pDeps.stdout || process.stdout;
    const tmpErr = pDeps.stderr || process.stderr;
    const tmpRoot = pDeps.root || ROOT;

    const tmpParsed = ParseArgs(pArgv);
    if (tmpParsed.error)
    {
        tmpErr.write(`${tmpParsed.error}\n`);
        return Promise.resolve(2);
    }

    const tmpConfig = path.join(tmpRoot, '.kiro', 'agents', tmpParsed.file);
    if (!tmpExists(tmpConfig))
    {
        tmpErr.write(`Cannot find .kiro/agents/${tmpParsed.file}\n`);
        return Promise.resolve(2);
    }

    return new Promise((pResolve) =>
    {
        let tmpChild;
        try
        {
            tmpChild = tmpSpawn('kiro-cli', BuildCliArgs(tmpParsed.agent, BuildPrompt(tmpParsed.range)), { cwd: tmpRoot, stdio: ['ignore', 'pipe', 'inherit'] });
        }
        catch (pErr)
        {
            tmpErr.write(`Could not start kiro-cli: ${pErr.message}\n`);
            pResolve(1);
            return;
        }
        tmpChild.on('error', (pErr) =>
        {
            if (pErr.code === 'ENOENT') tmpErr.write('kiro-cli is not installed or not on PATH. Install it from https://kiro.dev/cli and run `kiro-cli login`, then try again.\n');
            else tmpErr.write(`Could not run kiro-cli: ${pErr.message}\n`);
            pResolve(1);
        });
        if (tmpChild.stdout) tmpChild.stdout.on('data', (pChunk) => tmpOut.write(pChunk));
        tmpChild.on('close', (pCode) => pResolve(pCode ?? 1));
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    Run(process.argv.slice(2)).then((pCode) => { process.exitCode = pCode; });
}
