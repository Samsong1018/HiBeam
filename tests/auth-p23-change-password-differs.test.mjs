// Feature: auth-account-endpoints, Property 23: A new password equal to the current one is rejected
// **Validates: Requirements 9.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validateChangePassword } = require('../Web/backend/lib/validators.js');

// 10 to 72 bytes, with multi-byte characters mixed in.
const validPassword = fc.array(fc.constantFrom('a', 'Z', '7', ' ', '!', 'é', '€', '日', '😀'), { minLength: 1, maxLength: 60 })
  .map((a) => a.join(''))
  .filter((s) => {
    const n = Buffer.byteLength(s, 'utf8');
    return n >= 10 && n <= 72;
  });

test('Property 23: newPassword equal to currentPassword fails on newPassword only', () => {
  fc.assert(fc.property(validPassword, (p) => {
    const r = validateChangePassword({ currentPassword: p, newPassword: p });
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(r.fields), ['newPassword']);
  }));
});

test('Property 23: two different valid passwords are accepted unchanged', () => {
  fc.assert(fc.property(validPassword, validPassword, (a, b) => {
    fc.pre(a !== b);
    const r = validateChangePassword({ currentPassword: a, newPassword: b });
    assert.equal(r.ok, true);
    assert.deepEqual(r.value, { currentPassword: a, newPassword: b });
  }));
});

test('an unchanged password is rejected even when it is the shortest valid one', () => {
  const r = validateChangePassword({ currentPassword: '0123456789', newPassword: '0123456789' });
  assert.equal(r.ok, false);
  assert.match(r.fields.newPassword, /differ/);
});
