// Feature: widget-health-states, Property 2: Parsing is total and refuses impossible dates
// **Validates: Requirements 1.2, 1.3, 1.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseTime } from '../Web/frontend/scripts/editor/quiet.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
// independent of quiet.js: day 0 of the next month is the last day of this one
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

const year = fc.oneof(fc.integer({ min: 2001, max: 2099 }), fc.constantFrom(2000, 2004, 2024, 2028, 2100, 2200, 2400));
const month = fc.integer({ min: 0, max: 11 });

const iso = (y, mo, d, h = 12, mi = 0, s = 0) => `${y}-${p2(mo + 1)}-${p2(d)}T${p2(h)}:${p2(mi)}:${p2(s)}Z`;
const clf = (y, mo, d, h = 12, mi = 0, s = 0) => `${p2(d)}/${MON[mo]}/${y}:${p2(h)}:${p2(mi)}:${p2(s)} +0000`;

test('Property 2: parseTime never throws and gives null or a finite number', () => {
  const weird = fc.oneof(
    fc.anything(), fc.string(), fc.double(), fc.integer(), fc.constantFrom(NaN, Infinity, -Infinity, -0, '', '   ', '1e9', '0x10', '2026-', 'T', '9'.repeat(400)),
    fc.array(fc.anything()), fc.object(), fc.date({ noInvalidDate: false }),
    fc.string().map((t) => `2026-11-24T${t}`), fc.string().map((t) => `24/Nov/2026:${t}`),
  );
  fc.assert(fc.property(weird, (v) => {
    const out = parseTime(v);
    assert.ok(out === null || Number.isFinite(out), `got ${out}`);
  }));
});

test('Property 2: a day that is not in its month gives null, the last real day parses', () => {
  fc.assert(fc.property(year, month, fc.integer({ min: 1, max: 40 }), (y, mo, extra) => {
    const last = dim(y, mo);
    const bad = Math.min(99, last + extra);
    for (const make of [iso, clf]) {
      assert.notEqual(parseTime(make(y, mo, last)), null, `${make(y, mo, last)} exists`);
      assert.equal(parseTime(make(y, mo, bad)), null, `${make(y, mo, bad)} does not exist`);
    }
    assert.equal(parseTime(`${y}-${p2(mo + 1)}-${p2(bad)}`), null);
    assert.notEqual(parseTime(`${y}-${p2(mo + 1)}-${p2(last)}`), null);
  }));
});

test('Property 2: day 0 and month 0 or above 12 give null', () => {
  fc.assert(fc.property(year, fc.oneof(fc.constantFrom(0, 13), fc.integer({ min: 13, max: 99 })), (y, badMonth) => {
    assert.equal(parseTime(`${y}-${p2(badMonth)}-10T12:00:00Z`), null);
    assert.equal(parseTime(`${y}-${p2(badMonth)}-10`), null);
    assert.equal(parseTime(`${y}-01-00`), null);
    assert.equal(parseTime(clf(y, 0, 0)), null);
  }));
});

test('Property 2: an hour above 23, or a minute or second above 59, gives null', () => {
  const limit = (top) => fc.oneof(fc.constant(top + 1), fc.integer({ min: top + 1, max: 99 }));
  fc.assert(fc.property(year, month, limit(23), limit(59), limit(59), (y, mo, h, mi, s) => {
    // 24:00:00 is end of day in ISO and stays valid, so start at 25 for hours
    assert.equal(parseTime(iso(y, mo, 1, Math.max(h, 25))), null);
    assert.equal(parseTime(iso(y, mo, 1, 12, mi)), null);
    assert.equal(parseTime(iso(y, mo, 1, 12, 0, s)), null);
    assert.equal(parseTime(clf(y, mo, 1, h)), null);
    assert.equal(parseTime(clf(y, mo, 1, 12, mi)), null);
    assert.equal(parseTime(clf(y, mo, 1, 12, 0, s)), null);
  }));
  // the top of each range is fine
  fc.assert(fc.property(year, month, (y, mo) => {
    assert.notEqual(parseTime(iso(y, mo, 1, 23, 59, 59)), null);
    assert.notEqual(parseTime(clf(y, mo, 1, 23, 59, 59)), null);
  }));
});

test('Property 2: text with no full date gives null', () => {
  const noDate = fc.oneof(
    fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([h, m]) => `${p2(h)}:${p2(m)}`),
    fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }), fc.integer({ min: 0, max: 59 })).map(([h, m, s]) => `${p2(h)}:${p2(m)}:${p2(s)}`),
    fc.integer({ min: 0, max: 999999999 }), // numbers below 1e9 are not times
    fc.integer({ min: 0, max: 999999999 }).map(String),
    fc.constantFrom('', ' ', '\t', 'Nov', 'yesterday', 'N/A', 'cpu 42%'),
    fc.constantFrom(null, undefined, true, false, {}, [], [1e12]),
  );
  fc.assert(fc.property(noDate, (v) => assert.equal(parseTime(v), null)));
});
