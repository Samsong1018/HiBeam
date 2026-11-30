#!/usr/bin/env node
// ============================================================
// SEED LOCAL: fills a fresh local HiBeam (docker compose) with the two showcase boards.
//
//   node tools/seed-local.mjs
//
// 1. Creates the "showcase" account if it is missing (the signup API).
// 2. Monthly Money Report: uploads APP2/John_Doe_finance.xlsx and builds the board from
//    APP2/dashboard.template.json (APP2's own import code).
// 3. Homelab Ops: three push sources (metrics, history, services) and the board from
//    APP1/dashboard.template.json. The access-log widgets are left without a source, because the
//    access log is not a push dataset.
// 4. Makes both boards public, so the login page's demo button has something to copy.
// 5. Writes each push source's id and token where the agent containers read them. Tokens are
//    never printed.
//
// Safe to run again: what already exists is kept. Talks to HiBeam only through its REST API.
//
// Environment (all optional):
//   HIBEAM_BASE_URL   where the seed reaches HiBeam        (default http://localhost:8000)
//   PUBLIC_URL        the address printed at the end       (default HIBEAM_BASE_URL)
//   SEED_USERNAME     account to fill                      (default showcase; compose sets DEMO_SEED_USER to match)
//   SEED_PASSWORD     its password                         (default: generated once, kept in SEED_PRIVATE_DIR)
//   SEED_PRIVATE_DIR  seed-only files                      (default ./.seed-private)
//   SEED_PUSH_DIR     push ids and tokens for the agents   (default ./.seed-push)
// ============================================================

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CreateClient } from '../sdk/hibeam-client.mjs';
import { SOURCES, FillTemplate } from '../APP1/setup/plan.mjs';
import { RunImport } from '../APP2/import/monthly-import.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const HOMELAB_TEMPLATE = path.join(ROOT, 'APP1/dashboard.template.json');
const WORKBOOK = path.join(ROOT, 'APP2/John_Doe_finance.xlsx');

export const HOMELAB_BOARD = 'Homelab Ops';
export const MONEY_BOARD = 'Monthly Money Report';
export const MONEY_SOURCE_PREFIX = 'Money · ';
// The datasets APP1's agent can push, in the order they are created. The access log is not one.
export const PUSH_DATASETS = Object.freeze(['metrics', 'history', 'services']);
// Template placeholders with no source in a local run.
export const UNBOUND = Object.freeze(['logs']);

// ------------------------------------------------------------
// The plan (pure): what exists already -> what to do
// ------------------------------------------------------------

/**
 * @param {{ sources: {id:string,name:string,type:string}[], dashboards: {id:string,name:string}[],
 *           pushFiles: Record<string, {id:string|null, token:string|null}> }} pState
 * @returns {{ push: Record<string, {action:'create'|'rotate'|'keep', id:string|null}>,
 *             money: {action:'build'|'skip', id:string|null, staleSourceIds:string[]},
 *             homelab: {action:'build'|'skip', id:string|null} }}
 */
export function PlanSeed(pState)
{
    const tmpSources = Array.isArray(pState.sources) ? pState.sources : [];
    const tmpBoards = Array.isArray(pState.dashboards) ? pState.dashboards : [];
    const tmpFiles = pState.pushFiles || {};

    const tmpPush = {};
    for (const tmpKey of PUSH_DATASETS)
    {
        const tmpFound = tmpSources.find((pS) => pS.type === 'push' && pS.name === SOURCES[tmpKey].name);
        const tmpFile = tmpFiles[tmpKey] || { id: null, token: null };
        if (!tmpFound) tmpPush[tmpKey] = { action: 'create', id: null };
        // a token is shown once, so a source whose token we no longer hold gets a new one
        else if (tmpFile.id === tmpFound.id && tmpFile.token) tmpPush[tmpKey] = { action: 'keep', id: tmpFound.id };
        else tmpPush[tmpKey] = { action: 'rotate', id: tmpFound.id };
    }

    const tmpMoney = tmpBoards.find((pD) => pD.name === MONEY_BOARD);
    const tmpHomelab = tmpBoards.find((pD) => pD.name === HOMELAB_BOARD);
    return {
        push: tmpPush,
        money: tmpMoney
            ? { action: 'skip', id: tmpMoney.id, staleSourceIds: [] }
            // a failed earlier run can leave Excel sources with no board; clear them so they don't pile up
            : { action: 'build', id: null, staleSourceIds: tmpSources.filter((pS) => pS.name.startsWith(MONEY_SOURCE_PREFIX)).map((pS) => pS.id) },
        homelab: tmpHomelab ? { action: 'skip', id: tmpHomelab.id } : { action: 'build', id: null },
    };
}

/**
 * The Homelab Ops definition from the template text. Bindings that point at an unbound
 * placeholder are dropped, and the widgets that lost one are reported by title.
 * @param {string} pTemplateText
 * @param {Record<string,string>} pIds  placeholder -> source id, for the bound ones
 * @returns {{ definition: object, emptyWidgets: string[] }}
 */
export function BuildHomelabDefinition(pTemplateText, pIds)
{
    const tmpRaw = JSON.parse(pTemplateText);
    const tmpMarkers = UNBOUND.map((pKey) => `{{${pKey}}}`);
    const tmpEmpty = [];
    for (const tmpWidget of tmpRaw.widgets || [])
    {
        const tmpBindings = tmpWidget?.config?.bindings;
        if (!Array.isArray(tmpBindings)) continue;
        const tmpKept = tmpBindings.filter((pB) => !tmpMarkers.includes(pB?.sourceId));
        if (tmpKept.length === tmpBindings.length) continue;
        tmpWidget.config.bindings = tmpKept;
        tmpEmpty.push(tmpWidget.config.title || tmpWidget.id);
    }
    // FillTemplate still throws on a placeholder that has no source, so nothing else is left half-bound
    return { definition: FillTemplate(JSON.stringify(tmpRaw), pIds), emptyWidgets: tmpEmpty };
}

// ------------------------------------------------------------
// Doing it
// ------------------------------------------------------------

// Creates, rotates or keeps each push source and records its id and token in pStore.
async function EnsurePushSources(pClient, pPlan, pStore, Log)
{
    const tmpIds = {};
    for (const tmpKey of PUSH_DATASETS)
    {
        const tmpStep = pPlan.push[tmpKey];
        tmpIds[tmpKey] = tmpStep.id;
        if (tmpStep.action === 'keep')
        {
            Log(`  kept ${SOURCES[tmpKey].name}`);
            continue;
        }
        let tmpMade;
        if (tmpStep.action === 'create')
        {
            tmpMade = await pClient.post('/api/sources', { name: SOURCES[tmpKey].name, type: 'push' });
            tmpIds[tmpKey] = tmpMade.id;
        }
        else
        {
            tmpMade = await pClient.post(`/api/sources/${encodeURIComponent(tmpStep.id)}/token`);
        }
        await pStore.write(`${tmpKey}.id`, tmpIds[tmpKey]);
        await pStore.write(`${tmpKey}.token`, tmpMade.token);
        Log(`  ${tmpStep.action === 'create' ? 'created' : 'new token for'} ${SOURCES[tmpKey].name}`);
    }
    return tmpIds;
}

/**
 * The whole seed, against any client with the SDK's get/post/patch/del shape.
 * @param {object} pDeps
 * @param {object} pDeps.client            HiBeam REST client, already able to log in
 * @param {{ read: (name:string)=>Promise<string|null>, write: (name:string, text:string)=>Promise<void> }} pDeps.pushStore
 * @param {string} pDeps.homelabTemplate   text of APP1/dashboard.template.json
 * @param {(client:object)=>Promise<{dashboardId:string}>} pDeps.buildMoney  builds the money board
 * @param {string} pDeps.publicUrl         what to print at the end
 * @param {(text:string)=>void} [pDeps.log]
 * @returns {Promise<{ plan: object, homelabId: string, moneyId: string, emptyWidgets: string[] }>}
 */
export async function RunSeed(pDeps)
{
    const Log = pDeps.log || (() => {});
    const tmpClient = pDeps.client;

    const tmpPushFiles = {};
    for (const tmpKey of PUSH_DATASETS)
    {
        tmpPushFiles[tmpKey] = { id: await pDeps.pushStore.read(`${tmpKey}.id`), token: await pDeps.pushStore.read(`${tmpKey}.token`) };
    }
    const tmpPlan = PlanSeed({
        sources: await tmpClient.get('/api/sources'),
        dashboards: await tmpClient.get('/api/dashboards'),
        pushFiles: tmpPushFiles,
    });

    Log('Homelab push sources…');
    const tmpPushIds = await EnsurePushSources(tmpClient, tmpPlan, pDeps.pushStore, Log);

    let tmpHomelabId = tmpPlan.homelab.id;
    let tmpEmpty = [];
    if (tmpPlan.homelab.action === 'build')
    {
        const tmpBuilt = BuildHomelabDefinition(pDeps.homelabTemplate, tmpPushIds);
        tmpHomelabId = (await tmpClient.post('/api/dashboards', tmpBuilt.definition)).id;
        tmpEmpty = tmpBuilt.emptyWidgets;
        Log(`Built ${HOMELAB_BOARD}.`);
        Log(`  Left without a source (the access log isn't a push dataset): ${tmpEmpty.join(', ') || 'none'}.`);
    }
    else
    {
        Log(`${HOMELAB_BOARD} already exists, left as it is.`);
        const tmpMadeNew = PUSH_DATASETS.some((pKey) => tmpPlan.push[pKey].action === 'create');
        if (tmpMadeNew) Log(`  ! A push source was recreated, but the existing board still points at the old one. Delete "${HOMELAB_BOARD}" and run the seed again.`);
    }

    let tmpMoneyId = tmpPlan.money.id;
    if (tmpPlan.money.action === 'build')
    {
        for (const tmpId of tmpPlan.money.staleSourceIds) await tmpClient.del(`/api/sources/${encodeURIComponent(tmpId)}`);
        Log(`Building ${MONEY_BOARD} from the workbook…`);
        tmpMoneyId = (await pDeps.buildMoney(tmpClient)).dashboardId;
    }
    else
    {
        Log(`${MONEY_BOARD} already exists, left as it is.`);
    }

    // the demo button copies public boards only; the list doesn't say which ones are public, so set both every time
    for (const tmpId of [tmpMoneyId, tmpHomelabId])
    {
        await tmpClient.patch(`/api/dashboards/${encodeURIComponent(tmpId)}/visibility`, { public: true });
    }
    Log('Both boards are public.');
    return { plan: tmpPlan, homelabId: tmpHomelabId, moneyId: tmpMoneyId, emptyWidgets: tmpEmpty };
}

// Creates the account when it is missing. 409 means it is already there.
export async function EnsureAccount(pBaseUrl, pCreds, pFetch = globalThis.fetch)
{
    const tmpRes = await pFetch(`${pBaseUrl}/api/auth/signup`,
    {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: pCreds.username, email: pCreds.email, displayName: pCreds.displayName, password: pCreds.password }),
    });
    if (tmpRes.status === 201) return 'created';
    if (tmpRes.status === 409) return 'exists';
    throw new Error(`Signup failed (HTTP ${tmpRes.status}). Is HiBeam up at ${pBaseUrl}?`);
}

// The money import prints "Board: <client base URL>/...", and inside Docker that is the container-internal
// address. This returns a log function that shows the public address on that line instead.
export function PublicBoardLog(pLog, pClientBase, pPublicUrl)
{
    const tmpPrefix = `Board: ${pClientBase.replace(/\/$/, '')}/`;
    return (pText) => pLog(typeof pText === 'string' && pText.startsWith(tmpPrefix)
        ? `Board: ${pPublicUrl.replace(/\/$/, '')}/${pText.slice(tmpPrefix.length)}`
        : pText);
}

// ------------------------------------------------------------
// Files and the command line
// ------------------------------------------------------------

function FileStore(pDir, pMode)
{
    return {
        read: async (pName) =>
        {
            try { return (await fs.readFile(path.join(pDir, pName), 'utf8')).trim() || null; }
            catch { return null; }
        },
        write: async (pName, pText) =>
        {
            await fs.mkdir(pDir, { recursive: true });
            await fs.writeFile(path.join(pDir, pName), `${pText}\n`, { mode: pMode });
        },
    };
}

async function Main()
{
    const tmpEnv = process.env;
    const tmpBase = (tmpEnv.HIBEAM_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');
    const tmpPublic = (tmpEnv.PUBLIC_URL || tmpBase).replace(/\/$/, '');
    const tmpUsername = (tmpEnv.SEED_USERNAME || 'showcase').trim().toLowerCase();
    const tmpPrivate = FileStore(path.resolve(tmpEnv.SEED_PRIVATE_DIR || '.seed-private'), 0o600);
    // the agents read these; 0644 so a different container user can too (the volume is local to this stack)
    const tmpPush = FileStore(path.resolve(tmpEnv.SEED_PUSH_DIR || '.seed-push'), 0o644);

    let tmpPassword = (tmpEnv.SEED_PASSWORD || '').trim() || await tmpPrivate.read('showcase.password');
    if (!tmpPassword)
    {
        tmpPassword = crypto.randomBytes(18).toString('base64url');
        await tmpPrivate.write('showcase.password', tmpPassword);
    }

    const tmpState = await EnsureAccount(tmpBase, {
        username: tmpUsername,
        email: `${tmpUsername}@hibeam.local`,
        displayName: 'HiBeam Showcase',
        password: tmpPassword,
    });
    process.stdout.write(`Account "${tmpUsername}" ${tmpState === 'created' ? 'created' : 'already exists'}.\n`);

    const tmpClient = CreateClient({ HIBEAM_BASE_URL: tmpBase, HIBEAM_USERNAME: tmpUsername, HIBEAM_PASSWORD: tmpPassword });
    try { await tmpClient.session(); }
    catch (pErr)
    {
        throw new Error(`${pErr.message}. If "${tmpUsername}" was made by something else, set SEED_PASSWORD, or start clean with "docker compose down -v".`);
    }

    const tmpResult = await RunSeed({
        client: tmpClient,
        pushStore: tmpPush,
        homelabTemplate: await fs.readFile(HOMELAB_TEMPLATE, 'utf8'),
        buildMoney: async (pClient) =>
        {
            const tmpStateDir = path.resolve(tmpEnv.SEED_PRIVATE_DIR || '.seed-private');
            await fs.mkdir(tmpStateDir, { recursive: true });
            const tmpRun = await RunImport([WORKBOOK, '--setup', '--state', path.join(tmpStateDir, 'money-state.json')],
                { createClient: () => pClient, log: PublicBoardLog((pText) => process.stdout.write(`  ${pText}\n`), tmpBase, tmpPublic), hints: false });
            return { dashboardId: tmpRun.state.dashboardId };
        },
        publicUrl: tmpPublic,
        log: (pText) => process.stdout.write(`${pText}\n`),
    });

    process.stdout.write('\nReady. Open:\n');
    process.stdout.write(`  ${tmpPublic}/login                              (has the demo button)\n`);
    process.stdout.write(`  ${tmpPublic}/view/${encodeURIComponent(tmpResult.moneyId)}    Monthly Money Report\n`);
    process.stdout.write(`  ${tmpPublic}/view/${encodeURIComponent(tmpResult.homelabId)}   Homelab Ops (fills in as the agents push)\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
{
    Main().catch((pErr) =>
    {
        process.stderr.write(`Seed failed: ${pErr.message}\n`);
        process.exitCode = 1;
    });
}
