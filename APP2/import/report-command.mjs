#!/usr/bin/env node
// ============================================================
// APP2 REPORT COMMAND
//
//   npm run app2:report -- <workbook.xlsx> [--year YYYY] [--state FILE]
//
// Runs the monthly import, renders the board in headless Chromium and
// writes <Month>-<Year>.pdf (for example November-2026.pdf) to the current
// folder. The month comes from the workbook. A workbook that fails its
// checks, a failed upload and a missing Chromium all end with no file.
// First time on a new board: npm run app2:setup. Spec: .kiro/specs/app2-report-command/
// ============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { RunImport } from './monthly-import.mjs';
import { PdfFileName } from './report.mjs';
import { CheckBrowser, ExportBoardPdf } from '../../mcp/screenshot.mjs';

const USAGE = 'Usage: npm run app2:report -- <workbook.xlsx> [--year YYYY] [--state FILE]';

function ParseReportArgs(pArgv)
{
    const { values: tmpValues, positionals: tmpPos } = parseArgs({
        args: pArgv,
        allowPositionals: true,
        options: {
            year: { type: 'string' },
            state: { type: 'string' },
            help: { type: 'boolean', short: 'h', default: false },
        },
    });
    if (tmpPos.length > 1) throw new Error(`Give one workbook, not ${tmpPos.length}. ${USAGE}`);
    return { file: tmpPos[0], year: tmpValues.year, state: tmpValues.state, help: tmpValues.help };
}

/**
 * @param {string[]} pArgv
 * @param {{ createClient?: Function, render?: Function, preflight?: Function, log?: Function, cwd?: string }} [pDeps]
 *   render({ baseUrl, cookie, id }) -> { pdf: Buffer, notes: string[] }; preflight() throws if no browser.
 * @returns {Promise<{ file: string, notes: string[] } | null>} the PDF written, or null after --help
 */
export async function RunReport(pArgv, pDeps = {})
{
    const tmpRender = pDeps.render ?? ExportBoardPdf;
    const tmpPreflight = pDeps.preflight ?? CheckBrowser;
    const Log = pDeps.log ?? ((pText) => process.stdout.write(`${pText}\n`));
    const tmpCwd = pDeps.cwd ?? process.cwd();

    const tmpArgs = ParseReportArgs(pArgv);
    if (tmpArgs.help)
    {
        Log(USAGE);
        return null;
    }
    if (!tmpArgs.file) throw new Error(USAGE);

    const tmpImportArgv = [tmpArgs.file];
    if (tmpArgs.year !== undefined) tmpImportArgv.push('--year', tmpArgs.year);
    if (tmpArgs.state !== undefined) tmpImportArgv.push('--state', tmpArgs.state);

    let tmpName;
    const { report: tmpReport, state: tmpState, client: tmpClient } = await RunImport(tmpImportArgv,
    {
        createClient: pDeps.createClient,
        log: Log,
        hints: false,
        // the sheet check has passed here and nothing has touched the network yet
        beforeNetwork: async (pReport) =>
        {
            tmpName = PdfFileName(pReport);
            await tmpPreflight();
        },
    });

    Log(`Rendering ${tmpReport.month} ${tmpReport.year}…`);
    const { baseUrl, cookie } = await tmpClient.session();
    const { pdf: tmpPdf, notes: tmpNotes = [] } = await tmpRender({ baseUrl, cookie, id: tmpState.dashboardId });

    // temp name, then rename: a failed write never leaves a half PDF that looks like a report
    const tmpTarget = path.join(tmpCwd, tmpName);
    const tmpTemp = `${tmpTarget}.tmp`;
    try
    {
        await fs.writeFile(tmpTemp, tmpPdf);
        await fs.rename(tmpTemp, tmpTarget);
    }
    catch (pErr)
    {
        await fs.rm(tmpTemp, { force: true });
        throw pErr;
    }

    Log(`Wrote ${tmpName}`);
    tmpNotes.forEach((pNote) => Log(`  ! ${pNote}`));
    return { file: tmpTarget, notes: tmpNotes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    RunReport(process.argv.slice(2)).catch((pErr) =>
    {
        process.stderr.write(`app2-report: ${pErr.message}\n`);
        process.exitCode = 1;
    });
}
