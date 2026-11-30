// Runs one of the repo's custom review agents headlessly over a git range and prints its report.
//   node tools/kiro-review.mjs <security|frontend|submission> [git range]
// The agent's instructions come from .kiro/agents/<name>.md and are passed in the prompt,
// so there is no second copy to keep in sync. Trust is limited to read tools: nothing here
// lets the run write a file.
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

// Read-only trust. Shell commands the agent needs (git diff, git log, cat) are read commands
// that kiro-cli runs without a trust entry; anything that writes is denied in a headless run.
export const TRUSTED_TOOLS = 'fs_read,grep,glob';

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

// Drops the YAML front matter, which is for the IDE and means nothing in a prompt.
export function StripFrontMatter(pText)
{
    const tmpMatch = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(pText);
    return (tmpMatch ? pText.slice(tmpMatch[0].length) : pText).trim();
}

export function BuildPrompt(pInstructions, pRange)
{
    return [
        pInstructions,
        '',
        '---',
        `Review this range: ${pRange}`,
        `Use \`git diff ${pRange}\` and \`git log ${pRange}\` to see it. This is a headless, read-only run: do not edit, create or delete files, and print your report as your final answer.`,
    ].join('\n');
}

export function BuildCliArgs(pPrompt)
{
    return ['chat', '--v3', '--no-interactive', `--trust-tools=${TRUSTED_TOOLS}`, pPrompt];
}

// pDeps lets tests replace the filesystem, spawn and output.
export function Run(pArgv, pDeps = {})
{
    const tmpSpawn = pDeps.spawn || spawn;
    const tmpRead = pDeps.readFile || ((pPath) => fs.readFileSync(pPath, 'utf8'));
    const tmpOut = pDeps.stdout || process.stdout;
    const tmpErr = pDeps.stderr || process.stderr;
    const tmpRoot = pDeps.root || ROOT;

    const tmpParsed = ParseArgs(pArgv);
    if (tmpParsed.error)
    {
        tmpErr.write(`${tmpParsed.error}\n`);
        return Promise.resolve(2);
    }

    let tmpInstructions;
    try { tmpInstructions = StripFrontMatter(tmpRead(path.join(tmpRoot, '.kiro', 'agents', tmpParsed.file))); }
    catch (pErr)
    {
        tmpErr.write(`Cannot read .kiro/agents/${tmpParsed.file}: ${pErr.message}\n`);
        return Promise.resolve(2);
    }

    return new Promise((pResolve) =>
    {
        let tmpChild;
        try
        {
            tmpChild = tmpSpawn('kiro-cli', BuildCliArgs(BuildPrompt(tmpInstructions, tmpParsed.range)), { cwd: tmpRoot, stdio: ['ignore', 'pipe', 'inherit'] });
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
