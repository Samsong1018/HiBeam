// A small fake of the DOM members fit-rows.js touches, for the fitRows property tests.
// It models one browser behaviour that matters: the "+N more" button takes space from the box
// while it is visible, so the box's clientHeight is smaller then.
// It is a model, not a browser. It does not measure pixels.
import { fitRows } from '../Web/frontend/scripts/editor/fit-rows.js';

export function makeBox({ heights, room, head = 0, buttonHeight = 0, rowSelector = 'tbody tr', headSelector = 'thead' }) {
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  globalThis.requestAnimationFrame = (fn) => { fn(); return 0; };

  const rows = heights.map((offsetHeight) => ({ hidden: false, offsetHeight }));
  const classes = new Set();
  const listeners = [];
  const box = {
    room,
    rows,
    classes,
    observers,
    more: {
      hidden: true,
      textContent: '',
      addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
    },
    click() { listeners.forEach((fn) => fn()); },
    resize(newRoom) { if (newRoom !== undefined) box.room = newRoom; observers.forEach((o) => o.cb()); },
  };
  box.wrap = {
    get clientHeight() { return box.room - (box.more.hidden ? 0 : buttonHeight); },
    querySelectorAll(sel) { return sel === rowSelector ? rows : []; },
    querySelector(sel) { return sel === headSelector && head > 0 ? { offsetHeight: head } : null; },
    classList: { add: (c) => classes.add(c) },
  };
  box.cleanup = fitRows(box.wrap, box.more, { rows: rowSelector, head: headSelector, noun: 'row' });
  return box;
}

export { fitRows };
