// Feature: kpi-sparklines-and-reference-lines, Property 1: Sparkline box and count
// Validates: Requirements 2.1, 2.2, 2.3, 2.4
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { sparklinePoints, SPARK_MAX_POINTS } from '../Web/frontend/scripts/editor/kpi.js';
import { finiteNumber, longNumberList, boxSize, padOption, maxPointsOption } from './kpi-sparklines-and-reference-lines-arbitraries.mjs';

const parse = (s) => s.split(' ').map((p) => p.split(',').map(Number));
const TOL = 0.005 + 1e-9; // output is rounded to two decimals

const effectiveLimit = (m) => (Number.isFinite(m) && m >= 1 ? Math.max(2, Math.floor(m)) : SPARK_MAX_POINTS);
const effectiveInset = (pad, height) => Math.min(Math.max(Number.isFinite(pad) ? pad : 1.5, 0), height / 2);

test('Property 1: count, x range and y range hold for any series and options', () => {
  fc.assert(fc.property(longNumberList, boxSize, boxSize, padOption, maxPointsOption, (values, width, height, pad, maxPoints) => {
    const out = sparklinePoints(values, width, height, { pad, maxPoints });
    if (values.length < 2) return out === null;
    assert.notEqual(out, null);
    const pts = parse(out);
    const limit = effectiveLimit(maxPoints);
    assert.ok(pts.length >= 2 && pts.length <= limit, `count ${pts.length} vs limit ${limit}`);
    assert.equal(pts.length, Math.min(values.length, limit), 'thins only when over the limit');
    assert.equal(pts[0][0], 0);
    assert.ok(Math.abs(pts.at(-1)[0] - width) <= TOL);
    pts.forEach(([x], i) => { if (i > 0) assert.ok(x > pts[i - 1][0], 'x strictly increases'); });
    const inset = effectiveInset(pad, height);
    pts.forEach(([, y]) => assert.ok(y >= inset - TOL && y <= height - inset + TOL, `y ${y} outside [${inset}, ${height - inset}]`));
  }), { numRuns: 300 });
});

test('Property 1: the first and the newest value are kept, also when thinned', () => {
  // first is the unique minimum and last the unique maximum, so they must sit on the bottom and top edges
  const series = fc.tuple(fc.array(fc.double({ min: 0.1, max: 0.9, noNaN: true }), { minLength: 0, maxLength: 3 * SPARK_MAX_POINTS }), maxPointsOption);
  fc.assert(fc.property(series, boxSize, padOption, ([middle, maxPoints], height, pad) => {
    const values = [0, ...middle, 1];
    const pts = parse(sparklinePoints(values, 100, height, { pad, maxPoints }));
    const inset = effectiveInset(pad, height);
    if (height - 2 * inset === 0) return; // no vertical room, both edges coincide
    assert.ok(Math.abs(pts[0][1] - (height - inset)) <= TOL, 'first value on the bottom edge');
    assert.ok(Math.abs(pts.at(-1)[1] - inset) <= TOL, 'newest value on the top edge');
  }), { numRuns: 300 });
});

test('Property 1: the default limit applies without options', () => {
  fc.assert(fc.property(fc.array(finiteNumber, { minLength: 2, maxLength: 3 * SPARK_MAX_POINTS }), (values) => {
    assert.equal(parse(sparklinePoints(values, 100, 24)).length, Math.min(values.length, SPARK_MAX_POINTS));
  }));
});
