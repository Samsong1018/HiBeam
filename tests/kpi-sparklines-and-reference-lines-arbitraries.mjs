// Shared generators for the kpi-sparklines-and-reference-lines property tests.
// Not a *.test.mjs file, so `npm test` does not run it on its own.
import fc from 'fast-check';
import { SPARK_MAX_POINTS } from '../Web/frontend/scripts/editor/kpi.js';
import { MAX_THRESHOLDS, MAX_THRESHOLD_LABEL } from '../Web/frontend/scripts/editor/data.js';

export const BIG = Number.MAX_VALUE;

/** Finite numbers with the edges on purpose. */
export const finiteNumber = fc.oneof(
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer({ min: -1000, max: 1000 }),
  fc.constantFrom(0, -0, 1, -1, 5e-324, -5e-324, 1e308, -1e308, BIG, -BIG, 1e15, -1e15, 0.005, 99.99),
);

/** Any value a row could hold, numeric strings and junk included. */
export const rawValue = fc.oneof(
  { weight: 6, arbitrary: finiteNumber },
  { weight: 2, arbitrary: finiteNumber.map((n) => String(n)) },
  fc.constantFrom('1,234', '$5', '12%', ' 7 ', '1e3', '', '  ', 'n/a', 'NaN', '1e400', '-1e400', null, undefined, NaN, Infinity, -Infinity, true, {}, [], [1]),
  fc.string({ maxLength: 6 }),
);

export const rawValues = fc.array(rawValue, { maxLength: 80 });

/** Lists around the point cap: 0, 1, 2, cap-1, cap, cap+1 and bigger. */
export const longNumberList = fc.oneof(
  fc.array(finiteNumber, { minLength: 0, maxLength: 8 }),
  fc.constantFrom(SPARK_MAX_POINTS - 1, SPARK_MAX_POINTS, SPARK_MAX_POINTS + 1, 2 * SPARK_MAX_POINTS, 500).chain((n) => fc.array(finiteNumber, { minLength: n, maxLength: n })),
);

export const boxSize = fc.oneof(fc.constantFrom(1, 2, 24, 100, 640), fc.integer({ min: 1, max: 800 }), fc.double({ min: 1, max: 500, noNaN: true }));
export const oddSize = fc.oneof(boxSize, fc.constantFrom(0, -1, -0, NaN, Infinity, -Infinity, 1e308, 5e-324, '100', null, undefined));
export const padOption = fc.oneof(fc.constantFrom(0, 1.5, 2, 12, 1e9, -3, NaN, Infinity, -Infinity, 5e-324, undefined), fc.double({ min: -5, max: 30, noNaN: true }));
export const maxPointsOption = fc.oneof(fc.constantFrom(1, 2, 3, 10, SPARK_MAX_POINTS, SPARK_MAX_POINTS + 1, 0, -1, 0.5, 1.9, NaN, Infinity, -Infinity, undefined), fc.integer({ min: -5, max: 100 }));

const label = fc.oneof(
  fc.string({ maxLength: 40 }),
  fc.constantFrom('', 'x'.repeat(MAX_THRESHOLD_LABEL), 'x'.repeat(MAX_THRESHOLD_LABEL + 1), `${'a'.repeat(MAX_THRESHOLD_LABEL - 1)}\u{1F600}`, `${'a'.repeat(MAX_THRESHOLD_LABEL)}\u{1F600}`, '\u{1F600}'.repeat(15), '__proto__'),
  fc.constantFrom(7, null, undefined, true, ['a'], { toString: {} }, { toString: () => 'x' }),
);
const tone = fc.oneof(
  fc.constantFrom('warn', 'danger', 'ok', 'info', 'WARN', '', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '#ff0000', 'red', 'url(javascript:1)', null, undefined, 7, ['ok'], { toString: () => 'ok' }),
  fc.string({ maxLength: 8 }),
);
const lineValue = fc.oneof(
  finiteNumber,
  finiteNumber.map((n) => String(n)),
  fc.constantFrom(' 5 ', '-0', '1e3', '1e400', '-1e400', 'lots', '', '  ', 'NaN', 'Infinity', '0x10', null, undefined, NaN, Infinity, -Infinity, true, false, [3], {}, { valueOf: () => 4 }),
);

/** One entry, with the crafted values from the other retroactive specs. */
export const lineEntry = fc.oneof(
  { weight: 6, arbitrary: fc.record({ value: lineValue, label, tone }, { requiredKeys: [] }) },
  { weight: 2, arbitrary: fc.record({ value: lineValue, label, tone, color: fc.constantFrom('red', '#fff', 'url(x)'), extra: fc.anything() }, { requiredKeys: ['value'] }) },
  fc.constantFrom('junk', 7, null, undefined, true, [], [1], () => 1),
  fc.constantFrom(
    JSON.parse('{"__proto__":{"value":4,"tone":"danger"},"value":1}'),
    JSON.parse('{"value":2,"__proto__":{"polluted":true},"tone":"__proto__"}'),
    JSON.parse('{"value":3,"constructor":{"prototype":{"x":1}}}'),
  ),
);

/** Lists around the cap: 0, cap-1, cap, cap+1 and more. */
export const lineList = fc.oneof(
  fc.array(lineEntry, { maxLength: 8 }),
  fc.constantFrom(MAX_THRESHOLDS - 1, MAX_THRESHOLDS, MAX_THRESHOLDS + 1).chain((n) => fc.array(lineEntry, { minLength: n, maxLength: n })),
);

/** What is not a list. */
export const notAList = fc.constantFrom(undefined, null, 0, 'abc', true, {}, { length: 2, 0: { value: 1 }, 1: { value: 2 } }, JSON.parse('{"__proto__":[{"value":1}]}'));
