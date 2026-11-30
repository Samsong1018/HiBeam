// ============================================================
// BOARD LINT
// Pure functions, no DOM, no network: check a dashboard definition against
// the "correct numbers" rules, using the rows the board shows. Field
// classification comes from generator.js (profileFields, explainSection), so
// the lint and the generator can't disagree about what an id, a rate or a
// level is. Covered by tests/lint*.test.mjs.
// ============================================================

import { WIDGET_TYPES } from './widget-types.js';
import { profileFields, explainSection } from './generator.js';
import { groupSeries } from './data.js';
import { safeNumber, safeText } from './safe.js';

// The generator doesn't export its pie limit (MAX_PIE_SLICES), so it is repeated here.
// tests/lint.test.mjs checks it against generator output.
export const MAX_PIE_SLICES = 6;

// explainSection writes one sentence per field. These are the fragments that say how the
// generator classified it; tests/lint.test.mjs fails if the generator's wording drifts.
const MARK_IDENTIFIER = 'is an identifier';
const MARK_CODE = 'looks like a code';
const MARK_RATE = 'is a rate,';
const MARK_LEVEL = 'is a level (';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const text = (v, max = 60) => safeText(v ?? '').slice(0, max);

function rowsFor(rowsBySourceId, sourceId) {
  if (!isObject(rowsBySourceId) || typeof sourceId !== 'string' || !Object.hasOwn(rowsBySourceId, sourceId)) return null;
  const rows = rowsBySourceId[sourceId];
  return Array.isArray(rows) && rows.some(isObject) ? rows.filter(isObject) : null;
}

// Per-source facts, computed once: field names, profiles and the generator's reasons.
function describeRows(rows) {
  const names = new Set(rows.flatMap((row) => Object.keys(row)));
  const profiles = new Map(profileFields(rows).map((p) => [p.name, p]));
  const reasons = new Map(explainSection({ id: '', name: '' }, rows).reasons.map((r) => [r.field, r.reason]));
  const hasOrderedAxis = [...profiles.values()].some((p) => p.role === 'time' || (p.role === 'label' && p.ordered));
  return { rows, names, profiles, reasons, hasOrderedAxis };
}

function kindOf(info, field) {
  const reason = info.reasons.get(field) || '';
  if (reason.includes(MARK_IDENTIFIER)) return 'id';
  if (reason.includes(MARK_CODE)) return 'code';
  if (reason.includes(MARK_RATE)) return 'rate';
  if (reason.includes(MARK_LEVEL)) return 'level';
  return null;
}

function isOrderedField(info, field) {
  const p = info.profiles.get(field);
  return Boolean(p) && (p.role === 'time' || (p.role === 'label' && p.ordered));
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const validBox = (w) => ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(w[k])) && w.w > 0 && w.h > 0;

function nameOf(widget) {
  const config = isObject(widget.config) ? widget.config : {};
  const label = config.title || config.text || widget.type;
  return `"${text(label)}"`;
}

function checkBinding(widget, binding, info, out) {
  const config = widget.config;
  const who = nameOf(widget);
  const add = (severity, rule, message) => out.push({ widgetId: widget.id, severity, rule, message });
  const xField = typeof binding.xField === 'string' ? binding.xField : '';
  const yField = typeof binding.yField === 'string' ? binding.yField : '';
  const agg = typeof binding.agg === 'string' ? binding.agg : 'sum';

  for (const [label, field] of [['x', xField], ['y', yField]]) {
    if (field && !info.names.has(field)) {
      add('error', 'missing-field', `${who} is bound to ${label} field "${text(field)}", which is not in the rows. Check the field names with preview_source.`);
    }
  }

  if (yField && info.names.has(yField) && (agg === 'sum' || agg === 'avg')) {
    const kind = kindOf(info, yField);
    if (kind === 'id' || kind === 'code') {
      add('error', 'sum-id-or-code', `${who} ${agg === 'sum' ? 'adds up' : 'averages'} "${text(yField)}", which is ${kind === 'id' ? 'an identifier' : 'a status code'}; bind it as a category with agg "count" instead.`);
    } else if (kind === 'rate' && agg === 'sum') {
      add('error', 'sum-rate', `${who} adds up "${text(yField)}", which is a rate or percentage; use agg "avg", or "last" for the latest value.`);
    } else if (kind === 'level' && agg === 'sum') {
      const ordered = widget.type === 'kpi' || widget.type === 'gauge' ? info.hasOrderedAxis : isOrderedField(info, xField);
      if (ordered) {
        add('error', 'sum-level', `${who} adds up "${text(yField)}", which is a level (a balance, price or uptime) over an ordered axis; use agg "last".`);
      }
    }
  }

  if (widget.type === 'pie' && xField && info.names.has(xField)) {
    const grouped = groupSeries(info.rows, { xField, yField, agg });
    const slices = grouped.labels.length;
    // any topN counts as the author having dealt with it; the templates use topN 6 on purpose
    if (slices > MAX_PIE_SLICES && !(Number.isInteger(config.topN) && config.topN > 0)) {
      add('warn', 'pie-too-many-slices', `${who} has ${slices} slices, more than ${MAX_PIE_SLICES}; set topN to ${MAX_PIE_SLICES} or use a bar chart.`);
    }
  }

  if (widget.type === 'line' && config.reverseData !== true && (config.bucket === undefined || config.bucket === 'none') && info.profiles.get(xField)?.role === 'time') {
    const times = info.rows.map((row) => row[xField]).filter((v) => v !== null && v !== undefined && v !== '').map((v) => Date.parse(v));
    if (times.length >= 2 && times[0] > times[times.length - 1]) {
      add('error', 'line-newest-first', `${who} plots "${text(xField)}" from rows that run newest first, so the line reads right to left; set reverseData to true.`);
    }
  }
}

/**
 * Check a dashboard against the correct-numbers rules. Never throws and never changes its inputs.
 * @param {unknown} definition  a dashboard definition ({ widgets: [...] })
 * @param {unknown} rowsBySourceId  { [sourceId]: rows[] }; a source with no rows array is not checked
 * @returns {{ widgetId: string, severity: 'error'|'warn', rule: string, message: string }[]}
 */
export function lintDashboard(definition, rowsBySourceId) {
  const out = [];
  const widgets = asArray(isObject(definition) ? definition.widgets : null)
    .filter((w) => isObject(w) && Object.hasOwn(WIDGET_TYPES, w.type));
  const infoCache = new Map();
  const infoFor = (sourceId) => {
    if (!infoCache.has(sourceId)) {
      const rows = rowsFor(rowsBySourceId, sourceId);
      infoCache.set(sourceId, rows ? describeRows(rows) : null);
    }
    return infoCache.get(sourceId);
  };

  widgets.forEach((widget, i) => {
    const config = isObject(widget.config) ? widget.config : {};
    const checked = { ...widget, config };
    const who = nameOf(checked);

    if (safeNumber(config.quietAfter) > 0 && !(typeof config.quietField === 'string' && config.quietField)) {
      out.push({ widgetId: widget.id, severity: 'warn', rule: 'quiet-without-field', message: `${who} has quietAfter set but no quietField; name the timestamp column, because public links can't auto-detect it.` });
    }

    for (const other of widgets.slice(0, i)) {
      if (validBox(widget) && validBox(other) && overlaps(widget, other)) {
        out.push({ widgetId: widget.id, severity: 'error', rule: 'overlap', message: `${who} overlaps ${nameOf({ ...other, config: isObject(other.config) ? other.config : {} })} on the grid; move one of them.` });
      }
    }

    for (const binding of asArray(config.bindings)) {
      if (!isObject(binding)) continue;
      const info = infoFor(binding.sourceId);
      if (info) checkBinding(checked, binding, info, out);
    }
  });
  return out;
}
