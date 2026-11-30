// Branded public view: boot wiring. Loads view/main.js against a small fake DOM, so a
// branding rule that is never called from boot() fails here (it once shipped that way).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAIN = pathToFileURL(path.join(import.meta.dirname, '../Web/frontend/scripts/view/main.js')).href;

class FakeNode {}
class FakeEl extends FakeNode {
  constructor(tag, classes = '', id = '') {
    super();
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.children = [];
    this.parent = null;
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.style = { setProperty() {} };
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.className = classes;
    this.classList = {
      add: (c) => { this.className = `${this.className} ${c}`.trim(); },
      remove: (c) => { this.className = this.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      toggle: (c, on) => { if (on) this.classList.add(c); else this.classList.remove(c); },
      contains: (c) => this.className.split(/\s+/).includes(c),
    };
  }
  get clientWidth() { return 1000; }
  get isConnected() { return this.parent !== null || this.tagName === 'BODY' || this.tagName === 'HEAD'; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'class') this.className = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  _adopt(kids) { kids.forEach((k) => { if (k instanceof FakeEl) { k.remove(); k.parent = this; } }); }
  append(...kids) { this._adopt(kids); this.children.push(...kids); }
  prepend(...kids) { this._adopt(kids); this.children.unshift(...kids); }
  before(...kids) { const p = this.parent; kids.forEach((k) => { k.parent = p; }); p.children.splice(p.children.indexOf(this), 0, ...kids); }
  replaceChildren(...kids) { this.children.forEach((c) => { if (c instanceof FakeEl) c.parent = null; }); this.children = []; this.append(...kids); }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  matches(sel) {
    if (sel.startsWith('#')) return this.id === sel.slice(1);
    if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
    if (sel === 'link[rel~="icon"]') return this.tagName === 'LINK' && /\bicon\b/.test(this.attrs.rel || this.rel || '');
    return this.tagName === sel.toUpperCase();
  }
  _all() { return this.children.filter((c) => c instanceof FakeEl).flatMap((c) => [c, ...c._all()]); }
  querySelectorAll(selector) {
    return selector.split(',').flatMap((one) => {
      const parts = one.trim().split(/\s+/);
      let scope = [this];
      parts.forEach((part) => { scope = [...new Set(scope.flatMap((s) => s._all().filter((e) => e.matches(part))))]; });
      return scope;
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() {}
  select() {}
  showModal() {}
  close() {}
}

function buildPage() {
  const root = new FakeEl('html');
  const head = new FakeEl('head');
  const body = new FakeEl('body');
  root.append(head, body);
  const el = (tag, cls, id, parent = body) => { const e = new FakeEl(tag, cls, id); parent.append(e); return e; };
  el('header', 'site-header');
  el('footer', 'site-footer');
  el('a', 'view-back');
  const viewer = el('main', '', 'viewer');
  const heading = el('div', 'view-heading', '', viewer);
  el('p', 'eyebrow', '', heading);
  el('h1', '', 'view-title', heading);
  el('p', '', 'view-updated', heading);
  el('button', '', 'visibility-pill', heading);
  const actions = el('div', 'view-actions', '', viewer);
  el('button', '', 'share-btn', actions);
  el('button', '', 'export-btn', actions);
  el('a', '', 'edit-link', actions);
  el('div', '', 'board', viewer);
  const dialog = el('dialog', '', 'share-dialog');
  ['share-switch-row', 'visibility-switch', 'share-hint', 'share-url', 'copy-btn'].forEach((id) => el('div', '', id, dialog));
  return { root, head, body };
}

async function bootView({ url, definition, owner = false }) {
  const { root, head, body } = buildPage();
  const find = (sel) => root.querySelector(sel);
  const u = new URL(url);
  const saved = {};
  const set = (k, v) => { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  set('Node', FakeNode);
  set('HTMLElement', FakeEl);
  set('ResizeObserver', class { observe() {} });
  set('window', { location: { href: u.href, pathname: u.pathname, search: u.search, assign() {} }, matchMedia: () => ({ addEventListener() {} }) });
  set('document', {
    title: '', head, body, documentElement: root,
    createElement: (t) => new FakeEl(t),
    createElementNS: (ns, t) => new FakeEl(t),
    getElementById: (id) => root.querySelector(`#${id}`),
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => root.querySelectorAll(s),
    addEventListener() {}, removeEventListener() {},
  });
  const json = (status, data) => ({ ok: status < 400, status, json: async () => (status < 400 ? { success: true, data } : { success: false, error: 'no' }) });
  set('fetch', async (p) => {
    if (owner) {
      if (p.startsWith('/api/dashboards/')) return json(200, { id: 'abc', definition, isOwner: true, public: true, updatedAt: null });
      return json(200, []);
    }
    if (p.startsWith('/api/public/dashboards/')) return json(200, { id: 'abc', definition, updatedAt: null });
    return json(401);
  });
  const realSetInterval = globalThis.setInterval;
  set('setInterval', () => 0);
  try {
    await import(`${MAIN}?case=${Math.random()}`);
    for (let i = 0; i < 50 && !root.dataset.boardRendered; i += 1) await new Promise((r) => setImmediate(r));
    assert.equal(root.dataset.boardRendered, 'true', 'boot finished');
    return { find, body, doc: globalThis.document };
  } finally {
    Object.entries(saved).forEach(([k, d]) => { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; });
    globalThis.setInterval = realSetInterval;
  }
}

const BOARD = { name: 'Homelab Ops', grid: { columns: 48, showGrid: true }, widgets: [] };
const BRANDED = { ...BOARD, branding: { enabled: true, title: 'crypt-01 status' } };

test('signed out, branded: HiBeam chrome is removed and the branding title shows', async () => {
  const { find, doc } = await bootView({ url: 'https://x.test/view/abc', definition: BRANDED });
  assert.equal(doc.title, 'crypt-01 status');
  assert.equal(find('#view-title').textContent, 'crypt-01 status');
  ['#visibility-pill', '#share-btn', '#export-btn', '#edit-link', '#share-dialog', '.site-header', '.site-footer']
    .forEach((sel) => assert.equal(find(sel), null, `${sel} is removed`));
});

test('signed out, branding off: title and controls are unchanged', async () => {
  const { find, doc } = await bootView({ url: 'https://x.test/view/abc', definition: BOARD });
  assert.equal(doc.title, 'Homelab Ops · HiBeam');
  assert.ok(find('#visibility-pill') && find('#share-btn') && find('#export-btn'));
});

test('owner, branded: preview link and bar carry ?preview=branded', async () => {
  const off = await bootView({ url: 'https://x.test/view/abc?x=1', definition: BRANDED, owner: true });
  assert.equal(new URL(off.find('#preview-link').attrs.href).searchParams.get('preview'), 'branded');
  assert.ok(off.find('#share-btn'), 'owner keeps controls');
  const on = await bootView({ url: 'https://x.test/view/abc?x=1&preview=branded', definition: BRANDED, owner: true });
  const exit = on.find('.preview-bar').querySelectorAll('a')[0];
  assert.equal(exit.attrs.href, 'https://x.test/view/abc?x=1');
  assert.equal(on.find('#share-btn'), null);
});
