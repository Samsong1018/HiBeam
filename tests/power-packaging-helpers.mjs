// Test-only helpers for the power-packaging spec. Pure checks over text and lists,
// plus readers for the real packaging files. The readers name each file on a
// readFileSync line so tools/mutation-experiment.mjs links the tests to it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const powerDir = path.join(root, 'power-hibeam');

export const readMcpJson = () => fs.readFileSync(path.join(root, 'power-hibeam/mcp.json'), 'utf8');
export const readPluginJson = () => fs.readFileSync(path.join(root, 'power-hibeam/plugin.json'), 'utf8');
export const readReadme = () => fs.readFileSync(path.join(root, 'power-hibeam/README.md'), 'utf8');
export const readSkill = () => fs.readFileSync(path.join(root, 'power-hibeam/skills/hibeam-boards/SKILL.md'), 'utf8');
export const readBundle = () => fs.readFileSync(path.join(root, 'power-hibeam/server.mjs'), 'utf8');
export const readSourceServer = () => fs.readFileSync(path.join(root, 'mcp/hibeam-server.mjs'), 'utf8');
export const readBuildScript = () => fs.readFileSync(path.join(root, 'tools/build-power.mjs'), 'utf8');

// The test owns these two lists on purpose (Requirement 4.5): a new tool is in neither until
// someone decides if it is read-only. generate_dashboard saves a board when `create` is true,
// and approval is per tool, so it is a write tool.
export const READ_ONLY = [
    'list_sources', 'preview_source', 'test_source', 'list_dashboards', 'get_dashboard',
    'get_dashboard_definition', 'get_dashboard_data', 'get_public_dashboard_data',
    'hibeam_status', 'screenshot_dashboard', 'lint_dashboard',
];
export const WRITE_TOOLS = [
    'create_source', 'upload_source_file', 'delete_source', 'create_dashboard',
    'update_dashboard', 'delete_dashboard', 'set_dashboard_visibility', 'generate_dashboard',
];

// Code-formatted snake_case words in the power text that are not tool names.
export const NON_TOOL_TERMS = [];

export function registeredTools(pText = readSourceServer())
{
    const tmpNames = new Set();
    const tmpRe = /_server\.tool\(\s*'([a-z_]+)'/g;
    let tmpMatch;
    while ((tmpMatch = tmpRe.exec(pText)) !== null)
    {
        tmpNames.add(tmpMatch[1]);
    }
    if (tmpNames.size === 0)
    {
        throw new Error('No _server.tool(...) registration found. Did the registration style change?');
    }
    return [...tmpNames].sort();
}

export function autoApproveOf(pJson)
{
    return pJson.mcpServers.hibeam.autoApprove;
}

export function isSafeAutoApprove(pList)
{
    return pList.every((pName) => READ_ONLY.includes(pName));
}

export function checkAutoApproveShape(pList, pRegistered)
{
    const tmpUnknown = [...new Set(pList.filter((pName) => !pRegistered.includes(pName)))];
    const tmpDuplicates = [...new Set(pList.filter((pName, pIndex) => pList.indexOf(pName) !== pIndex))];
    return { unknown: tmpUnknown, duplicates: tmpDuplicates };
}

export function statedToolCounts(pText)
{
    const tmpRe = /\b(\d+)\s+(?:\[[^\]]*\]\([^)]*\)\s+)?tools\b/g;
    return [...pText.matchAll(tmpRe)].map((pM) => Number(pM[1]));
}

export function statedReadOnlyCounts(pText)
{
    const tmpRe = /\b(\d+)\s+(?:read-only|auto-approved)\b/g;
    return [...pText.matchAll(tmpRe)].map((pM) => Number(pM[1]));
}

export function statedCountOk(pText, pCount)
{
    return statedToolCounts(pText).every((pN) => pN === pCount);
}

export function toolsSection(pText)
{
    const tmpStart = pText.indexOf('\n## Tools');
    if (tmpStart < 0)
    {
        return '';
    }
    const tmpRest = pText.slice(tmpStart + 1);
    const tmpEnd = tmpRest.indexOf('\n## ', 3);
    return tmpEnd < 0 ? tmpRest : tmpRest.slice(0, tmpEnd);
}

// Names that are not mentioned exactly once as `name` in the section.
export function badMentionCounts(pSection, pNames)
{
    return pNames.filter((pName) => pSection.split('`' + pName + '`').length - 1 !== 1);
}

export function toolMentions(pText)
{
    const tmpOut = new Set();
    for (const tmpM of pText.matchAll(/`([^`\n]+)`/g))
    {
        if (/^[a-z]+(_[a-z]+)+$/.test(tmpM[1]) && !NON_TOOL_TERMS.includes(tmpM[1]))
        {
            tmpOut.add(tmpM[1]);
        }
    }
    return [...tmpOut].sort();
}

export function unknownToolMentions(pText, pRegistered)
{
    return toolMentions(pText).filter((pName) => !pRegistered.includes(pName));
}

export function resolvePluginRoot(pArg, pDir)
{
    // split/join, not String.replace: a folder named "$&" must not be read as a replacement pattern
    return pArg.split('${PLUGIN_ROOT}').join(pDir);
}

export function launcherArgOk(pArg)
{
    const tmpSegments = (pS) => pS.split(/[\\/]/);
    if (pArg.startsWith('${PLUGIN_ROOT}/'))
    {
        const tmpRest = pArg.slice('${PLUGIN_ROOT}/'.length);
        return !tmpRest.includes('${PLUGIN_ROOT}') && !/^([\\/]|[A-Za-z]:)/.test(tmpRest) && !tmpSegments(tmpRest).includes('..');
    }
    if (pArg.includes('${PLUGIN_ROOT}'))
    {
        return false;
    }
    if (/^([\\/]|[A-Za-z]:[\\/]|~)/.test(pArg))
    {
        return false;
    }
    return !tmpSegments(pArg).includes('..');
}

const SECRET_SHAPES = [
    ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['bearer-token', /Authorization:\s*Bearer\s+[A-Za-z0-9._~+/-]{8,}/i],
    ['password-assignment', /\b(?:HIBEAM_PASSWORD|password)=(?!your-password\b)[^\s'"`,;&)]+/],
    ['aws-key', /\bAKIA[0-9A-Z]{16}\b/],
    ['github-token', /\bgh[pousr]_[A-Za-z0-9]{36}\b/],
];

// Returns kinds only, never the matched text (Requirement 7.7).
export function scanSecrets(pText)
{
    return SECRET_SHAPES.filter(([, pRe]) => pRe.test(pText)).map(([pKind]) => pKind);
}

// Returns the indexes of the paths found in the text.
export function scanLocalPaths(pText, pPaths)
{
    const tmpOut = [];
    pPaths.forEach((pPath, pIndex) =>
    {
        if (pPath.length > 1 && pText.includes(pPath))
        {
            tmpOut.push(pIndex);
        }
    });
    return tmpOut;
}

export function parseEnv(pText)
{
    const tmpOut = [];
    for (const tmpLine of pText.split(/\r?\n/))
    {
        const tmpM = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(tmpLine);
        if (tmpM && !tmpLine.trim().startsWith('#'))
        {
            const tmpValue = tmpM[2].replace(/^(['"])(.*)\1$/, '$2');
            tmpOut.push([tmpM[1], tmpValue]);
        }
    }
    return tmpOut;
}

// Names of env variables whose value (8 characters or more) occurs in the text.
// pAllowed lists values that are meant to ship, such as the public default URL.
export function scanEnvValues(pText, pEnvText, pAllowed = [])
{
    return parseEnv(pEnvText)
        .filter(([, pValue]) => pValue.length >= 8 && !pAllowed.includes(pValue) && pText.includes(pValue))
        .map(([pKey]) => pKey);
}
