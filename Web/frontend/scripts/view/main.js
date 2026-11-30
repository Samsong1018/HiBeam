// ============================================================
// VIEW DASHBOARD · entry point
// /view/<id>  → read-only render of a saved dashboard
//
// Reuses the editor's api, model, source registry and widget renderer,
// so a dashboard looks the same here as it does on the canvas.
// ============================================================

import { h, toast, clear } from '../editor/dom.js';
import { api, ID_RE } from '../editor/api.js';
import { normalizeDashboard } from '../editor/model.js';
import { createSourceRegistry } from '../editor/sources.js';
import { renderWidget } from '../editor/widget-render.js';
import { WIDGET_TYPES, isDataWidget } from '../editor/widget-types.js';
import { readingOrder, placement, cellSize, updatedLabel } from './layout.js';
import { createPublicRegistry } from './public-registry.js';
import { WireExportButton } from './export.js';
import { toTemplate } from '../editor/template.js';
import { brandingMode } from './branding.js';

const $ = (sel) => document.querySelector(sel);

const els = {
  viewer: $('#viewer'),
  title: $('#view-title'),
  updated: $('#view-updated'),
  pill: $('#visibility-pill'),
  share: $('#share-btn'),
  export: $('#export-btn'),
  edit: $('#edit-link'),
  actions: $('.view-actions'),
  board: $('#board'),
  dialog: $('#share-dialog'),
  switchRow: $('#share-switch-row'),
  switch: $('#visibility-switch'),
  hint: $('#share-hint'),
  url: $('#share-url'),
  copy: $('#copy-btn'),
};

const EMPTY_TEXT = 'No data connected to this widget yet.';

// ------------------------------------------------------------
// Fatal states (bad id, not found, load failed)
// ------------------------------------------------------------
function showFatal(title, detail) {
  document.title = `${title} · HiBeam`;
  els.viewer.replaceChildren(h('div', { class: 'view-fatal' },
    h('p', { class: 'eyebrow' }, 'Dashboard'),
    h('h1', {}, title),
    h('p', {}, detail),
    h('a', { class: 'btn btn-primary', href: '/' }, 'Back to dashboards')));
  els.viewer.removeAttribute('aria-busy');
  window.DashTheme?.board(null);
  markRendered();
}

// ------------------------------------------------------------
// Board
// ------------------------------------------------------------
function createBoard(dash, registry) {
  const instances = []; // { content, widget, cleanup, renders }

  function render(inst) {
    inst.cleanup();
    inst.cleanup = () => {};
    const ticket = ++inst.renders;
    const retry = () => {
      inst.widget.config.bindings.forEach((b) => registry.invalidate(b.sourceId));
      render(inst);
    };
    return renderWidget(inst.content, inst.widget, registry, () => ticket === inst.renders, { emptyText: EMPTY_TEXT, readOnly: true, retry })
      .then((cleanup) => {
        if (ticket === inst.renders) inst.cleanup = cleanup;
        else cleanup();
      });
  }

  // Refresh without the skeleton flash: fetch first, keep the old chart up,
  // then redraw. Rows are cached by then, so renderWidget paints in one go.
  function refresh(inst) {
    const ticket = inst.renders;
    Promise.all(inst.widget.config.bindings.map((b) => registry.rows(b.sourceId)))
      .catch(() => {}) // renderWidget shows the error state itself
      .then(() => { if (ticket === inst.renders) render(inst); });
  }

  els.board.style.setProperty('--cols', dash.grid.columns);
  const firstRenders = [];
  readingOrder(dash.widgets).forEach((widget, i) => {
    const label = `${WIDGET_TYPES[widget.type].label}${widget.config.title ? `: ${widget.config.title}` : ''}`;
    const content = h('article', { class: 'widget', dataset: { type: widget.type }, 'aria-label': label });
    const item = h('div', { class: 'board-item', dataset: { type: widget.type } }, content);
    Object.assign(item.style, placement(widget));
    item.style.setProperty('--w', widget.w);
    item.style.setProperty('--h', widget.h);
    item.style.setProperty('--i', Math.min(i, 12));
    els.board.append(item);
    const inst = { content, widget, cleanup: () => {}, renders: 0 };
    instances.push(inst);
    firstRenders.push(render(inst));
  });
  // every widget has drawn its data, error or empty state: headless screenshots wait for this
  Promise.allSettled(firstRenders).then(markRendered);

  // square cells track the board's width
  const fit = () => els.board.style.setProperty('--cell', `${cellSize(els.board.clientWidth, dash.grid.columns)}px`);
  new ResizeObserver(fit).observe(els.board);
  fit();

  // widgets with a refresh interval refetch their sources while the tab is visible.
  // One timer per interval, so widgets sharing a source share one request.
  const byInterval = new Map(); // seconds -> instances
  instances
    .filter((inst) => isDataWidget(inst.widget.type) && inst.widget.config.refresh > 0)
    .forEach((inst) => {
      const secs = inst.widget.config.refresh;
      byInterval.set(secs, [...(byInterval.get(secs) || []), inst]);
    });
  byInterval.forEach((group, secs) => {
    const sourceIds = new Set(group.flatMap((inst) => inst.widget.config.bindings.map((b) => b.sourceId)));
    setInterval(() => {
      if (document.hidden) return;
      sourceIds.forEach((id) => registry.invalidate(id));
      group.forEach(refresh);
    }, secs * 1000);
  });

  return {
    rerenderAll: () => instances.forEach(render),
  };
}

// Set once the board shows its final first paint (widgets, empty state or a
// fatal message). The MCP screenshot_dashboard tool waits for it.
function markRendered() {
  document.documentElement.dataset.boardRendered = 'true';
}

function showEmpty(canEdit, editHref) {
  els.board.classList.add('is-empty');
  els.board.append(h('div', { class: 'board-empty' },
    h('p', { class: 'board-empty-title' }, 'Nothing on this dashboard yet'),
    h('p', {}, canEdit ? 'Add charts, numbers and notes in the editor and they\'ll show up here.' : 'The owner hasn\'t added anything yet.'),
    canEdit && h('a', { class: 'btn btn-primary', href: editHref }, 'Open the editor')));
}

// ------------------------------------------------------------
// Sharing + visibility
// ------------------------------------------------------------
function createSharing({ id, isOwner, initialPublic }) {
  let isPublic = initialPublic;
  let busy = false;

  els.url.value = new URL(`/view/${encodeURIComponent(id)}`, window.location.href).href;
  els.switchRow.hidden = !isOwner;

  function paint() {
    els.pill.dataset.public = String(isPublic);
    els.pill.textContent = isPublic ? 'Public' : 'Private';
    els.pill.title = isOwner ? 'Change who can see this' : '';
    els.switch.setAttribute('aria-checked', String(isPublic));
    els.hint.textContent = isPublic
      ? 'On. They can view it, only you can edit.'
      : 'Off. Only you can open it.';
  }

  async function toggle() {
    if (busy) return;
    busy = true;
    const next = !isPublic;
    isPublic = next; // optimistic
    paint();
    els.switch.disabled = true;
    try {
      await api.setVisibility(id, next);
      toast(next ? 'Dashboard is public' : 'Dashboard is private');
    } catch (err) {
      isPublic = !next;
      paint();
      toast(err?.message ? `Couldn't change visibility · ${err.message}` : 'Couldn\'t change visibility', true);
    } finally {
      els.switch.disabled = false;
      busy = false;
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(els.url.value);
      toast(isPublic ? 'Link copied' : 'Link copied · it only works for you while private');
    } catch (err) {
      els.url.focus();
      els.url.select();
      toast('Press Ctrl+C to copy the link');
    }
  }

  const open = () => {
    els.dialog.showModal();
    els.url.select();
  };

  els.share.addEventListener('click', open);
  els.pill.addEventListener('click', () => { if (isOwner) open(); });
  els.pill.disabled = !isOwner;
  els.switch.addEventListener('click', toggle);
  els.copy.addEventListener('click', copy);
  els.dialog.querySelectorAll('[data-close-dialog]').forEach((b) => b.addEventListener('click', () => els.dialog.close()));
  els.dialog.addEventListener('click', (e) => { if (e.target === els.dialog) els.dialog.close(); }); // backdrop

  paint();
}

// ------------------------------------------------------------
// Loading: owner first, public link second
// ------------------------------------------------------------
// The owner route answers 401 (no session) or 404 (someone else's or missing).
// Either way the id might be a public dashboard, so try the public route before
// giving up. If that's a 404 too, surface the owner route's error: a signed-out
// visitor still lands on the login page for their own private dashboards.
//
// The session cookie is HttpOnly, so the page can't see it. The server reports whether the request
// carried one in <meta name="hibeam-session">. "0" means no cookie, so go straight to the public
// route and skip a failing request in the console. "1" or a missing tag keeps the owner-first order.
async function loadDashboard(id) {
  const registry = createSourceRegistry();
  let publicRaw = null;
  if (document.querySelector('meta[name="hibeam-session"]')?.content === '0') {
    try { publicRaw = await api.getPublicDashboard(id); } catch (err) { /* private or missing: the owner route decides below */ }
  }
  if (publicRaw) {
    return {
      raw: { ...publicRaw, isOwner: false },
      registry: createPublicRegistry(() => api.getPublicDashboardData(id)),
      signedIn: false,
    };
  }
  try {
    const [raw] = await Promise.all([api.getDashboard(id), registry.load()]);
    return { raw, registry, signedIn: true };
  } catch (ownerErr) {
    if (ownerErr?.status !== 401 && ownerErr?.status !== 404) throw ownerErr;
    let raw;
    try {
      raw = await api.getPublicDashboard(id);
    } catch (publicErr) {
      throw publicErr?.status === 404 ? ownerErr : publicErr;
    }
    // never trust a flag to grant owner controls on the public path
    // 401 = no session; 404 = signed in, just not the owner
    return {
      raw: { ...raw, isOwner: false },
      registry: createPublicRegistry(() => api.getPublicDashboardData(id)),
      signedIn: ownerErr.status !== 401,
    };
  }
}

// ------------------------------------------------------------
// Signed-out visitors on a public link
// ------------------------------------------------------------
// Dashboards / Account / Sign Out mean nothing without a session, so the header,
// footer and back arrow point to the login page instead.
function showSignedOutNav() {
  const loginItem = () => {
    const a = document.createElement('a');
    a.href = '/login';
    a.textContent = 'Log in';
    const li = document.createElement('li');
    li.append(a);
    return li;
  };
  document.querySelectorAll('.nav-links, .footer-links').forEach((list) => list.replaceChildren(loginItem()));
  document.querySelectorAll('.site-logo').forEach((logo) => { logo.href = '/login'; });
  document.querySelector('.view-back')?.remove();
}

// ------------------------------------------------------------
// Branded public view
// ------------------------------------------------------------
// Non-owners get the board without HiBeam chrome. The nodes are removed, not hidden,
// so the controls are absent even if the stylesheet fails to load.
function applyBranding(mode, boardName, previewHref) {
  document.body.classList.toggle('is-branded', mode.branded);
  if (mode.branded) {
    ['.site-header', '.site-footer', '.view-back', '.view-heading .eyebrow', '#visibility-pill',
      '#share-btn', '#export-btn', '#edit-link', '#share-dialog'].forEach((sel) => document.querySelector(sel)?.remove());
    const title = mode.title || boardName;
    document.title = title;
    els.title.textContent = title;
    if (mode.logoUrl) {
      els.title.before(h('img', { class: 'brand-logo', src: mode.logoUrl, alt: title, referrerpolicy: 'no-referrer' }));
      document.querySelectorAll('link[rel~="icon"]').forEach((link) => link.remove());
      const icon = document.createElement('link');
      icon.rel = 'icon';
      icon.referrerPolicy = 'no-referrer';
      icon.href = mode.logoUrl;
      document.head.append(icon);
    }
  }
  if (mode.showPreviewToggle) {
    els.actions.prepend(h('a', { class: 'btn btn-ghost', id: 'preview-link', href: previewHref(true) }, 'Preview branded view'));
  }
  if (mode.showPreviewBar) {
    document.body.prepend(h('div', { class: 'preview-bar', role: 'region', 'aria-label': 'Preview' },
      h('span', {}, 'Previewing the branded view. This is what visitors see.'),
      h('a', { class: 'btn btn-ghost btn-sm', href: previewHref(false) }, 'Exit preview')));
  }
}
// /view/<id> -> '<id>'; anything else -> null. A malformed escape gives '' (fails ID_RE).
function idFromPath() {
  const segment = window.location.pathname.split('/')[2];
  if (!segment) return null;
  try { return decodeURIComponent(segment); } catch (err) { return ''; }
}

// ------------------------------------------------------------
async function boot() {
  const rawId = idFromPath();
  if (!rawId || !ID_RE.test(rawId)) {
    showFatal('Dashboard not found', 'That link doesn\'t point to a dashboard.');
    return;
  }

  let loaded;
  try {
    loaded = await loadDashboard(rawId);
  } catch (err) {
    if (err?.status === 401) { window.location.assign('/login'); return; }
    const notFound = err?.status === 404 || err?.status === 403;
    showFatal(notFound ? 'Dashboard not found' : 'Couldn\'t load this dashboard',
      notFound ? 'It may have been deleted, or it\'s private.' : 'Something went wrong. Try again in a moment.');
    return;
  }
  const { raw, registry, signedIn } = loaded;
  const params = new URLSearchParams(window.location.search);
  const mode = brandingMode({
    branding: (raw?.definition ?? raw)?.branding,
    isOwner: raw?.isOwner === true,
    preview: params.get('preview') === 'branded',
  });
  if (!signedIn && !mode.branded) showSignedOutNav();

  // backend returns { id, definition, updatedAt }; a bare definition is accepted too
  const dash = normalizeDashboard(raw?.definition ?? raw);
  const isOwner = raw?.isOwner === true; // missing flag = read-only, never show owner controls by default
  const editHref = `/edit/${encodeURIComponent(rawId)}`;

  document.title = `${dash.name} · HiBeam`;
  els.title.textContent = dash.name;
  window.DashTheme?.board(dash.theme);
  const updatedAt = raw?.updatedAt ? new Date(raw.updatedAt) : null;
  const paintUpdated = () => {
    const count = `${dash.widgets.length} widget${dash.widgets.length === 1 ? '' : 's'}`;
    els.updated.textContent = [updatedAt && updatedLabel(updatedAt), count].filter(Boolean).join(' · ');
  };
  paintUpdated();
  setInterval(paintUpdated, 60000);

  if (isOwner) {
    els.edit.href = editHref;
    els.edit.hidden = false;
  } else {
    els.edit.remove();
  }

  createSharing({ id: rawId, isOwner, initialPublic: raw?.public === true });

  // Export button: available once the board is in a known state.
  WireExportButton(els.export, els.board, () => dash.name,
    () => toTemplate(dash, (sourceId) => registry.byId(sourceId)?.name || null).definition);

  // Last of the wiring: a branded view removes nodes that createSharing and the export button just used.
  const previewHref = (on) => {
    const url = new URL(window.location.href);
    if (on) url.searchParams.set('preview', 'branded'); else url.searchParams.delete('preview');
    return url.href;
  };
  applyBranding(mode, dash.name, previewHref);

  clear(els.board);
  if (!dash.widgets.length) {
    showEmpty(isOwner, editHref);
    markRendered();
  } else {
    const board = createBoard(dash, registry);
    // charts read colours from CSS tokens, so redraw on theme change
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', board.rerenderAll);
    new MutationObserver(board.rerenderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  els.viewer.removeAttribute('aria-busy');
  els.viewer.classList.add('is-ready');
}

boot();
