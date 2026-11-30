#!/usr/bin/env node
// ============================================================
// HiBeam MCP Server
// Exposes HiBeam dashboards and sources as MCP tools so any
// MCP-compatible AI agent (Kiro, etc.) can query and manage them.
//
// Transport: stdio (Kiro launches this as a subprocess, see
// .kiro/settings/mcp.json)
//
// Config (env vars, read from the launching environment, then mcp/.env
// next to this file, then ~/.config/hibeam/mcp.env; earlier ones win):
//   HIBEAM_BASE_URL   Base URL of the HiBeam server. Defaults to
//                     http://localhost:8000 here; the bundled Kiro power
//                     defaults to the public site, https://hibeam.somab.dev
//   HIBEAM_USERNAME   Username or email to log in with
//   HIBEAM_PASSWORD   Password to log in with
//
// With no username and password set, the server starts a throwaway demo
// account instead (POST /api/demo: 24 hours, seeded with the showcase
// boards), so the tools work straight after installing.
//
// The server logs in on the first tool call and re-auths on 401, so it
// starts fine even when HiBeam isn't running yet.
// ============================================================

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { generateDashboard, explainSection } from '../Web/frontend/scripts/editor/generator.js';
import { lintDashboard } from '../Web/frontend/scripts/editor/lint.js';
import { newDashboard } from '../Web/frontend/scripts/editor/model.js';
import { ScreenshotBoard } from './screenshot.mjs';

// quiet: dotenv logs to stdout otherwise, which would corrupt the MCP stdio stream
dotenv.config({
    path: [
        path.join(path.dirname(fileURLToPath(import.meta.url)), '.env'),
        path.join(os.homedir(), '.config', 'hibeam', 'mcp.env'),
    ],
    quiet: true,
});

// ------------------------------------------------------------
// Config
// ------------------------------------------------------------

// The power bundle (tools/build-power.mjs) defines __HIBEAM_DEFAULT_URL__ as the public site
const DEFAULT_BASE_URL = typeof __HIBEAM_DEFAULT_URL__ === 'string' ? __HIBEAM_DEFAULT_URL__ : 'http://localhost:8000';
const _baseUrl = (process.env.HIBEAM_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
const _username = process.env.HIBEAM_USERNAME || '';
const _password = process.env.HIBEAM_PASSWORD || '';
const _useDemo = !_username || !_password;

if (_useDemo)
{
    process.stderr.write(
        '[hibeam-mcp] No HIBEAM_USERNAME/HIBEAM_PASSWORD set, so tools will use a 24-hour demo account.\n'
        + '             To use your own account, set them in the environment or in ~/.config/hibeam/mcp.env.\n'
    );
}

// ------------------------------------------------------------
// Session management
// ------------------------------------------------------------

let _sessionCookie = null;

function SessionCookieFrom(pRes)
{
    const tmpSetCookie = pRes.headers.get('set-cookie') || '';
    const tmpMatch = tmpSetCookie.match(/(?:^|,\s*)sid=([^;,]+)/i);
    return tmpMatch ? `sid=${tmpMatch[1]}` : null;
}

// No account configured: start a throwaway demo account (seeded with the showcase boards).
// When it expires the next call gets a 401 and this runs again with a fresh one.
async function StartDemo()
{
    const tmpRes = await fetch(`${_baseUrl}/api/demo`, { method: 'POST' });
    if (!tmpRes.ok)
    {
        const tmpBody = await tmpRes.text().catch(() => '');
        throw new Error(
            `No HiBeam account is set and a demo account could not be started (${tmpRes.status}): ${tmpBody}\n`
            + 'Set HIBEAM_USERNAME and HIBEAM_PASSWORD (environment or ~/.config/hibeam/mcp.env) to use your own account.'
        );
    }
    _sessionCookie = SessionCookieFrom(tmpRes);
    if (!_sessionCookie) throw new Error('HiBeam started a demo account but returned no session cookie.');
    process.stderr.write(`[hibeam-mcp] Using a 24-hour demo account on ${_baseUrl}\n`);
}

async function Login()
{
    if (_useDemo) return StartDemo();

    const tmpRes = await fetch(`${_baseUrl}/api/auth/login`,
    {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: _username, password: _password }),
    });

    if (!tmpRes.ok)
    {
        const tmpBody = await tmpRes.text().catch(() => '');
        throw new Error(`HiBeam login failed (${tmpRes.status}): ${tmpBody}`);
    }

    _sessionCookie = SessionCookieFrom(tmpRes);
    if (!_sessionCookie)
    {
        throw new Error('HiBeam login succeeded but no session cookie was returned.');
    }
    process.stderr.write(`[hibeam-mcp] Logged in as ${_username}\n`);
}

// Wraps a fetch call, automatically re-logging in on 401.
async function ApiGet(pPath)
{
    if (!_sessionCookie) await Login();

    let tmpRes = await fetch(`${_baseUrl}${pPath}`,
    {
        headers: { Cookie: _sessionCookie },
    });

    if (tmpRes.status === 401)
    {
        await Login();
        tmpRes = await fetch(`${_baseUrl}${pPath}`,
        {
            headers: { Cookie: _sessionCookie },
        });
    }

    return ParseApiResponse(tmpRes, pPath);
}

async function ApiPost(pPath, pBody)
{
    if (!_sessionCookie) await Login();

    let tmpRes = await fetch(`${_baseUrl}${pPath}`,
    {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: _sessionCookie },
        body: JSON.stringify(pBody),
    });

    if (tmpRes.status === 401)
    {
        await Login();
        tmpRes = await fetch(`${_baseUrl}${pPath}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: _sessionCookie },
            body: JSON.stringify(pBody),
        });
    }

    return ParseApiResponse(tmpRes, pPath);
}

async function ApiDelete(pPath)
{
    if (!_sessionCookie) await Login();

    let tmpRes = await fetch(`${_baseUrl}${pPath}`,
    {
        method: 'DELETE',
        headers: { Cookie: _sessionCookie },
    });

    if (tmpRes.status === 401)
    {
        await Login();
        tmpRes = await fetch(`${_baseUrl}${pPath}`,
        {
            method: 'DELETE',
            headers: { Cookie: _sessionCookie },
        });
    }

    return ParseApiResponse(tmpRes, pPath);
}

async function ApiPatch(pPath, pBody)
{
    if (!_sessionCookie) await Login();

    let tmpRes = await fetch(`${_baseUrl}${pPath}`,
    {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: _sessionCookie },
        body: JSON.stringify(pBody),
    });

    if (tmpRes.status === 401)
    {
        await Login();
        tmpRes = await fetch(`${_baseUrl}${pPath}`,
        {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: _sessionCookie },
            body: JSON.stringify(pBody),
        });
    }

    return ParseApiResponse(tmpRes, pPath);
}

// Sends a raw body (e.g. file bytes) with any method, re-logging in on 401.
async function ApiSend(pMethod, pPath, pBody, pContentType)
{
    if (!_sessionCookie) await Login();

    const tmpSend = () => fetch(`${_baseUrl}${pPath}`,
    {
        method: pMethod,
        headers: { 'Content-Type': pContentType, Cookie: _sessionCookie },
        body: pBody,
    });

    let tmpRes = await tmpSend();
    if (tmpRes.status === 401)
    {
        await Login();
        tmpRes = await tmpSend();
    }

    return ParseApiResponse(tmpRes, pPath);
}

async function ParseApiResponse(pRes, pPath)
{
    let tmpBody;
    try { tmpBody = await pRes.json(); }
    catch { throw new Error(`${pPath} returned non-JSON (status ${pRes.status})`); }

    if (!pRes.ok || tmpBody.success === false)
    {
        throw new Error(tmpBody.error || `Request to ${pPath} failed with status ${pRes.status}`);
    }

    return tmpBody.data;
}

// Public route — no auth needed.
async function ApiGetPublic(pPath)
{
    const tmpRes = await fetch(`${_baseUrl}${pPath}`);
    return ParseApiResponse(tmpRes, pPath);
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

function TextResult(pText)
{
    return { content: [{ type: 'text', text: String(pText) }] };
}

function JsonResult(pValue)
{
    return TextResult(JSON.stringify(pValue, null, 2));
}

function ErrorResult(pErr)
{
    return { content: [{ type: 'text', text: `Error: ${pErr.message || String(pErr)}` }], isError: true };
}

// Summarise a dashboard definition into a readable string without dumping the full JSON.
function SummariseDashboard(pDash)
{
    const tmpDef = pDash.definition || {};
    const tmpWidgets = Array.isArray(tmpDef.widgets) ? tmpDef.widgets : [];
    const tmpWidgetSummary = tmpWidgets.length === 0
        ? 'no widgets'
        : tmpWidgets.map((pW) => `${pW.type}${pW.config?.title ? ` "${pW.config.title}"` : ''}`).join(', ');

    return [
        `ID:       ${pDash.id}`,
        `Name:     ${tmpDef.name || '(unnamed)'}`,
        `Widgets:  ${tmpWidgets.length} — ${tmpWidgetSummary}`,
        `Public:   ${pDash.public ? 'yes' : 'no'}`,
        `Updated:  ${pDash.updatedAt || 'unknown'}`,
    ].join('\n');
}

function SummariseSource(pSrc)
{
    return `${pSrc.id}  [${pSrc.type}]  ${pSrc.name}`;
}

// ------------------------------------------------------------
// MCP server + tools
// ------------------------------------------------------------

const _server = new McpServer(
{
    name: 'hibeam',
    version: '1.0.0',
});

// ---- Dashboards ----

_server.tool(
    'list_dashboards',
    'List all dashboards belonging to the logged-in HiBeam user. Returns id, name, and last-updated time for each.',
    {},
    async () =>
    {
        try
        {
            const tmpDashboards = await ApiGet('/api/dashboards');
            if (!tmpDashboards.length) return TextResult('No dashboards found.');
            const tmpLines = tmpDashboards.map((pD) =>
                `${pD.id}  ${pD.name || '(unnamed)'}  (updated ${pD.updatedAt || 'unknown'})`
            );
            return TextResult(`${tmpDashboards.length} dashboard(s):\n\n${tmpLines.join('\n')}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'get_dashboard',
    'Get the full details of a single dashboard: its name, widget list, and sharing status. Use list_dashboards first to find the id.',
    { id: z.string().describe('The dashboard id, e.g. dash_abc123') },
    async ({ id }) =>
    {
        try
        {
            const tmpDash = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}`);
            return TextResult(SummariseDashboard(tmpDash));
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'get_dashboard_data',
    'Fetch the current live data for every widget on a dashboard. Returns the rows each widget is bound to, keyed by widget id. Use this to see what values a dashboard is actually showing right now.',
    { id: z.string().describe('The dashboard id, e.g. dash_abc123') },
    async ({ id }) =>
    {
        try
        {
            const tmpData = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}/data`);
            return JsonResult(tmpData);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'lint_dashboard',
    'Check a dashboard against the correct-numbers rules, using the rows it shows. Reports (as text and JSON) a KPI or chart that '
    + 'adds up an id, status code or rate, adds up a balance over time, a pie with too many slices, a field that is not in the rows, '
    + 'quietAfter without quietField, overlapping widgets, and a line drawn right to left. Run it after screenshot_dashboard and fix '
    + 'every error with update_dashboard. Read-only: it changes nothing.',
    { id: z.string().describe('The dashboard id, e.g. dash_abc123') },
    async ({ id }) =>
    {
        try
        {
            const tmpDash = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}`);
            const tmpData = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}/data`);
            const tmpDef = tmpDash.definition || {};
            // The data comes back per widget, from the widget's first binding; key it by that source.
            const tmpRowsBySource = {};
            for (const tmpWidget of Array.isArray(tmpDef.widgets) ? tmpDef.widgets : [])
            {
                const tmpBindings = tmpWidget && tmpWidget.config && Array.isArray(tmpWidget.config.bindings) ? tmpWidget.config.bindings : [];
                const tmpFirst = tmpBindings.find((pBind) => pBind && typeof pBind.sourceId === 'string' && pBind.sourceId !== '');
                if (tmpFirst && tmpData && Array.isArray(tmpData[tmpWidget.id])) tmpRowsBySource[tmpFirst.sourceId] = tmpData[tmpWidget.id];
            }
            const tmpFindings = lintDashboard(tmpDef, tmpRowsBySource);
            const tmpErrors = tmpFindings.filter((pF) => pF.severity === 'error').length;
            const tmpLines = tmpFindings.map((pF) => `- [${pF.severity}] ${pF.widgetId}: ${pF.message}`);
            const tmpHead = tmpFindings.length === 0
                ? 'No problems found.'
                : `${tmpErrors} error(s), ${tmpFindings.length - tmpErrors} warning(s):\n${tmpLines.join('\n')}`;
            return TextResult(`${tmpHead}\n\n${JSON.stringify(tmpFindings, null, 2)}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'get_public_dashboard_data',
    'Fetch the current live data for a public dashboard without needing to be logged in. Use this when you only have a share link and no account access.',
    { id: z.string().describe('The dashboard id from the public share URL, e.g. dash_abc123') },
    async ({ id }) =>
    {
        try
        {
            const tmpData = await ApiGetPublic(`/api/public/dashboards/${encodeURIComponent(id)}/data`);
            return JsonResult(tmpData);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'set_dashboard_visibility',
    'Make a dashboard public (anyone with the link can view it) or private (only the owner).',
    {
        id: z.string().describe('The dashboard id'),
        public: z.boolean().describe('true to make it public, false to make it private'),
    },
    async ({ id, public: tmpPublic }) =>
    {
        try
        {
            await ApiPatch(`/api/dashboards/${encodeURIComponent(id)}/visibility`, { public: tmpPublic });
            return TextResult(`Dashboard ${id} is now ${tmpPublic ? 'public' : 'private'}.`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'delete_dashboard',
    'Permanently delete a dashboard. This cannot be undone.',
    { id: z.string().describe('The dashboard id to delete') },
    async ({ id }) =>
    {
        try
        {
            await ApiDelete(`/api/dashboards/${encodeURIComponent(id)}`);
            return TextResult(`Dashboard ${id} deleted.`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Sources ----

_server.tool(
    'list_sources',
    'List all data sources configured by the logged-in user. Returns each source\'s id, type (rest, json, sql, scrape, logs, excel, csv, prometheus), and name.',
    {},
    async () =>
    {
        try
        {
            const tmpSources = await ApiGet('/api/sources');
            if (!tmpSources.length) return TextResult('No sources configured.');
            const tmpLines = tmpSources.map(SummariseSource);
            return TextResult(`${tmpSources.length} source(s):\n\n${tmpLines.join('\n')}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'preview_source',
    'Fetch a live sample of rows from a data source. Returns up to 100 rows so you can see what shape the data is in.',
    { id: z.string().describe('The source id') },
    async ({ id }) =>
    {
        try
        {
            const tmpRows = await ApiGet(`/api/sources/${encodeURIComponent(id)}/preview`);
            return JsonResult(tmpRows);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Writes: sources ----

const SOURCE_TYPES = ['rest', 'json', 'sql', 'scrape', 'logs', 'excel', 'csv', 'prometheus'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

_server.tool(
    'create_source',
    'Create a data source. config is the connection settings for the type: '
    + 'rest/json { url, token?, path? }, logs { url, format: json|nginx|apache|syslog, token? }, '
    + 'scrape { url, selector }, sql { connection: "mysql://user:pass@host:3306/db", query }, excel { sheet? } '
    + '(then call upload_source_file), csv { url, token? } (a CSV link such as a Google Sheets '
    + '"Publish to web" CSV URL; up to 3 redirects are followed), prometheus { url: Prometheus base URL, '
    + 'query: PromQL, range?: instant|1h|6h|24h (default instant), token? } (range queries return one row per '
    + 'timestamp with an ISO time column and one column per series). '
    + 'URLs must be publicly reachable; private and loopback addresses are refused. '
    + 'Returns the new source id.',
    {
        name: z.string().min(1).max(100).describe('Display name for the source'),
        type: z.enum(SOURCE_TYPES).describe('Source type'),
        config: z.record(z.string(), z.string()).describe('Connection settings for the type (see description)'),
    },
    async ({ name, type, config }) =>
    {
        try
        {
            const tmpCreated = await ApiPost('/api/sources', { name, type, key: JSON.stringify(config) });
            return TextResult(`Created source ${tmpCreated.id} [${type}] ${name}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'upload_source_file',
    'Upload a local .csv or .xlsx file (max 5 MB) to an excel source.',
    {
        id: z.string().describe('The excel source id'),
        file_path: z.string().describe('Absolute path to the .csv or .xlsx file'),
    },
    async ({ id, file_path: tmpFilePath }) =>
    {
        try
        {
            const tmpExt = path.extname(tmpFilePath).toLowerCase();
            if (tmpExt !== '.csv' && tmpExt !== '.xlsx') throw new Error('Only .csv and .xlsx files can be uploaded');
            const tmpStat = await fs.stat(tmpFilePath);
            if (tmpStat.size > MAX_UPLOAD_BYTES) throw new Error('File is larger than 5 MB');
            const tmpBytes = await fs.readFile(tmpFilePath);
            const tmpResult = await ApiSend('PUT', `/api/sources/${encodeURIComponent(id)}/file`, tmpBytes, 'application/octet-stream');
            return TextResult(`Uploaded ${tmpResult.bytes} bytes to ${id}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'test_source',
    'Test a source connection. Returns ok, or failed with a reason.',
    { id: z.string().describe('The source id') },
    async ({ id }) =>
    {
        try
        {
            const tmpResult = await ApiPost(`/api/sources/${encodeURIComponent(id)}/test`, {});
            return TextResult(tmpResult.status === 'ok' ? `Source ${id}: ok` : `Source ${id}: failed (${tmpResult.reason})`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'delete_source',
    'Permanently delete a data source. Dashboards bound to it will show an error for those widgets.',
    { id: z.string().describe('The source id to delete') },
    async ({ id }) =>
    {
        try
        {
            await ApiDelete(`/api/sources/${encodeURIComponent(id)}`);
            return TextResult(`Source ${id} deleted.`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Writes: dashboards ----

const _bindingSchema = z.object({
    sourceId: z.string(),
    xField: z.string().optional(),
    yField: z.string().optional(),
    agg: z.enum(['sum', 'avg', 'min', 'max', 'count', 'last']).optional(),
    as: z.enum(['bar', 'line']).optional()
        .describe('Bar charts with 2+ series only: draw this series as bars (default) or as a line over the bars, e.g. budget as a line vs actual as bars. Ignored when horizontal.'),
});

const _widgetSchema = z.object({
    id: z.string().describe('Unique widget id, letters/digits/_/- e.g. w_cpu'),
    type: z.enum(['line', 'bar', 'pie', 'kpi', 'gauge', 'status', 'table', 'text', 'label']),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    w: z.number().int().min(1),
    h: z.number().int().min(1),
    config: z.object({ bindings: z.array(_bindingSchema).max(6).optional() }).passthrough()
        .describe('Widget settings. Common: title, color (c1-c6), refresh (0|30|60|300|900 seconds). '
            + 'line/bar/pie: bindings [{sourceId,xField,yField,agg}]; line: smooth, fill, legend; bar: horizontal, stacked, sort (none|desc|asc), topN (0=all), per-binding as (bar|line) for combo charts; '
            + 'line/bar: zeroBased (default true), prefix, suffix, compact (60000 -> 60k), bucket (none|minute|hour|day|week|month: group a timestamp x field by time, empty periods show as gaps); pie: donut, topN (0=all, rest folded into Other); '
            + 'line: thresholds [{value,label (<=24 chars),tone (warn|danger|ok)}] max 3, dashed reference lines; '
            + 'kpi: bindings [{sourceId,yField,agg}], prefix, suffix, decimals, sparkline (trend line under the number); table: bindings [{sourceId}], columns [], limit; '
            + 'gauge (half-donut toward a limit, e.g. CPU %, disk %, budget spent): bindings [{sourceId,yField,agg}] (use agg last for levels), min (default 0), max (default 100), prefix, suffix, decimals, warnAt, alertAt, higherIs (bad|good); '
            + 'status (uptime strip, a row per service with its last N checks coloured up/down): bindings [{sourceId,xField: service name column,yField: status column}], slots (15|30|60|90, default 30), timeField (time column to order checks by, "" = row order); '
            + 'text: body, fontSize (sm|md|lg); label: text, size (sm|md|lg), align, muted'),
});

const _definitionShape = {
    name: z.string().min(1).max(120).describe('Dashboard name'),
    columns: z.union([z.literal(24), z.literal(48), z.literal(72), z.literal(96)]).optional()
        .describe('Grid columns, default 48. Widget x/w are in these units; h is in rows.'),
    show_grid: z.boolean().optional().describe('Show grid lines in the editor, default true'),
    widgets: z.array(_widgetSchema).max(200).describe('Widgets on the grid'),
    theme: z.enum(['kiroween']).optional().describe('Board theme. "kiroween" shows the board in the Kiroween palette for every viewer; omit to follow each viewer\'s own light/dark setting'),
    branding: z.object({
        enabled: z.boolean().describe('Show the public link without HiBeam chrome'),
        title: z.string().min(1).max(80).optional().describe('Page title; the board name when omitted'),
        logoUrl: z.string().max(65536).optional().describe('Logo and favicon: an https:// URL or a PNG/JPEG/WebP/GIF base64 data: URI'),
    }).strict().optional().describe('Branded public view. When enabled and the board is public, visitors see it without the HiBeam header, footer or buttons. The server validates the logo.'),
};

function BuildDefinition({ name, columns, show_grid: tmpShowGrid, widgets, theme, branding })
{
    const tmpDef = { name, grid: { columns: columns || 48, showGrid: tmpShowGrid !== false }, widgets };
    if (theme) tmpDef.theme = theme;
    if (branding) tmpDef.branding = branding;
    return tmpDef;
}

_server.tool(
    'create_dashboard',
    'Create a dashboard from a full definition. Bind widgets to sources you own (use list_sources / preview_source '
    + 'to find ids and field names). Returns the new dashboard id.',
    _definitionShape,
    async (pArgs) =>
    {
        try
        {
            const tmpDash = await ApiPost('/api/dashboards', BuildDefinition(pArgs));
            return TextResult(`Created dashboard\n\n${SummariseDashboard(tmpDash)}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'update_dashboard',
    'Replace a dashboard\'s whole definition (name, grid and every widget). Use get_dashboard_definition first to edit an existing one.',
    { id: z.string().describe('The dashboard id'), ..._definitionShape },
    async ({ id, ...pRest }) =>
    {
        try
        {
            const tmpDash = await ApiPatch(`/api/dashboards/${encodeURIComponent(id)}`, BuildDefinition(pRest));
            return TextResult(`Updated dashboard\n\n${SummariseDashboard(tmpDash)}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

_server.tool(
    'get_dashboard_definition',
    'Get the raw JSON definition of a dashboard (grid and every widget with its config), for editing with update_dashboard.',
    { id: z.string().describe('The dashboard id') },
    async ({ id }) =>
    {
        try
        {
            const tmpDash = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}`);
            return JsonResult(tmpDash.definition);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Generate ----

let _idCounter = 0;
function MakeWidgetId(pPrefix = 'w')
{
    _idCounter += 1;
    return `${pPrefix}_g${Date.now().toString(36)}${_idCounter}`;
}

_server.tool(
    'generate_dashboard',
    'Draft a dashboard from sources with HiBeam\'s rule-based generator, the same one behind the editor\'s Generate button. '
    + 'It reads each source\'s preview rows, works out what every field is (timestamp, rate, level, flow, category, id) and lays out '
    + 'a heading, KPIs, charts and a table per source. Returns the definition plus one reason per field, so you can check the '
    + 'choices before saving. With create=true it also saves the board and returns its id; otherwise nothing is written.',
    {
        source_ids: z.array(z.string()).min(1).max(10).describe('Sources to build from, in the order their sections should appear'),
        name: z.string().min(1).max(120).describe('Dashboard name'),
        columns: z.union([z.literal(24), z.literal(48), z.literal(72), z.literal(96)]).optional().describe('Grid columns, default 48'),
        create: z.boolean().optional().describe('Save the draft as a new dashboard (default false: preview only)'),
    },
    async ({ source_ids: tmpIds, name, columns, create }) =>
    {
        try
        {
            const tmpSources = await ApiGet('/api/sources');
            const tmpById = new Map(tmpSources.map((pS) => [pS.id, pS]));
            const tmpMissing = tmpIds.filter((pId) => !tmpById.has(pId));
            if (tmpMissing.length) throw new Error(`Unknown source id(s): ${tmpMissing.join(', ')}. Use list_sources.`);

            const tmpInputs = [];
            for (const tmpId of tmpIds)
            {
                const tmpRows = await ApiGet(`/api/sources/${encodeURIComponent(tmpId)}/preview`);
                tmpInputs.push({ source: tmpById.get(tmpId), rows: Array.isArray(tmpRows) ? tmpRows : [] });
            }

            const tmpBase = { ...newDashboard(), name, grid: { columns: columns || 48, showGrid: true } };
            const { dashboard: tmpDraft, error: tmpError } = generateDashboard(tmpBase, tmpInputs, { mode: 'replace', makeId: MakeWidgetId });
            if (tmpError) throw new Error(`Generator refused: ${tmpError}`);
            const tmpWhy = tmpInputs.map(({ source, rows }) => explainSection(source, rows));

            if (!create) return JsonResult({ definition: tmpDraft, reasons: tmpWhy });
            const tmpSaved = await ApiPost('/api/dashboards', tmpDraft);
            return TextResult(`Created dashboard\n\n${SummariseDashboard(tmpSaved)}\n\nWhy it looks like this:\n${JSON.stringify(tmpWhy, null, 2)}`);
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Screenshot ----

_server.tool(
    'screenshot_dashboard',
    'Render a dashboard the way a person sees it and return a PNG. Opens the board\'s /view page in headless Chromium '
    + 'with this session, lets the HiBeam client fetch live data and draw every widget, then captures the board. '
    + 'Use it after create_dashboard, generate_dashboard or update_dashboard to check the result: overlapping labels, '
    + 'a pie with too many slices, a KPI that sums a rate, widgets showing errors. Then fix with update_dashboard and '
    + 'screenshot again. Widgets in an error or empty state are also listed as text.',
    {
        id: z.string().describe('The dashboard id'),
        viewport: z.enum(['desktop', 'mobile']).optional().describe('desktop = 1440px wide (default), mobile = 375px'),
        color_scheme: z.enum(['light', 'dark']).optional().describe('Viewer colour scheme (default light). A board with theme "kiroween" ignores this.'),
        scale: z.union([z.literal(1), z.literal(2)]).optional().describe('Pixel density, default 1. 2 is sharper but a much larger image.'),
    },
    async ({ id, viewport, color_scheme: tmpColorScheme, scale }) =>
    {
        try
        {
            // confirms the board exists and refreshes the session before the browser uses it
            const tmpDash = await ApiGet(`/api/dashboards/${encodeURIComponent(id)}`);
            const { png, notes } = await ScreenshotBoard({ baseUrl: _baseUrl, cookie: _sessionCookie, id, viewport, colorScheme: tmpColorScheme, scale });
            const tmpWidgets = tmpDash.definition?.widgets?.length ?? 0;
            const tmpText = [
                `${tmpDash.definition?.name || id} · ${tmpWidgets} widget${tmpWidgets === 1 ? '' : 's'} · ${viewport || 'desktop'}`,
                notes.length ? `Problems:\n- ${notes.join('\n- ')}` : 'Every widget rendered without an error or empty state.',
            ].join('\n\n');
            return {
                content: [
                    { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
                    { type: 'text', text: tmpText },
                ],
            };
        }
        catch (pErr) { return ErrorResult(pErr); }
    }
);

// ---- Server info ----

_server.tool(
    'hibeam_status',
    'Check whether the HiBeam server is reachable, and show the base URL and which account the tools use.',
    {},
    async () =>
    {
        try
        {
            // The root redirects to home.html — a 200 or 302 both mean the server is up.
            const tmpRes = await fetch(`${_baseUrl}/`, { redirect: 'manual' });
            const tmpAccount = _useDemo
                ? 'Account: a 24-hour demo account (no HIBEAM_USERNAME/HIBEAM_PASSWORD set). Boards made here are deleted when it expires.'
                : `Account: ${_username}`;
            return TextResult(`HiBeam is reachable at ${_baseUrl} (HTTP ${tmpRes.status})\n${tmpAccount}`);
        }
        catch (pErr)
        {
            return ErrorResult(new Error(`Cannot reach HiBeam at ${_baseUrl}: ${pErr.message}`));
        }
    }
);

// ------------------------------------------------------------
// Start
// ------------------------------------------------------------

// No login here: each API call logs in lazily, so a backend that is down
// at launch doesn't stop the MCP server from connecting.
const _transport = new StdioServerTransport();
await _server.connect(_transport);
