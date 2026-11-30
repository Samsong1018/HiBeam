import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { generateSection } from '../Web/frontend/scripts/editor/generator.js';

// A label plus one numeric field named pName; returns the KPI prefix the generator picks.
function PrefixFor(pName)
{
  const tmpRows = Array.from({ length: 6 }, (_, i) => ({ label: `L${i}`, [pName]: 100 + i * 7 }));
  let tmpN = 0;
  const tmpWidgets = generateSection({ id: 's1', name: 'S' }, tmpRows, { columns: 48, makeId: (p = 'w') => `${p}_${++tmpN}` });
  const tmpKpi = tmpWidgets.find((w) => w.type === 'kpi');
  assert.ok(tmpKpi, `a KPI exists for ${pName}`);
  return tmpKpi.config.prefix || undefined;
}

test('symbols and codes pick the right prefix', () =>
{
  const tmpCases = [['Price ($)', '$'], ['cost €', '€'], ['fee £', '£'], ['yen ¥', '¥'], ['amount ₹', '₹'],
    ['amount_eur', '€'], ['Balance (GBP)', '£'], ['total [JPY]', '¥'], ['x_inr', '₹'], ['x_CAD', '$'], ['x (AUD)', '$']];
  for (const [tmpName, tmpSym] of tmpCases) assert.equal(PrefixFor(tmpName), tmpSym, tmpName);
});

test('names without a symbol or code get no currency prefix', () =>
{
  for (const tmpName of ['amount', 'usdish', 'eurozone', 'value'])
    assert.equal(PrefixFor(tmpName), undefined, tmpName);
});

test('property: <word><sep><code> gets that code symbol; the bare word is never money', () =>
{
  const tmpCodes = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', CAD: '$', AUD: '$' };
  const tmpWord = fc.stringMatching(/^[a-z]{3,8}$/).filter((w) => !/(total|count|pct|percent|status|code|level|type|kind|state|id)$/.test(w));
  fc.assert(fc.property(
    tmpWord, fc.constantFrom(...Object.keys(tmpCodes)), fc.constantFrom('_', ' (', ' ['),
    (pWord, pCode, pSep) =>
    {
      const tmpName = pSep === '_' ? `${pWord}_${pCode.toLowerCase()}` : `${pWord}${pSep}${pCode}${pSep.endsWith('(') ? ')' : ']'}`;
      assert.equal(PrefixFor(tmpName), tmpCodes[pCode], tmpName);
      assert.equal(PrefixFor(pWord), undefined, pWord);
    }), { numRuns: 100 });
});
