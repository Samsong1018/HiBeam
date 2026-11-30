// Feature: app2-report-command, Property 1 and 2: the PDF's month comes from the report, and the name is always safe
// **Validates: Requirements 2.1, 2.2, 2.4**
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import { BuildReport, PdfFileName } from '../APP2/import/report.mjs';

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SAFE_NAME = /^(January|February|March|April|May|June|July|August|September|October|November|December)-\d{4}\.pdf$/;

const Sheets = (pMonth) => ({ 'Monthly Spending': [{ Month: 'Earlier', 'Spending ($)': 1 }, { Month: pMonth, 'Spending ($)': 2 }] });

test('Property 1: any month spelling in the workbook gives that month, whatever the clock says', () =>
{
    const tmpSpelling = fc.record({ index: fc.nat(11), form: fc.constantFrom('full', 'abbr', 'upper', 'padded') });
    fc.assert(fc.property(tmpSpelling, fc.integer({ min: 1900, max: 2999 }), fc.date({ min: new Date('2001-01-01'), max: new Date('2099-12-31') }), ({ index, form }, pYear, pNow) =>
    {
        const tmpFull = FULL[index];
        const tmpTyped = { full: tmpFull, abbr: tmpFull.slice(0, 3), upper: tmpFull.toUpperCase(), padded: ` ${tmpFull} ` }[form];
        mock.timers.enable({ apis: ['Date'], now: pNow });
        try
        {
            return PdfFileName(BuildReport(Sheets(tmpTyped), { year: pYear })) === `${tmpFull}-${pYear}.pdf`;
        }
        finally
        {
            mock.timers.reset();
        }
    }), { numRuns: 200 });
});

test('Property 2: for any month text, the name is a full month name and a year, or an error', () =>
{
    fc.assert(fc.property(fc.string({ maxLength: 40 }), fc.integer({ min: 1900, max: 2999 }), (pMonth, pYear) =>
    {
        let tmpName;
        try { tmpName = PdfFileName(BuildReport(Sheets(pMonth), { year: pYear })); }
        catch { return true; }
        return SAFE_NAME.test(tmpName);
    }), { numRuns: 500 });
});

test('Property 2 on awkward inputs: separators, dots and look-alikes never reach the name', () =>
{
    for (const tmpBad of ['../Nov', 'Nov/../x', 'Novelty', 'Marvelous', 'Ma', '', '   ', 'Nov\u0000', 'Q4'])
    {
        assert.throws(() => PdfFileName(BuildReport(Sheets(tmpBad), { year: 2026 })), /month name|PDF/, JSON.stringify(tmpBad));
    }
    assert.equal(PdfFileName(BuildReport(Sheets('Sept'), { year: 2026 })), 'September-2026.pdf');
});
