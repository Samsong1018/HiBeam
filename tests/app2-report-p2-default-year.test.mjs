// Feature: app2-report-command, Property 2: without --year, a month later than the current month is last year
// **Validates: Requirements 2.1**
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import { BuildReport } from '../APP2/import/report.mjs';

const ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const Sheets = (pMonth) => ({ 'Monthly Spending': [{ Month: 'Earlier', 'Spending ($)': 1 }, { Month: pMonth, 'Spending ($)': 2 }] });

test('Property 2: default year is this year, or last year when the workbook month is after the current month', () =>
{
    fc.assert(fc.property(fc.nat(11), fc.date({ min: new Date('2001-01-02'), max: new Date('2099-12-30'), noInvalidDate: true }), (pIndex, pNow) =>
    {
        mock.timers.enable({ apis: ['Date'], now: pNow });
        try
        {
            const tmpYear = pNow.getFullYear();
            const tmpMonth = pNow.getMonth();
            const tmpExpected = pIndex > tmpMonth ? tmpYear - 1 : tmpYear;
            return BuildReport(Sheets(ABBR[pIndex])).year === tmpExpected;
        }
        finally
        {
            mock.timers.reset();
        }
    }), { numRuns: 300 });
});

test('an explicit year always wins', () =>
{
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 15) });
    try { assert.equal(BuildReport(Sheets('Dec'), { year: 2030 }).year, 2030); }
    finally { mock.timers.reset(); }
});
