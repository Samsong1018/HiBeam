// tools/seed-local.mjs: the seed plan, the Homelab board build and the whole run against a fake client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
    PlanSeed, BuildHomelabDefinition, RunSeed, EnsureAccount,
    PublicBoardLog, PUSH_DATASETS, UNBOUND, HOMELAB_BOARD, MONEY_BOARD,
} from '../tools/seed-local.mjs';
import { SOURCES } from '../APP1/setup/plan.mjs';

const TEMPLATE = await fs.readFile(new URL('../APP1/dashboard.template.json', import.meta.url), 'utf8');

const NAMES = Object.fromEntries(PUSH_DATASETS.map((k) => [k, SOURCES[k].name]));

// ---- a fake HiBeam: just enough of the REST API the seed uses ----
function FakeClient(pInit = {})
{
    const tmpState = { sources: [...(pInit.sources || [])], dashboards: [...(pInit.dashboards || [])], calls: [], visibility: {} };
    let tmpN = 0;
    const tmpClient = {
        state: tmpState,
        get: async (pPath) =>
        {
            tmpState.calls.push(['GET', pPath]);
            if (pPath === '/api/sources') return tmpState.sources.map((s) => ({ id: s.id, name: s.name, type: s.type }));
            if (pPath === '/api/dashboards') return tmpState.dashboards.map((d) => ({ id: d.id, name: d.name }));
            throw new Error(`unexpected GET ${pPath}`);
        },
        post: async (pPath, pBody) =>
        {
            tmpState.calls.push(['POST', pPath]);
            if (pPath === '/api/sources')
            {
                const tmpId = `src_${++tmpN}`;
                tmpState.sources.push({ id: tmpId, name: pBody.name, type: pBody.type });
                return { id: tmpId, token: `tok-${tmpId}` };
            }
            const tmpRotate = pPath.match(/^\/api\/sources\/([^/]+)\/token$/);
            if (tmpRotate) return { token: `rotated-${tmpRotate[1]}` };
            if (pPath === '/api/dashboards')
            {
                const tmpId = `dash_${++tmpN}`;
                tmpState.dashboards.push({ id: tmpId, name: pBody.name, definition: pBody });
                return { id: tmpId };
            }
            throw new Error(`unexpected POST ${pPath}`);
        },
        patch: async (pPath, pBody) =>
        {
            tmpState.calls.push(['PATCH', pPath]);
            const tmpMatch = pPath.match(/^\/api\/dashboards\/([^/]+)\/visibility$/);
            assert.ok(tmpMatch, `unexpected PATCH ${pPath}`);
            tmpState.visibility[tmpMatch[1]] = pBody.public;
            return { public: pBody.public };
        },
        del: async (pPath) =>
        {
            tmpState.calls.push(['DELETE', pPath]);
            const tmpId = decodeURIComponent(pPath.split('/').pop());
            tmpState.sources = tmpState.sources.filter((s) => s.id !== tmpId);
            return null;
        },
    };
    return tmpClient;
}

function MemoryStore(pInit = {})
{
    const tmpFiles = new Map(Object.entries(pInit));
    return { files: tmpFiles, read: async (n) => tmpFiles.get(n) ?? null, write: async (n, t) => { tmpFiles.set(n, t); } };
}

function Deps(pClient, pStore)
{
    const tmpMoneyCalls = [];
    return {
        moneyCalls: tmpMoneyCalls,
        deps: {
            client: pClient,
            pushStore: pStore,
            homelabTemplate: TEMPLATE,
            buildMoney: async (pC) =>
            {
                tmpMoneyCalls.push(1);
                const tmpMade = await pC.post('/api/dashboards', { name: MONEY_BOARD });
                return { dashboardId: tmpMade.id };
            },
            publicUrl: 'http://localhost:8000',
            log: () => {},
        },
    };
}

test('the plan creates only the push datasets the agent can push, never the access log', () => {
    assert.deepEqual([...PUSH_DATASETS], ['metrics', 'history', 'services']);
    assert.deepEqual([...UNBOUND], ['logs']);
    const tmpPlan = PlanSeed({ sources: [], dashboards: [], pushFiles: {} });
    assert.deepEqual(Object.keys(tmpPlan.push), ['metrics', 'history', 'services']);
    assert.ok(Object.values(tmpPlan.push).every((p) => p.action === 'create' && p.id === null));
    assert.equal(tmpPlan.money.action, 'build');
    assert.equal(tmpPlan.homelab.action, 'build');
});

test('plan: a push source is kept only when its id and token are both still on disk', () => {
    const tmpSources = PUSH_DATASETS.map((k) => ({ id: `src_${k}`, name: NAMES[k], type: 'push' }));
    const tmpFiles = {
        metrics: { id: 'src_metrics', token: 'abc' },     // keep
        history: { id: 'src_history', token: null },      // token lost: rotate
        services: { id: 'src_other', token: 'xyz' },      // file is for another source: rotate
    };
    const tmpPlan = PlanSeed({ sources: tmpSources, dashboards: [], pushFiles: tmpFiles });
    assert.deepEqual(tmpPlan.push.metrics, { action: 'keep', id: 'src_metrics' });
    assert.deepEqual(tmpPlan.push.history, { action: 'rotate', id: 'src_history' });
    assert.deepEqual(tmpPlan.push.services, { action: 'rotate', id: 'src_services' });
});

test('plan: a source with the right name but another type is not taken for a push source', () => {
    const tmpPlan = PlanSeed({ sources: [{ id: 's1', name: NAMES.metrics, type: 'rest' }], dashboards: [], pushFiles: {} });
    assert.equal(tmpPlan.push.metrics.action, 'create');
});

test('plan: existing boards are skipped, and leftover Excel sources are cleared only when the money board is missing', () => {
    const tmpLeft = [{ id: 'x1', name: 'Money · Budget vs Actual', type: 'excel' }, { id: 'x2', name: 'Money · Debts', type: 'excel' }, { id: 'k', name: 'Mine', type: 'rest' }];
    const tmpBuild = PlanSeed({ sources: tmpLeft, dashboards: [], pushFiles: {} });
    assert.deepEqual(tmpBuild.money, { action: 'build', id: null, staleSourceIds: ['x1', 'x2'] });

    const tmpSkip = PlanSeed({
        sources: tmpLeft,
        dashboards: [{ id: 'd1', name: MONEY_BOARD }, { id: 'd2', name: HOMELAB_BOARD }],
        pushFiles: {},
    });
    assert.deepEqual(tmpSkip.money, { action: 'skip', id: 'd1', staleSourceIds: [] });
    assert.deepEqual(tmpSkip.homelab, { action: 'skip', id: 'd2' });
});

test('Homelab board: logs widgets lose their binding, every other placeholder is filled', () => {
    const tmpIds = { metrics: 'src_m', history: 'src_h', services: 'src_s' };
    const { definition, emptyWidgets } = BuildHomelabDefinition(TEMPLATE, tmpIds);
    const tmpText = JSON.stringify(definition);
    assert.ok(!/\{\{/.test(tmpText), 'no placeholder left in the definition');
    assert.deepEqual(emptyWidgets.sort(), ['Recent requests', 'Responses by status code']);
    const tmpUsed = new Set(definition.widgets.flatMap((w) => (w.config.bindings || []).map((b) => b.sourceId)));
    assert.deepEqual([...tmpUsed].sort(), ['src_h', 'src_m', 'src_s']);
    for (const tmpW of definition.widgets.filter((w) => emptyWidgets.includes(w.config.title)))
    {
        assert.deepEqual(tmpW.config.bindings, []);
    }
    assert.equal(definition.name, HOMELAB_BOARD);
});

test('Homelab board: a push source id missing from the map still throws, so nothing is half-bound', () => {
    assert.throws(() => BuildHomelabDefinition(TEMPLATE, { metrics: 'a', history: 'b' }), /services/);
});

test('first run: creates 3 push sources, writes ids and tokens, builds both boards, makes both public', async () => {
    const tmpClient = FakeClient();
    const tmpStore = MemoryStore();
    const { deps, moneyCalls } = Deps(tmpClient, tmpStore);
    const tmpRes = await RunSeed(deps);

    assert.deepEqual(tmpClient.state.sources.map((s) => [s.name, s.type]), PUSH_DATASETS.map((k) => [NAMES[k], 'push']));
    for (const tmpKey of PUSH_DATASETS)
    {
        const tmpSrc = tmpClient.state.sources.find((s) => s.name === NAMES[tmpKey]);
        assert.equal(tmpStore.files.get(`${tmpKey}.id`), tmpSrc.id);
        assert.equal(tmpStore.files.get(`${tmpKey}.token`), `tok-${tmpSrc.id}`);
    }
    assert.equal(moneyCalls.length, 1);
    assert.deepEqual(tmpClient.state.dashboards.map((d) => d.name).sort(), [HOMELAB_BOARD, MONEY_BOARD]);
    assert.deepEqual(tmpRes.emptyWidgets.sort(), ['Recent requests', 'Responses by status code']);
    assert.equal(tmpClient.state.visibility[tmpRes.moneyId], true);
    assert.equal(tmpClient.state.visibility[tmpRes.homelabId], true);
});

test('second run changes nothing: no new sources, boards or tokens, no money rebuild', async () => {
    const tmpClient = FakeClient();
    const tmpStore = MemoryStore();
    await RunSeed(Deps(tmpClient, tmpStore).deps);
    const tmpFilesBefore = JSON.stringify([...tmpStore.files]);
    const tmpSourcesBefore = JSON.stringify(tmpClient.state.sources);
    const tmpBoardsBefore = JSON.stringify(tmpClient.state.dashboards);

    const { deps, moneyCalls } = Deps(tmpClient, tmpStore);
    tmpClient.state.calls.length = 0;
    await RunSeed(deps);

    assert.equal(moneyCalls.length, 0);
    assert.equal(JSON.stringify([...tmpStore.files]), tmpFilesBefore);
    assert.equal(JSON.stringify(tmpClient.state.sources), tmpSourcesBefore);
    assert.equal(JSON.stringify(tmpClient.state.dashboards), tmpBoardsBefore);
    const tmpWrites = tmpClient.state.calls.filter(([m, p]) => m !== 'GET' && !(m === 'PATCH' && p.endsWith('/visibility')));
    assert.deepEqual(tmpWrites, []);
});

test('lost token file: the source gets a new token, and the board is not rebuilt', async () => {
    const tmpClient = FakeClient();
    await RunSeed(Deps(tmpClient, MemoryStore()).deps);
    const tmpFresh = MemoryStore();
    const { deps } = Deps(tmpClient, tmpFresh);
    await RunSeed(deps);
    for (const tmpKey of PUSH_DATASETS)
    {
        const tmpSrc = tmpClient.state.sources.find((s) => s.name === NAMES[tmpKey]);
        assert.equal(tmpFresh.files.get(`${tmpKey}.token`), `rotated-${tmpSrc.id}`);
    }
    assert.equal(tmpClient.state.sources.length, 3);
    assert.equal(tmpClient.state.dashboards.length, 2);
});

test('a failed earlier money import leaves Excel sources: they are deleted before the rebuild', async () => {
    const tmpClient = FakeClient({ sources: [{ id: 'old1', name: 'Money · Budget vs Actual', type: 'excel' }] });
    await RunSeed(Deps(tmpClient, MemoryStore()).deps);
    assert.ok(!tmpClient.state.sources.some((s) => s.id === 'old1'));
    assert.ok(tmpClient.state.calls.some(([m, p]) => m === 'DELETE' && p === '/api/sources/old1'));
});

test('tokens never reach the log', async () => {
    const tmpLines = [];
    const tmpClient = FakeClient();
    const { deps } = Deps(tmpClient, MemoryStore());
    await RunSeed({ ...deps, log: (t) => tmpLines.push(t) });
    assert.ok(tmpLines.length > 0);
    assert.ok(!tmpLines.join('\n').includes('tok-'));
    assert.match(tmpLines.join('\n'), /Recent requests/);
});

test('EnsureAccount: 201 is created, 409 is already there, anything else throws', async () => {
    const tmpCreds = { username: 'showcase', email: 'showcase@hibeam.local', displayName: 'HiBeam Showcase', password: 'p'.repeat(24) };
    const tmpFetch = (pStatus) => async () => ({ status: pStatus });
    assert.equal(await EnsureAccount('http://app:8000', tmpCreds, tmpFetch(201)), 'created');
    assert.equal(await EnsureAccount('http://app:8000', tmpCreds, tmpFetch(409)), 'exists');
    await assert.rejects(() => EnsureAccount('http://app:8000', tmpCreds, tmpFetch(400)), /HTTP 400/);
});

test('PublicBoardLog: the money import Board line shows the public address, other lines pass through', () => {
    const tmpOut = [];
    const tmpLog = PublicBoardLog((pT) => tmpOut.push(pT), 'http://app:8000', 'http://localhost:8000/');
    tmpLog('Board: http://app:8000/view/abc');
    tmpLog('Saved source and board ids to state.json');
    tmpLog('');
    assert.deepEqual(tmpOut, ['Board: http://localhost:8000/view/abc', 'Saved source and board ids to state.json', '']);
});
