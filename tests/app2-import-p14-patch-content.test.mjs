// Feature: app2-monthly-import, Property 14: The four widgets get exactly the documented text, and updating twice changes nothing more
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BuildReport, ApplyReport } from '../APP2/import/report.mjs';
import { workbookArb } from './app2-import-arbitraries.mjs';

const IDS = ['w_title', 'w_where', 'w_note', 'w_spent'];
const widgets = fc.subarray(IDS).chain((ids) => fc.tuple(
  fc.constant(ids),
  fc.array(fc.record({ id: fc.stringMatching(/^w_[a-z]{1,6}$/), type: fc.constant('kpi'), config: fc.record({ title: fc.string({ maxLength: 8 }) }) }), { maxLength: 4 }),
  fc.array(fc.dictionary(fc.constantFrom('size', 'align', 'column', 'colour', 'higherIs', 'warnAt', 'body'), fc.oneof(fc.string({ maxLength: 6 }), fc.integer())), { minLength: 4, maxLength: 4 }),
)).map(([ids, others, cfgs]) => [...ids.map((id, i) => ({ id, type: 'label', x: i, config: cfgs[i] })), ...others]);

test('patched text matches the documented format, other config keys survive, a second apply is a no-op, missing widgets are warned about', () => {
  fc.assert(fc.property(workbookArb, widgets, fc.constantFrom(0, 1, 2), (sheets, ws, dupes) => {
    const r = BuildReport(sheets, { year: 2026 });
    const list = dupes === 2 && ws[0] ? [...ws, { ...ws[0] }] : ws;
    const def = { name: 'Board', grid: { columns: 48 }, widgets: list };
    const { definition, warnings } = ApplyReport(def, r);
    const expected = {
      w_title: { text: `${r.name} · ${r.month} ${r.year}` },
      w_where: { title: `Where ${r.month} went` },
      w_note: { body: r.caption },
      w_spent: { alertAt: r.budgetTotal, warnAt: Math.round(r.budgetTotal * 0.95), higherIs: 'bad' },
    };
    definition.widgets.forEach((w, i) => {
      if (!IDS.includes(w.id)) return assert.equal(w, list[i]);
      assert.deepEqual(w.config, { ...list[i].config, ...expected[w.id] });
    });
    assert.equal(definition.name, 'Board');
    assert.deepEqual(warnings, IDS.filter((id) => !list.some((w) => w.id === id)).map((id) => `Board has no widget "${id}", so it wasn't updated.`));
    assert.deepEqual(ApplyReport(definition, r).definition, definition);
  }), { numRuns: 300 });
});
