// Feature: app2-monthly-import, Property 15: The layout check fails exactly when a required sheet or column is missing, and says which
// **Validates: Requirements 1.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { CheckSheets } from '../APP2/import/workbook.mjs';
import { SHEETS } from '../APP2/import/report.mjs';

const REQUIRED = Object.values(SHEETS).filter((d) => !d.optional);
// per sheet: absent, not an array, or an array whose rows carry a random subset of the columns
const sheetArb = (def) => fc.oneof(
  fc.constant(undefined), fc.constant(null), fc.constant({}), fc.constant('rows'),
  fc.constant([]),
  fc.array(fc.subarray(def.columns), { minLength: 1, maxLength: 3 }).map((subsets) => subsets.map((cols) => ({ ...Object.fromEntries(cols.map((c) => [c, null])), extra: 1 }))),
  fc.constant([Object.fromEntries(def.columns.map((c) => [c, 1]))]),
);

test('CheckSheets throws iff something required is missing, names every gap, ignores Profile, and does not mutate', () => {
  fc.assert(fc.property(fc.tuple(...REQUIRED.map(sheetArb)), fc.boolean(), (sheetValues, withProfile) => {
    const sheets = Object.fromEntries(REQUIRED.map((d, i) => [d.name, sheetValues[i]]));
    if (withProfile) sheets.Profile = [{ nothing: 1 }];
    const before = JSON.stringify(sheets);
    const problems = [];
    REQUIRED.forEach((d, i) => {
      const rows = sheetValues[i];
      if (!Array.isArray(rows)) return problems.push(`missing sheet "${d.name}"`);
      const have = new Set(rows.flatMap((r) => Object.keys(r)));
      d.columns.filter((c) => !have.has(c)).forEach((c) => problems.push(`sheet "${d.name}" has no "${c}" column`));
    });
    if (!problems.length) assert.equal(CheckSheets(sheets), undefined);
    else assert.throws(() => CheckSheets(sheets), (err) => problems.every((p) => err.message.includes(p)));
    assert.equal(JSON.stringify(sheets), before);
  }), { numRuns: 500 });
});
