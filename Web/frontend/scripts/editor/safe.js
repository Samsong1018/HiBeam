// ============================================================
// SAFE READS OF UNTRUSTED VALUES
// A saved board or a source row is JSON, so a value can be an object like
// {"toString":{}} or {"valueOf":{}}. Number() and String() throw a TypeError
// on those. These two helpers give NaN / a fallback text instead.
// Covered by tests/quiet.test.mjs.
// ============================================================

/** Number(value), or NaN when the value can't be read as a number. */
export function safeNumber(value) {
  try {
    return Number(value);
  } catch {
    return NaN;
  }
}

/** String(value), or `fallback` when the value can't be read as text. */
export function safeText(value, fallback = '') {
  try {
    return String(value);
  } catch {
    return fallback;
  }
}
