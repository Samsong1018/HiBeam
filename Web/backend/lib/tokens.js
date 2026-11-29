'use strict';

const crypto = require('crypto');

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

// 32 random bytes; only tokenHash should be persisted.
function createToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

// Hashed with a value no real token can produce, so checking a source that has no hash costs the
// same as checking one that does.
const NO_TOKEN_HASH = hashToken('no-token-is-stored-for-this-source');

/*
  True when pToken hashes to pStoredHash (hex SHA-256). Compares the two 32-byte digests with
  timingSafeEqual. A missing or malformed stored hash is compared against NO_TOKEN_HASH and the
  answer is forced to false, so the work done doesn't reveal whether a source exists.
*/
function tokenMatches(pToken, pStoredHash) {
  const tmpGot = Buffer.from(hashToken(typeof pToken === 'string' ? pToken : ''), 'hex');
  const tmpValid = typeof pStoredHash === 'string' && /^[0-9a-f]{64}$/.test(pStoredHash);
  const tmpWant = Buffer.from(tmpValid ? pStoredHash : NO_TOKEN_HASH, 'hex');
  const tmpEqual = crypto.timingSafeEqual(tmpGot, tmpWant);
  return tmpValid && tmpEqual;
}

function createResetToken(now = Date.now()) {
  return { ...createToken(), expiresAt: new Date(new Date(now).getTime() + RESET_TOKEN_TTL_MS) };
}

function createEmailToken(now = Date.now()) {
  return { ...createToken(), expiresAt: new Date(new Date(now).getTime() + EMAIL_TOKEN_TTL_MS) };
}

module.exports = {
  RESET_TOKEN_TTL_MS,
  EMAIL_TOKEN_TTL_MS,
  hashToken,
  createToken,
  tokenMatches,
  createResetToken,
  createEmailToken,
};
