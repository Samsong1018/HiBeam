// First-look polish: the login page's demo panel decision (scripts/demo.js, pure part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DecideEntry, UNAVAILABLE_TEXT } = require('../Web/frontend/scripts/demo.js');

test('a failed or timed-out lookup (null) shows the unavailable message', () => {
    assert.equal(DecideEntry(null), 'unavailable');
    assert.equal(DecideEntry(undefined), 'unavailable');
});

test('a demo the server reports as off stays hidden', () => {
    assert.equal(DecideEntry({ enabled: false, boards: [] }), 'off');
});

test('a demo that is on shows the panel', () => {
    assert.equal(DecideEntry({ enabled: true, boards: [] }), 'show');
    assert.equal(DecideEntry({ enabled: true, boards: [{ id: 'a', name: 'A' }] }), 'show');
});

test('an enabled answer without a boards list is treated as unusable', () => {
    assert.equal(DecideEntry({ enabled: true }), 'unavailable');
});

test('the message is short and mentions signing up', () => {
    assert.match(UNAVAILABLE_TEXT, /unavailable/i);
    assert.match(UNAVAILABLE_TEXT, /sign up/i);
    assert.ok(UNAVAILABLE_TEXT.length < 100);
});
