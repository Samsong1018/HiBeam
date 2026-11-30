// Integration tests for `npm run app2:report`: the real import and report code on the sample
// workbook, with a fake HiBeam client and a fake renderer (no browser, no network).
// Spec: .kiro/specs/app2-report-command/
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import { RunReport } from '../APP2/import/report-command.mjs';
import { ReadWorkbook, CheckSheets } from '../APP2/import/workbook.mjs';
import { INSTALL_COMMAND } from '../mcp/screenshot.mjs';

const require = createRequire(import.meta.url);
const libExcel = require('exceljs');

const SAMPLE = new URL('../APP2/John_Doe_finance.xlsx', import.meta.url).pathname;
const TEMPLATE = new URL('../APP2/dashboard.template.json', import.meta.url);
const SOURCES = { budget: 'src_a', spending: 'src_b', networth: 'src_c', accounts: 'src_d', debts: 'src_e' };
const PDF_BYTES = Buffer.from('%PDF-1.4 fake');

async function TempDir()
{
    return fs.mkdtemp(path.join(os.tmpdir(), 'app2-report-'));
}

async function FilledTemplate()
{
    const tmpText = (await fs.readFile(TEMPLATE, 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, pKey) => SOURCES[pKey]);
    return JSON.parse(tmpText);
}

// everything the command does, in order, against a fake HiBeam
async function Setup({ failTestOn } = {})
{
    const tmpDir = await TempDir();
    const tmpState = path.join(tmpDir, 'state.json');
    await fs.writeFile(tmpState, JSON.stringify({ dashboardId: 'dash_1', sources: SOURCES }));
    const tmpDefinition = await FilledTemplate();
    const tmpCalls = [];
    const tmpClient = {
        baseUrl: 'http://hibeam.test',
        session: async () => ({ baseUrl: 'http://hibeam.test', cookie: 'sid=abc' }),
        putFile: async (pPath) => { tmpCalls.push(`PUT ${pPath}`); },
        post: async (pPath) =>
        {
            tmpCalls.push(`POST ${pPath}`);
            return pPath === `/api/sources/${failTestOn}/test` ? { status: 'error', reason: 'sheet not found' } : { status: 'ok' };
        },
        get: async (pPath) => { tmpCalls.push(`GET ${pPath}`); return { definition: tmpDefinition }; },
        patch: async (pPath, pBody) => { tmpCalls.push(`PATCH ${pPath}`); tmpClient.patched = pBody; },
    };
    const tmpRenders = [];
    const tmpOut = path.join(tmpDir, 'out');
    await fs.mkdir(tmpOut);
    const tmpDeps = {
        createClient: () => { tmpCalls.push('createClient'); return tmpClient; },
        preflight: async () => { tmpCalls.push('preflight'); },
        render: async (pArgs) => { tmpCalls.push('render'); tmpRenders.push(pArgs); return { pdf: PDF_BYTES, notes: [] }; },
        log: (pText) => tmpLog.push(pText),
        cwd: tmpOut,
    };
    const tmpLog = [];
    return { tmpDir, tmpState, tmpOut, tmpCalls, tmpClient, tmpRenders, tmpDeps, tmpLog };
}

// a copy of the sample workbook after pEdit(workbook)
async function Variant(pDir, pEdit)
{
    const tmpBook = new libExcel.Workbook();
    await tmpBook.xlsx.readFile(SAMPLE);
    pEdit(tmpBook);
    const tmpFile = path.join(pDir, 'variant.xlsx');
    await tmpBook.xlsx.writeFile(tmpFile);
    return tmpFile;
}

const Files = (pDir) => fs.readdir(pDir);

test('the sample workbook becomes November-2026.pdf, after the board is updated', async () =>
{
    const t = await Setup();
    const tmpResult = await RunReport([SAMPLE, '--year', '2026', '--state', t.tmpState], t.tmpDeps);

    assert.deepEqual(await Files(t.tmpOut), ['November-2026.pdf']);
    assert.deepEqual(await fs.readFile(path.join(t.tmpOut, 'November-2026.pdf')), PDF_BYTES);
    assert.equal(tmpResult.file, path.join(t.tmpOut, 'November-2026.pdf'));

    // the browser is checked before the first network call; the render follows the board update
    const tmpOrder = t.tmpCalls.map((pC) => pC.split(' ')[0] + (pC.includes('/api/dashboards') ? ':board' : ''));
    assert.deepEqual(t.tmpCalls.slice(0, 2), ['preflight', 'createClient']);
    assert.ok(t.tmpCalls.indexOf('PATCH /api/dashboards/dash_1') < t.tmpCalls.indexOf('render'), tmpOrder.join(' '));
    assert.equal(t.tmpCalls.filter((pC) => pC.startsWith('PUT ')).length, 5);
    assert.equal(t.tmpCalls.at(-1), 'render');

    assert.deepEqual(t.tmpRenders, [{ baseUrl: 'http://hibeam.test', cookie: 'sid=abc', id: 'dash_1' }]);
    const tmpTitle = t.tmpClient.patched.widgets.find((pW) => pW.id === 'w_title');
    assert.equal(tmpTitle.config.text, 'John Doe · November 2026');
    assert.ok(t.tmpLog.includes('Wrote November-2026.pdf'));
    assert.ok(!t.tmpLog.some((pL) => /Export → Export as PDF/.test(pL)), 'the hand-export hint is not printed');
});

test('the month comes from the workbook, not the clock', async () =>
{
    const t = await Setup();
    const tmpFile = await Variant(t.tmpDir, (pBook) =>
    {
        const tmpSheet = pBook.getWorksheet('Monthly Spending');
        tmpSheet.getRow(tmpSheet.actualRowCount).getCell(1).value = 'Dec';
    });
    mock.timers.enable({ apis: ['Date'], now: new Date('2031-03-15T12:00:00Z') });
    try
    {
        await RunReport([tmpFile, '--year', '2026', '--state', t.tmpState], t.tmpDeps);
    }
    finally
    {
        mock.timers.reset();
    }
    assert.deepEqual(await Files(t.tmpOut), ['December-2026.pdf']);
});

test('a workbook that fails the sheet check gives the import\'s message and no file', async () =>
{
    const t = await Setup();
    await fs.writeFile(path.join(t.tmpOut, 'November-2026.pdf'), 'last month\'s report');
    const tmpFile = await Variant(t.tmpDir, (pBook) => pBook.removeWorksheet(pBook.getWorksheet('Net Worth').id));

    let tmpExpected;
    try { CheckSheets(await ReadWorkbook(tmpFile)); } catch (pErr) { tmpExpected = pErr.message; }
    assert.match(tmpExpected, /missing sheet "Net Worth"/);

    await assert.rejects(RunReport([tmpFile, '--year', '2026', '--state', t.tmpState], t.tmpDeps), { message: tmpExpected });
    assert.deepEqual(t.tmpCalls, [], 'no browser check, no client, no network');
    assert.deepEqual(await Files(t.tmpOut), ['November-2026.pdf']);
    assert.equal(await fs.readFile(path.join(t.tmpOut, 'November-2026.pdf'), 'utf8'), 'last month\'s report');
});

test('a source that fails its test stops the run: no board update, no file', async () =>
{
    const t = await Setup({ failTestOn: 'src_c' });
    await assert.rejects(RunReport([SAMPLE, '--year', '2026', '--state', t.tmpState], t.tmpDeps), /"Net Worth" failed its test after upload: sheet not found/);
    assert.ok(!t.tmpCalls.some((pC) => pC.startsWith('PATCH')));
    assert.ok(!t.tmpCalls.includes('render'));
    assert.deepEqual(await Files(t.tmpOut), []);
});

test('a missing state file says to run --setup and writes no file', async () =>
{
    const t = await Setup();
    await assert.rejects(RunReport([SAMPLE, '--year', '2026', '--state', path.join(t.tmpDir, 'nope.json')], t.tmpDeps), /Run once with --setup/);
    assert.deepEqual(await Files(t.tmpOut), []);
});

test('no Chromium: says so with the install command, before anything is uploaded', async () =>
{
    const t = await Setup();
    const tmpMessage = `Chromium isn't installed or couldn't start (boom). Run: ${INSTALL_COMMAND}`;
    t.tmpDeps.preflight = async () => { throw new Error(tmpMessage); };
    await assert.rejects(RunReport([SAMPLE, '--year', '2026', '--state', t.tmpState], t.tmpDeps), (pErr) =>
    {
        assert.match(pErr.message, /Chromium isn't installed/);
        assert.match(pErr.message, /npx playwright install --only-shell chromium/);
        return true;
    });
    assert.deepEqual(t.tmpCalls, [], 'the board was not touched');
    assert.deepEqual(await Files(t.tmpOut), []);
});

test('a failed render leaves no file, not even a temp file', async () =>
{
    const t = await Setup();
    t.tmpDeps.render = async () => { throw new Error('The board didn\'t finish rendering within 30s.'); };
    await assert.rejects(RunReport([SAMPLE, '--year', '2026', '--state', t.tmpState], t.tmpDeps), /didn't finish rendering/);
    assert.deepEqual(await Files(t.tmpOut), []);
});

test('a month the workbook doesn\'t spell as a month stops the run before any upload', async () =>
{
    const t = await Setup();
    const tmpFile = await Variant(t.tmpDir, (pBook) =>
    {
        const tmpSheet = pBook.getWorksheet('Monthly Spending');
        tmpSheet.getRow(tmpSheet.actualRowCount).getCell(1).value = '../../etc/x';
    });
    await assert.rejects(RunReport([tmpFile, '--year', '2026', '--state', t.tmpState], t.tmpDeps), /isn't a month name/);
    assert.deepEqual(t.tmpCalls, []);
    assert.deepEqual(await Files(t.tmpOut), []);
});

test('widgets showing errors are printed as warnings after the PDF is written', async () =>
{
    const t = await Setup();
    t.tmpDeps.render = async () => ({ pdf: PDF_BYTES, notes: ['Net worth: Couldn\'t load data'] });
    await RunReport([SAMPLE, '--year', '2026', '--state', t.tmpState], t.tmpDeps);
    assert.deepEqual(await Files(t.tmpOut), ['November-2026.pdf']);
    assert.equal(t.tmpLog.at(-1), '  ! Net worth: Couldn\'t load data');
});
