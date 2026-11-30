// Feature: generate-dashboard-tool, Property 5: No row values in the explanation
// **Validates: Requirements 7.1, 7.2, 7.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { explainSection } from '../Web/frontend/scripts/editor/generator.js';

const token = fc.stringMatching(/^[a-f0-9]{10}$/).map((h) => `QZX${h}`);

// Rows with planted values: a category, a label, a free-text field and a unique timestamp.
const planted = fc.record({
  n: fc.constantFrom(4, 12, 40, 100, 101, 120),
  cats: fc.uniqueArray(token, { minLength: 2, maxLength: 7 }),
  texts: fc.uniqueArray(token, { minLength: 1, maxLength: 3 }),
  stamp: fc.date({ min: new Date('2001-01-01'), max: new Date('2090-01-01'), noInvalidDate: true }),
  secret: token,
  tail: token,
});

test('Property 5: the explanation holds field names and counts, never a cell value', () => {
  fc.assert(fc.property(planted, ({ n, cats, texts, stamp, secret, tail }) => {
    const rows = Array.from({ length: n }, (_, i) => ({
      region: cats[i % cats.length],
      note: texts[i % texts.length] + (i % 5 === 0 ? ' more' : ''),
      password: i === 0 ? secret : `${secret}-${i}`,
      created: new Date(stamp.getTime() + i * 3600000).toISOString(),
      cpuPct: i,
    }));
    rows.push({ region: tail, note: tail, password: tail, extra: tail });
    const text = JSON.stringify(explainSection({ id: 's', name: 'Services' }, rows));
    const values = [...cats, ...texts, secret, `${secret}-1`, tail, stamp.toISOString(), stamp.toISOString().slice(0, 13)];
    for (const v of values) assert.ok(!text.includes(v), `reason leaks ${v}`);
    if (n >= 100) assert.ok(!text.includes('extra'), 'a field only past row 100 is not mentioned');
  }), { numRuns: 200 });
});
