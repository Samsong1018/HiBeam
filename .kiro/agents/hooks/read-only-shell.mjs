// PreToolUse hook for the custom agents in .kiro/agents/ (wired in each agent's front matter).
// The agents' permission rules allow only read commands, but kiro-cli matches a rule against
// the command with its redirections stripped, so `git log > x.txt` passes a `git log *` allow
// rule and writes a file. This hook blocks shell redirection to a file and git's --output flag.
// Exit 2 blocks the call (stderr is shown to the agent); exit 0 lets it run.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// `=>` and `->` are code in a grep pattern, `2>&1` and `>&2` only join streams.
export function WritesFile(pCommand)
{
    const tmpRest = pCommand.replace(/=>|->|\d*>&\d+/g, '');
    return tmpRest.includes('>') || /(^|\s)--output(=|\s|$)/.test(tmpRest);
}

function Collect(pNode, pOut = [], pKey = '')
{
    if (typeof pNode === 'string')
    {
        if (/^(command|cmd|script)$/i.test(pKey)) pOut.push(pNode);
    }
    else if (Array.isArray(pNode)) pNode.forEach((pV) => Collect(pV, pOut, pKey));
    else if (pNode && typeof pNode === 'object') Object.entries(pNode).forEach(([pK, pV]) => Collect(pV, pOut, pK));
    return pOut;
}

export function Check(pRaw)
{
    let tmpPayload;
    try { tmpPayload = JSON.parse(pRaw); }
    catch { return null; }
    return Collect(tmpPayload).find((pC) => WritesFile(pC)) ?? null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    let tmpRaw = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (pChunk) => { tmpRaw += pChunk; });
    process.stdin.on('end', () =>
    {
        const tmpHit = Check(tmpRaw);
        if (tmpHit === null) process.exit(0);
        process.stderr.write(`Blocked: \`${tmpHit.slice(0, 120)}\` writes a file. This agent is read-only in the shell; print to stdout instead.\n`);
        process.exit(2);
    });
}
