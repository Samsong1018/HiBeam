// Shared helper for the steering-accuracy tests (spec: steering-accuracy).
// It turns each .kiro/steering/*.md file into a list of claims (paths, npm scripts, hooks, MCP tools,
// identifiers, # references) and knows how to look each one up in the repo. The tests turn every claim
// into one test, so a failing line names the exact claim that drifted.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STEER_DIR = path.join(ROOT, '.kiro', 'steering');

// One line per file, so a scratch-copy mutation of any steering file is seen as reaching these tests.
export const STEERING_PATHS = [
    path.join(STEER_DIR, 'backend.md'),
    path.join(STEER_DIR, 'frontend.md'),
    path.join(STEER_DIR, 'mcp.md'),
    path.join(STEER_DIR, 'product.md'),
    path.join(STEER_DIR, 'security.md'),
    path.join(STEER_DIR, 'structure.md'),
    path.join(STEER_DIR, 'tech.md'),
    path.join(STEER_DIR, 'testing.md'),
];

export function ReadSteering()
{
    return STEERING_PATHS.map((pPath) => ({ name: path.basename(pPath), text: fs.readFileSync(pPath, 'utf8') }));
}

export const FILE_EXTENSIONS = ['js', 'mjs', 'json', 'md', 'html', 'css', 'sql', 'sh', 'yml'];
const SKIP_DIRS = new Set(['node_modules', '.git', '.playwright-mcp']);

// Every file and folder in the repo, relative to the root, with forward slashes.
export function ListTree(pRoot = ROOT)
{
    const tmpOut = [];
    const tmpWalk = (pDir) =>
    {
        for (const tmpEntry of fs.readdirSync(path.join(pRoot, pDir), { withFileTypes: true }))
        {
            if (SKIP_DIRS.has(tmpEntry.name)) continue;
            const tmpRel = pDir ? `${pDir}/${tmpEntry.name}` : tmpEntry.name;
            tmpOut.push(tmpRel);
            if (tmpEntry.isDirectory()) tmpWalk(tmpRel);
        }
    };
    tmpWalk('');
    return tmpOut;
}

// ---- path matching ----

const PATH_CHARS = /^[\w@.\-/]+$/;

// Is this backticked token a repo path? Placeholders and globs are not paths.
export function LooksLikePath(pToken)
{
    if (!PATH_CHARS.test(pToken)) return false;
    if (pToken === '.env' || pToken === '.env.example') return false;
    if (pToken.endsWith('/')) return pToken.length > 1;
    const tmpExt = pToken.includes('.') ? pToken.split('.').pop() : '';
    if (!FILE_EXTENSIONS.includes(tmpExt)) return false;
    return !pToken.startsWith('.');
}

// A path that starts with a top-level repo name is checked from the root. Any other path
// (`lib/envelope.js`, `source-connector.js`) must match the end of some path in the tree.
export function PathExists(pPath, pTree, pTopLevel)
{
    const tmpClean = pPath.replace(/\/$/, '');
    if (!tmpClean) return false;
    const tmpFirst = tmpClean.split('/')[0];
    if (tmpClean.includes('/') && pTopLevel.has(tmpFirst)) return pTree.includes(tmpClean);
    if (pTopLevel.has(tmpClean)) return true;
    return pTree.some((pT) => pT === tmpClean || pT.endsWith(`/${tmpClean}`));
}

// ---- claim extraction ----

export function SplitFrontMatter(pText)
{
    const tmpMatch = /^---\n([\s\S]*?)\n---\n/.exec(pText);
    if (!tmpMatch) return { front: '', body: pText };
    return { front: tmpMatch[1], body: pText.slice(tmpMatch[0].length) };
}

export function ParseFrontMatter(pFront)
{
    const tmpOut = {};
    for (const tmpLine of pFront.split('\n'))
    {
        const tmpM = /^(\w+):\s*(.*)$/.exec(tmpLine);
        if (!tmpM) continue;
        const tmpRaw = tmpM[2].trim();
        tmpOut[tmpM[1]] = tmpRaw.startsWith('[') ? JSON.parse(tmpRaw) : tmpRaw.replace(/^"|"$/g, '');
    }
    return tmpOut;
}

// Fenced blocks without a language are the tree listings; others are code samples.
function SplitFences(pBody)
{
    const tmpBlocks = [];
    const tmpProse = pBody.replace(/```([a-z]*)\n([\s\S]*?)```/g, (pAll, pLang, pCode) =>
    {
        tmpBlocks.push({ lang: pLang, code: pCode });
        return '\n';
    });
    return { prose: tmpProse, blocks: tmpBlocks };
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

// Tokens in backticks that are identifiers worth looking up: they have a capital, an underscore,
// a dot or a trailing (). Plain lower-case words (sum, zod) are skipped on purpose.
function IdentifierOf(pToken)
{
    const tmpStripped = pToken.replace(/\(\)$/, '');
    if (!/^\.?[A-Za-z_][\w.]*$/.test(tmpStripped)) return null;
    if (tmpStripped.length < 3) return null;
    const tmpInteresting = /[A-Z_]/.test(tmpStripped) || tmpStripped.includes('.') || pToken.endsWith('()');
    return tmpInteresting ? tmpStripped : null;
}

// Naming examples in backend.md, not real identifiers.
export const NAMING_EXAMPLES = new Set(['_name', 'tmpName', 'pName', 'libName']);

export function ExtractClaims(pName, pText)
{
    const { front, body } = SplitFrontMatter(pText);
    const { prose, blocks } = SplitFences(body);
    const tmpClaims = [];
    const tmpAdd = (pKind, pValue, pExtra = {}) => tmpClaims.push({ kind: pKind, value: pValue, file: pName, ...pExtra });

    for (const tmpM of body.matchAll(/#\[\[file:([^\]]+)\]\]/g)) tmpAdd('path', tmpM[1]);

    for (const tmpM of prose.matchAll(/`([^`\n]+)`/g))
    {
        const tmpTok = tmpM[1].trim();
        if (tmpTok.startsWith('npm '))
        {
            for (const tmpN of tmpTok.matchAll(/npm (?:run )?([\w:-]+)/g)) tmpAdd('npm', tmpN[1]);
            continue;
        }
        if (/^#\w+$/.test(tmpTok)) { tmpAdd('ref', tmpTok.slice(1)); continue; }
        const tmpCss = /^(--[a-z-]+c)(\d)…c(\d)$/.exec(tmpTok);
        if (tmpCss)
        {
            for (let tmpI = Number(tmpCss[2]); tmpI <= Number(tmpCss[3]); tmpI += 1) tmpAdd('css', `${tmpCss[1]}${tmpI}`);
            continue;
        }
        if (/^--[a-z][\w-]*$/.test(tmpTok)) { tmpAdd('css', tmpTok); continue; }
        if (/^[a-z]+(_[a-z]+)+$/.test(tmpTok)) { tmpAdd('tool', tmpTok); continue; }
        if (/^[a-z]+(_[a-z]+)*_\*$/.test(tmpTok)) { tmpAdd('toolglob', tmpTok.slice(0, -1)); continue; }
        if (LooksLikePath(tmpTok)) { tmpAdd('path', tmpTok); continue; }
        const tmpId = IdentifierOf(tmpTok);
        if (tmpId && !NAMING_EXAMPLES.has(tmpId)) tmpAdd('ident', tmpId);
    }

    for (const tmpM of prose.matchAll(/`([\w-]+)` hook\b/g)) tmpAdd('hook', tmpM[1]);
    for (const tmpM of prose.matchAll(/`([\w-]+)` agent\b/g)) tmpAdd('agent', tmpM[1]);
    for (const tmpM of prose.matchAll(/\b(One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve) tools that only read \(([^)]*)\)/g))
    {
        const tmpNames = [...tmpM[2].matchAll(/`([a-z_]+)`/g)].map((pN) => pN[1]);
        tmpAdd('readonlyList', tmpNames.join(','), { count: NUMBER_WORDS[tmpM[1].toLowerCase()], names: tmpNames });
    }

    for (const tmpBlock of blocks.filter((pB) => pB.lang === ''))
    {
        for (const tmpLine of tmpBlock.code.split('\n'))
        {
            if (!tmpLine.trim()) continue;
            const tmpCols = /^(\S+)\s{2,}(.*)$/.exec(tmpLine);
            if (!tmpCols) continue;
            const tmpRowPath = tmpCols[1];
            const tmpDesc = tmpCols[2];
            if (!LooksLikePath(tmpRowPath)) continue;
            tmpAdd('path', tmpRowPath, { block: 'tree' });
            const tmpDir = tmpRowPath.endsWith('/') ? tmpRowPath.replace(/\/$/, '') : path.posix.dirname(tmpRowPath);
            // file names and folders named in the description must exist under the row's folder
            for (const tmpF of tmpDesc.matchAll(/(?<![\w.<>*-])([\w-]+\.(?:js|mjs|json|md|html|css|sql))\b/g)) tmpAdd('under', tmpF[1], { dir: tmpDir });
            for (const tmpF of tmpDesc.matchAll(/(?<![\w./])((?:[\w-]+\/)+)(?=[\s,;)]|$)/g)) tmpAdd('under', tmpF[1], { dir: tmpDir });
            if (tmpRowPath.endsWith('/'))
            {
                for (const tmpItem of MemberItems(tmpDesc)) tmpAdd('member', tmpItem, { dir: tmpDir });
            }
        }
    }
    return { claims: tmpClaims, front: ParseFrontMatter(front), blocks, prose };
}

// The members a tree row names for its folder: a leading comma list, or the list in parentheses.
export function MemberItems(pDesc)
{
    const tmpItems = [];
    const tmpParen = /\(([^)]*)\)/.exec(pDesc);
    const tmpLead = pDesc.split(/[;(]/)[0];
    const tmpSources = [];
    if (/^[a-z][a-z-]*(, [a-z][a-z-]*)+/.test(tmpLead)) tmpSources.push(tmpLead);
    if (tmpParen && /^[a-z][a-z-]*(, [a-z][a-z-]*)+/.test(tmpParen[1]) && !/\.[a-z]/.test(tmpParen[1])) tmpSources.push(tmpParen[1]);
    for (const tmpSrc of tmpSources)
    {
        for (const tmpPart of tmpSrc.split(','))
        {
            const tmpWord = tmpPart.trim().replace(/ parsers$/, '').replace(/ \(.*$/, '');
            if (/^[a-z][a-z-]*$/.test(tmpWord)) tmpItems.push(tmpWord);
        }
    }
    return tmpItems;
}

// A member name is a file (<name>.<ext>) or a folder directly under the row's folder.
export function MemberExists(pDir, pName, pTree)
{
    return FILE_EXTENSIONS.some((pExt) => pTree.includes(`${pDir}/${pName}.${pExt}`)) || pTree.includes(`${pDir}/${pName}`);
}

export function UnderExists(pDir, pValue, pTree)
{
    const tmpClean = pValue.replace(/\/$/, '');
    return pTree.some((pT) => pT === `${pDir}/${tmpClean}` || pT.startsWith(`${pDir}/${tmpClean}/`)
        || (pT.startsWith(`${pDir}/`) && pT.endsWith(`/${tmpClean}`)));
}

// ---- repo facts ----

export function PackageScripts()
{
    return Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts);
}

export function HookFileNames()
{
    return fs.readdirSync(path.join(ROOT, '.kiro', 'hooks')).filter((pF) => pF.endsWith('.json')).map((pF) => pF.replace(/\.json$/, ''));
}

export function McpToolNames()
{
    const tmpText = fs.readFileSync(path.join(ROOT, 'mcp', 'hibeam-server.mjs'), 'utf8');
    return [...tmpText.matchAll(/_server\.tool\(\s*\n?\s*'([a-z_]+)'/g)].map((pM) => pM[1]);
}

export function AutoApproveList()
{
    const tmpDoc = JSON.parse(fs.readFileSync(path.join(ROOT, '.kiro', 'settings', 'mcp.json'), 'utf8'));
    return tmpDoc.mcpServers.hibeam.autoApprove;
}

// The text of every source file the steering can name an identifier from.
export function CodeCorpus()
{
    const tmpDirs = ['Web', 'mcp', 'sdk', 'tools', 'APP1', 'APP2', '.kiro/hooks', 'power-hibeam'];
    const tmpParts = [];
    const tmpWalk = (pDir) =>
    {
        for (const tmpEntry of fs.readdirSync(path.join(ROOT, pDir), { withFileTypes: true }))
        {
            if (SKIP_DIRS.has(tmpEntry.name)) continue;
            const tmpRel = `${pDir}/${tmpEntry.name}`;
            if (tmpEntry.isDirectory()) tmpWalk(tmpRel);
            else if (/\.(m?js|html|css|json)$/.test(tmpEntry.name)) tmpParts.push(fs.readFileSync(path.join(ROOT, tmpRel), 'utf8'));
        }
    };
    for (const tmpDir of tmpDirs) tmpWalk(tmpDir);
    return tmpParts.join('\n');
}

export function TopLevelNames(pTree)
{
    return new Set(pTree.filter((pT) => !pT.includes('/')));
}

// ---- code style checks used by the naming test ----

const BLOCK_START = /^\s*(\}\s*)?(async\s+)?(function\b.*|if\b.*|else\b.*|for\b.*|while\b.*|try|catch\b.*|finally|switch\b.*|do)\{\s*$|=>\s*\{\s*$/;

// A K&R line: a function or block opens with { at the end of a line that has other code on it.
export function IsKnrLine(pLine)
{
    if (/^\s*(\/\/|\*|\/\*)/.test(pLine)) return false;
    return BLOCK_START.test(pLine);
}

export function IsPascalCase(pName)
{
    return /^[A-Z][A-Za-z0-9]*$/.test(pName);
}

export function StripComments(pText)
{
    return pText.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((pL) => pL.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
}

// Function declarations at column 0, and their plain (non-destructured) parameter names.
export function FunctionDeclarations(pText)
{
    const tmpOut = [];
    for (const tmpM of pText.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/gm))
    {
        const tmpRaw = tmpM[2];
        const tmpDestructured = /[{[]/.test(tmpRaw);
        const tmpParams = tmpDestructured ? [] : tmpRaw.split(',').map((pP) => pP.trim().replace(/\s*=.*$/, '')).filter(Boolean);
        tmpOut.push({ name: tmpM[1], params: tmpParams });
    }
    return tmpOut;
}

// Indented const/let with a lower-case plain name that is not tmp/lib/_ prefixed.
export function BadLocals(pText)
{
    const tmpBad = [];
    for (const tmpM of pText.matchAll(/^[ \t]+(?:const|let)\s+([a-z][A-Za-z0-9]*)\s*=/gm))
    {
        if (!/^(tmp[A-Z]|lib[A-Z])/.test(tmpM[1])) tmpBad.push(tmpM[1]);
    }
    return tmpBad;
}
