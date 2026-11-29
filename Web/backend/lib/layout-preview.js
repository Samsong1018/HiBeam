'use strict';

// A dashboard's layout reduced to what a thumbnail needs: the grid width and,
// per widget, its type and box. Nothing else leaves the server here (no
// titles, text, bindings or source ids), so the list response stays small and
// safe. Covered by tests/layout-preview.test.mjs.

const MAX_PREVIEW_WIDGETS = 60;
const COLUMNS = [24, 48, 72, 96];
const DEFAULT_COLUMNS = 48;
const MAX_Y = 10000;
const MAX_H = 200;
const TYPE = /^[a-z]{1,16}$/;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));

function PreviewWidget(pWidget, pColumns)
{
  if (!pWidget || typeof pWidget !== 'object') return null;
  const { type, x, y, w, h } = pWidget;
  if (![x, y, w, h].every(isNum)) return null;
  const tmpW = clamp(w, 1, pColumns);
  return {
    type: typeof type === 'string' && TYPE.test(type) ? type : 'other',
    x: clamp(x, 0, pColumns - tmpW),
    y: clamp(y, 0, MAX_Y),
    w: tmpW,
    h: clamp(h, 1, MAX_H),
  };
}

/**
 * @param {unknown} pDefinition a saved dashboard definition
 * @returns {{ columns: number, widgets: { type: string, x: number, y: number, w: number, h: number }[] } | null}
 */
function LayoutPreview(pDefinition)
{
  if (!pDefinition || typeof pDefinition !== 'object' || !Array.isArray(pDefinition.widgets)) return null;
  const tmpCols = COLUMNS.includes(pDefinition.grid?.columns) ? pDefinition.grid.columns : DEFAULT_COLUMNS;
  const tmpWidgets = [];
  for (const tmpRaw of pDefinition.widgets)
  {
    if (tmpWidgets.length >= MAX_PREVIEW_WIDGETS) break;
    const tmpBox = PreviewWidget(tmpRaw, tmpCols);
    if (tmpBox) tmpWidgets.push(tmpBox);
  }
  return { columns: tmpCols, widgets: tmpWidgets };
}

module.exports = { LayoutPreview, MAX_PREVIEW_WIDGETS };
