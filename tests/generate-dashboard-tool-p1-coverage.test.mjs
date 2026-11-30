// Feature: generate-dashboard-tool, Property 1: One entry per profiled field
// **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { explainSection, profileFields } from '../Web/frontend/scripts/editor/generator.js';
import * as arb from './generate-dashboard-tool-arbitraries.mjs';
import { plainRows } from './generator-arbitraries.mjs';

test('Property 1: one explanation per profiled field, with the right shape', () => {
  fc.assert(fc.property(arb.sourceOf, arb.tableRows, (source, rows) => {
    const out = explainSection(source, rows);
    const sample = plainRows(rows);
    const profiles = profileFields(rows);
    assert.equal(out.rows, sample.length);
    assert.equal(out.source, (source.name || 'Source').slice(0, 80));
    assert.deepEqual(out.reasons.map((r) => r.field), profiles.map((p) => p.name));
    assert.equal(new Set(out.reasons.map((r) => r.field)).size, out.reasons.length);
    out.reasons.forEach((r, i) => {
      assert.equal(r.role, profiles[i].role);
      assert.equal(typeof r.reason, 'string');
      assert.ok(r.reason.includes(`"${r.field}"`), `reason names the field: ${r.reason}`);
      if (r.role === 'empty') assert.match(r.reason, /no values in the sample/);
    });
    if (!sample.length) assert.deepEqual(out.reasons, []);
  }), { numRuns: 300 });
});

test('Property 1: names of exactly 120 characters are explained, 121 are left out, with the profile', () => {
  const rows = Array.from({ length: 4 }, (_, i) => ({ [arb.LONG_OK]: i, [arb.LONG_BAD]: i, revenue: i }));
  const fields = explainSection({ name: 'S' }, rows).reasons.map((r) => r.field);
  assert.ok(fields.includes(arb.LONG_OK));
  assert.ok(!fields.includes(arb.LONG_BAD));
});

test('Property 1: the sample is the first 100 plain-object rows', () => {
  const rows = [...Array.from({ length: 100 }, () => ({ a: 1 })), { late: 1 }];
  assert.deepEqual(explainSection({ name: 'S' }, rows).reasons.map((r) => r.field), ['a']);
  const mixed = [null, ...Array.from({ length: 100 }, () => ({ a: 1 })), { late: 1 }];
  assert.equal(explainSection({ name: 'S' }, mixed).rows, 100);
  assert.equal(explainSection({ name: 'S' }, [...Array.from({ length: 99 }, () => ({ a: 1 })), { late: 1 }]).reasons.length, 2);
});
