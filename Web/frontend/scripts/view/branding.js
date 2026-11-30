// ============================================================
// BRANDED PUBLIC VIEW · pure rules, no DOM
// brandingMode decides what the view page shows. A visitor who is not the
// owner never gets a control, whatever the URL says. Covered by
// tests/branded-public-view-*.test.mjs.
// ============================================================
const LOGO_URL_MAX = 2048;
const LOGO_DATA_MAX = 65536;
const LOGO_DATA_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const LOGO_BAD_CHARS_RE = /[\s\u0000-\u001f\u007f]/;
// Same rule as the server's IsValidLogoUrl (defence in depth: the server judged it on save).
export function isValidLogoUrl(value) {
  if (typeof value !== 'string') return false;
  if (value.startsWith('data:')) return value.length <= LOGO_DATA_MAX && LOGO_DATA_RE.test(value);
  if (value.length === 0 || value.length > LOGO_URL_MAX || LOGO_BAD_CHARS_RE.test(value)) return false;
  let url;
  try { url = new URL(value); } catch (err) { return false; }
  return url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === '';
}
/**
 * { branding, isOwner, preview } ->
 * { branded, showChrome, showControls, title, logoUrl, showPreviewBar, showPreviewToggle }
 * `title` is the branding title or null; the caller falls back to the board name.
 */
export function brandingMode({ branding, isOwner = false, preview = false } = {}) {
  const enabled = branding?.enabled === true;
  const owner = isOwner === true;
  const previewing = preview === true;
  const branded = enabled && (!owner || previewing);
  const title = enabled && typeof branding.title === 'string' && branding.title.trim() !== '' ? branding.title.trim() : null;
  return {
    branded,
    showChrome: !branded,
    showControls: !branded,
    title: branded ? title : null,
    logoUrl: branded && isValidLogoUrl(branding.logoUrl) ? branding.logoUrl : null,
    showPreviewToggle: owner && enabled && !previewing,
    showPreviewBar: owner && enabled && previewing,
  };
}
