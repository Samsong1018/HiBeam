// Feature: widget-health-states, Property 5: Wording
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ageText, quietText } from '../Web/frontend/scripts/editor/quiet.js';

const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// the unit edges are listed on purpose
const age = fc.oneof(
  fc.integer({ min: 0, max: 400 * DAY }),
  fc.constantFrom(0, 1, MIN - 1, MIN, MIN + 1, HOUR - 1, HOUR, HOUR + 1, 48 * HOUR - 1, 48 * HOUR, 48 * HOUR + 1, 49 * HOUR, 72 * HOUR - 1, 72 * HOUR),
);

function expectedAge(ms) {
  if (ms < MIN) return 'under a minute';
  if (ms < HOUR) return `${Math.floor(ms / MIN)} min`;
  if (ms < 48 * HOUR) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.floor(ms / DAY)} days`;
}

test('Property 5: ageText uses the unit for its size and rounds down', () => {
  fc.assert(fc.property(age, (ms) => assert.equal(ageText(ms), expectedAge(ms))));
});

test('Property 5: a negative age reads as zero', () => {
  fc.assert(fc.property(fc.integer({ min: -400 * DAY, max: -1 }), (ms) => assert.equal(ageText(ms), 'under a minute')));
});

test('Property 5: ageText never shrinks as the age grows', () => {
  const lowerBoundMin = (text) => {
    if (text === 'under a minute') return 0;
    const [n, unit] = text.split(' ');
    return Number(n) * (unit === 'min' ? 1 : unit === 'h' ? 60 : 1440);
  };
  fc.assert(fc.property(age, age, (a, b) => {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    assert.ok(lowerBoundMin(ageText(lo)) <= lowerBoundMin(ageText(hi)), `${lo} -> ${ageText(lo)}, ${hi} -> ${ageText(hi)}`);
  }));
});

test('Property 5: quietText has the right title, start and ending', () => {
  const now = Date.UTC(2026, 10, 24, 12);
  const reason = fc.oneof(fc.constantFrom('stale', 'unreachable'), fc.string());
  fc.assert(fc.property(reason, age.filter((a) => a < now), (r, ms) => {
    const out = quietText(r, now - ms, now);
    assert.equal(out.title, 'Gone quiet');
    assert.ok(out.detail.startsWith(r === 'unreachable' ? "Can't reach the source" : 'No new rows'), out.detail);
    assert.ok(out.detail.endsWith(`last heard ${expectedAge(ms)} ago`), out.detail);
    assert.equal(out.detail.split(' · ').length, 2);
  }));
});

test('Property 5: with no time it says "no word yet"', () => {
  fc.assert(fc.property(fc.constantFrom('stale', 'unreachable'), fc.constantFrom(null, undefined, 0), fc.integer(), (r, seen, now) => {
    const out = quietText(r, seen, now);
    assert.ok(out.detail.endsWith('no word yet'), out.detail);
    assert.ok(!out.detail.includes('last heard'));
  }));
});
