// Feature: generate-dashboard-tool, Property 4: Deterministic and read-only
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { explainSection, generateDashboard } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generate-dashboard-tool-arbitraries.mjs';

test('Property 4: the same rows give the same explanation, and frozen inputs are not changed', () => {
  fc.assert(fc.property(arb.sourceOf, arb.tableRows, (source, rows) => {
    const before = structuredClone({ source, rows });
    const a = explainSection(source, rows);
    const b = explainSection(structuredClone(source), structuredClone(rows));
    assert.deepEqual(a, b);
    arb.deepFreeze(source);
    arb.deepFreeze(rows);
    assert.deepEqual(explainSection(source, rows), a);
    assert.deepEqual({ source, rows }, before);
  }), { numRuns: 300 });
});

test('Property 4: the generator does not change its inputs', () => {
  fc.assert(fc.property(arb.sourceOf, arb.tableRows, (source, rows) => {
    const base = arb.deepFreeze({ name: 'B', grid: { columns: 48, showGrid: true }, widgets: [] });
    const inputs = arb.deepFreeze([{ source, rows }]);
    const copy = structuredClone(inputs);
    generateDashboard(base, inputs, { mode: 'replace', makeId: arb.counter() });
    assert.deepEqual(inputs, copy);
  }), { numRuns: 200 });
});

test('Property 4: rows after the first 100 plain-object rows change nothing', () => {
  fc.assert(fc.property(arb.sourceOf, arb.tableRows, fc.array(fc.anything(), { maxLength: 6 }), (source, rows, tail) => {
    const kept = [];
    let seen = 0;
    for (const r of rows) {
      kept.push(r);
      if (r !== null && typeof r === 'object' && !Array.isArray(r) && ++seen === 100) break;
    }
    fc.pre(seen === 100);
    const extra = [{ zzz: 'tail', zzzNum: 9 }, ...tail];
    assert.deepEqual(explainSection(source, [...kept, ...extra]), explainSection(source, kept));
  }), { numRuns: 200, maxSkipsPerRun: 1000 });
});

test('Property 4: rows 101 and later are ignored (example)', () => {
  const head = Array.from({ length: 100 }, (_, i) => ({ a: i, region: `r${i % 3}` }));
  assert.deepEqual(explainSection({ name: 'S' }, [...head, { extra: 1 }]), explainSection({ name: 'S' }, head));
});
