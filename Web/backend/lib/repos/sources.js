'use strict';

const db = require('../db');

const exec = (ex) => ex || db;

// Columns for toSourceView. key_enc is never selected except by the *WithKey functions.
const VIEW_COLUMNS = 'id, name, type, status, key_last4, last_sync_at';

async function list(userId, ex) {
  return exec(ex).query(
    `SELECT ${VIEW_COLUMNS} FROM sources WHERE owner_id = ? ORDER BY created_at ASC, id ASC`,
    [userId]
  );
}

async function get(userId, id, ex) {
  const rows = await exec(ex).query(
    `SELECT ${VIEW_COLUMNS} FROM sources WHERE id = ? AND owner_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

// Includes key_enc, for test/preview calls only. Never pass the result to a view.
async function getWithKey(userId, id, ex) {
  const rows = await exec(ex).query(
    `SELECT ${VIEW_COLUMNS}, owner_id, key_enc FROM sources WHERE id = ? AND owner_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

// Owned sources among `ids`, with key_enc. Foreign and missing ids are simply absent.
async function getManyWithKey(userId, ids, ex) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  return exec(ex).query(
    `SELECT ${VIEW_COLUMNS}, owner_id, key_enc FROM sources WHERE owner_id = ? AND id IN (?)`,
    [userId, ids]
  );
}

// Returns the subset of `ids` owned by userId (for the dashboard binding check).
async function findOwnedIds(userId, ids, ex) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const rows = await exec(ex).query('SELECT id FROM sources WHERE owner_id = ? AND id IN (?)', [
    userId,
    ids,
  ]);
  return rows.map((r) => r.id);
}

async function create(userId, { id, name, type, keyEnc, keyLast4 }, ex) {
  await exec(ex).query(
    'INSERT INTO sources (id, owner_id, name, type, key_enc, key_last4) VALUES (?, ?, ?, ?, ?, ?)',
    [id, userId, name, type, keyEnc, keyLast4]
  );
  return id;
}

// Uploaded spreadsheet bytes (excel sources). Returns a Buffer or null.
async function getFile(userId, id, ex) {
  const rows = await exec(ex).query('SELECT file_data FROM sources WHERE id = ? AND owner_id = ?', [
    id,
    userId,
  ]);
  return rows[0] && rows[0].file_data ? rows[0].file_data : null;
}

// Replaces any earlier upload. Only excel sources take a file.
async function setFile(userId, id, buffer, ex) {
  const res = await exec(ex).query(
    "UPDATE sources SET file_data = ?, status = 'untested' WHERE id = ? AND owner_id = ? AND type = 'excel'",
    [buffer, id, userId]
  );
  return res.affectedRows > 0;
}

// ---- push sources ----

function parseRows(d) {
  if (typeof d === 'string') {
    try { return JSON.parse(d); } catch { return null; }
  }
  return d;
}

// A push source has no connection details; key_enc holds an encrypted "{}" and key_last4 a
// placeholder, because both columns are NOT NULL and the token must not leak through either.
async function createPush(userId, { id, name, keyEnc, keyLast4, tokenHash }, ex) {
  await exec(ex).query(
    "INSERT INTO sources (id, owner_id, name, type, key_enc, key_last4, push_token_hash) " +
      "VALUES (?, ?, ?, 'push', ?, ?, ?)",
    [id, userId, name, keyEnc, keyLast4, tokenHash]
  );
  return id;
}

// NOT owner-scoped, on purpose: the ingest endpoint is reached with a token, not a session, so
// the id is all it has. Returns only what authentication needs. Never pass it to a view.
async function getPushAuth(id, ex) {
  const rows = await exec(ex).query(
    'SELECT id, type, push_token_hash FROM sources WHERE id = ?',
    [id]
  );
  return rows[0] || null;
}

// Replaces the snapshot. `tokenHash` is the hash the caller authenticated with: the write only
// happens while it is still the stored one, so a token regenerated mid-upload can't finish the
// upload. Returns true when a push source matched.
async function savePush(id, rows, tokenHash, ex) {
  const res = await exec(ex).query(
    "UPDATE sources SET push_data = ?, push_received_at = NOW(3), status = 'ok', last_sync_at = NOW() " +
      "WHERE id = ? AND type = 'push' AND push_token_hash = ?",
    [JSON.stringify(rows), id, tokenHash]
  );
  return res.affectedRows > 0;
}

// The stored snapshot as { rows, receivedAt }, or null when nothing was ever pushed.
async function getPush(userId, id, ex) {
  const res = await exec(ex).query(
    "SELECT push_data, push_received_at FROM sources WHERE id = ? AND owner_id = ? AND type = 'push'",
    [id, userId]
  );
  const r = res[0];
  if (!r || r.push_data === null || r.push_data === undefined) return null;
  const rows = parseRows(r.push_data);
  return Array.isArray(rows) ? { rows, receivedAt: r.push_received_at } : null;
}

// New token for an owned push source. The old hash stops working at once. The stored rows stay,
// so the board keeps showing the last push until the agent is reconfigured.
async function setPushToken(userId, id, tokenHash, ex) {
  const res = await exec(ex).query(
    "UPDATE sources SET push_token_hash = ? WHERE id = ? AND owner_id = ? AND type = 'push'",
    [tokenHash, id, userId]
  );
  return res.affectedRows > 0;
}

// status: 'ok' | 'failed' | 'untested'. A successful test also sets last_sync_at.
async function setStatus(userId, id, status, ex) {
  const res = await exec(ex).query(
    "UPDATE sources SET status = ?, last_sync_at = IF(? = 'ok', NOW(), last_sync_at) " +
      'WHERE id = ? AND owner_id = ?',
    [status, status, id, userId]
  );
  return res.affectedRows > 0;
}

async function remove(userId, id, ex) {
  const res = await exec(ex).query('DELETE FROM sources WHERE id = ? AND owner_id = ?', [
    id,
    userId,
  ]);
  return res.affectedRows > 0;
}

module.exports = {
  list,
  get,
  getWithKey,
  getManyWithKey,
  findOwnedIds,
  create,
  getFile,
  setFile,
  createPush,
  getPushAuth,
  savePush,
  getPush,
  setPushToken,
  setStatus,
  remove,
};
