// Feature: dashboard-generator, Property 12: A repeating text field is a category up to 12 distinct values
// **Validates: Requirements 1.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { profileFields } from '../Web/frontend/scripts/editor/generator.js';

// k distinct short strings, each repeated `repeats` times, so distinct <= count / 2 holds.
const rowsOf = (k, repeats) => Array.from({ length: k * repeats }, (_, i) => ({ kind: `v${i % k}` }));
const roleOf = (rows) => profileFields(rows).find((f) => f.name === 'kind').role;

test('Property 12: 2 to 12 distinct repeating strings is a category', () => {
  fc.assert(fc.property(fc.integer({ min: 2, max: 12 }), fc.integer({ min: 2, max: 6 }), (k, repeats) => {
    assert.equal(roleOf(rowsOf(k, repeats)), 'category');
  }));
});

test('Property 12: more than 12 distinct strings is not a category, however often they repeat', () => {
  fc.assert(fc.property(fc.integer({ min: 13, max: 30 }), fc.integer({ min: 2, max: 6 }), (k, repeats) => {
    assert.notEqual(roleOf(rowsOf(k, repeats)), 'category');
  }));
});

test('exactly 12 distinct values is a category, 13 is not', () => {
  assert.equal(roleOf(rowsOf(12, 2)), 'category');
  assert.notEqual(roleOf(rowsOf(13, 2)), 'category');
});
