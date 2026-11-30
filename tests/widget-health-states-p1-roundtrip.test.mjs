// Feature: widget-health-states, Property 1: Timestamps round-trip
// **Validates: Requirements 1.1, 1.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseTime } from '../Web/frontend/scripts/editor/quiet.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
const MIN_MS = Date.UTC(2001, 8, 10);
const MAX_MS = Date.UTC(2099, 11, 31, 23, 59, 59, 999);

// the exact edges are listed on purpose: a plain range rarely lands on them
const instant = fc.oneof(
  fc.integer({ min: MIN_MS, max: MAX_MS }),
  fc.constantFrom(MIN_MS, MAX_MS, 1e12, 1e12 + 1, Date.UTC(2024, 1, 29, 23, 59, 59, 999), Date.UTC(2000 + 1, 11, 31, 23, 59, 59), Date.UTC(2100, 0, 1) - 1),
);
const offsetMin = fc.oneof(fc.integer({ min: -720, max: 840 }), fc.constantFrom(0, 60, -60, 330, -570, 840, -720));

// the wall-clock fields of `ms` seen from a zone `off` minutes east of UTC
function wall(ms, off) {
  const d = new Date(ms + off * 60000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds() };
}
const sign = (off) => (off < 0 ? '-' : '+');
const hhmm = (off, colon) => `${p2(Math.floor(Math.abs(off) / 60))}${colon ? ':' : ''}${p2(Math.abs(off) % 60)}`;

test('Property 1: ISO text with Z, with an offset, with a space or a fraction parses back to the instant', () => {
  fc.assert(fc.property(instant, offsetMin, fc.boolean(), fc.boolean(), (ms, off, colon, space) => {
    const whole = Math.floor(ms / 1000) * 1000;
    assert.equal(parseTime(new Date(ms).toISOString()), ms);
    const w = wall(whole, off);
    const body = `${w.y}-${p2(w.mo + 1)}-${p2(w.d)}${space ? ' ' : 'T'}${p2(w.h)}:${p2(w.mi)}:${p2(w.s)}`;
    assert.equal(parseTime(`${body}${sign(off)}${hhmm(off, colon)}`), whole);
    assert.equal(parseTime(`${wall(whole, 0).y}-${p2(wall(whole, 0).mo + 1)}-${p2(wall(whole, 0).d)}T${p2(wall(whole, 0).h)}:${p2(wall(whole, 0).mi)}Z`), Math.floor(whole / 60000) * 60000);
  }));
});

test('Property 1: nginx text with any zone parses back to the instant', () => {
  fc.assert(fc.property(instant, offsetMin, (ms, off) => {
    const whole = Math.floor(ms / 1000) * 1000;
    const w = wall(whole, off);
    const text = `${p2(w.d)}/${MON[w.mo]}/${w.y}:${p2(w.h)}:${p2(w.mi)}:${p2(w.s)} ${sign(off)}${hhmm(off, false)}`;
    assert.equal(parseTime(text), whole);
    // no zone means UTC
    const u = wall(whole, 0);
    assert.equal(parseTime(`${u.d}/${MON[u.mo].toUpperCase()}/${u.y}:${p2(u.h)}:${p2(u.mi)}:${p2(u.s)}`), whole);
  }));
});

test('Property 1: the same instant written in two zones gives the same value', () => {
  fc.assert(fc.property(instant, offsetMin, offsetMin, (ms, a, b) => {
    const whole = Math.floor(ms / 1000) * 1000;
    const iso = (off) => {
      const w = wall(whole, off);
      return `${w.y}-${p2(w.mo + 1)}-${p2(w.d)}T${p2(w.h)}:${p2(w.mi)}:${p2(w.s)}${sign(off)}${hhmm(off, true)}`;
    };
    assert.equal(parseTime(iso(a)), parseTime(iso(b)));
  }));
});

test('Property 1: epoch seconds and milliseconds, as numbers or digit strings', () => {
  fc.assert(fc.property(instant, (ms) => {
    const seconds = Math.floor(ms / 1000);
    for (const v of [ms, String(ms), ` ${ms} `]) assert.equal(parseTime(v), ms);
    for (const v of [seconds, String(seconds)]) assert.equal(parseTime(v), seconds * 1000);
  }));
});

test('Property 1: the seconds/milliseconds/none cut-offs sit at 1e9, 1e12 and 1e14', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 5 }), (delta) => {
    assert.equal(parseTime(1e9 + delta), (1e9 + delta) * 1000);
    assert.equal(parseTime(1e9 - 1 - delta), null);
    assert.equal(parseTime(1e12 - 1 - delta), (1e12 - 1 - delta) * 1000, 'just under 1e12 is seconds');
    assert.equal(parseTime(1e12 + delta), 1e12 + delta, '1e12 and up is milliseconds');
    assert.equal(parseTime(1e14 - 1 - delta), 1e14 - 1 - delta);
    assert.equal(parseTime(1e14 + delta), null, '1e14 and up is not a time');
    assert.equal(parseTime(String(1e9 - 1 - delta)), null);
    assert.equal(parseTime(String(1e14 + delta)), null);
  }));
});
