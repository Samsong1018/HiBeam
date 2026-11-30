import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PickKpiCaption, WIDGET_TYPES } from '../Web/frontend/scripts/editor/widget-types.js';

const AUTO = 'Latest of cpuPct · Server metrics';

test('empty or missing caption keeps the automatic one', () =>
{
  assert.equal(PickKpiCaption({}, AUTO), AUTO);
  assert.equal(PickKpiCaption({ caption: '' }, AUTO), AUTO);
  assert.equal(PickKpiCaption({ caption: '   ' }, AUTO), AUTO);
  assert.equal(PickKpiCaption({ caption: 5 }, AUTO), AUTO);
  assert.equal(PickKpiCaption(undefined, AUTO), AUTO);
});

test('a set caption replaces the automatic one, capped at 80 characters', () =>
{
  assert.equal(PickKpiCaption({ caption: 'In use now' }, AUTO), 'In use now');
  assert.equal(PickKpiCaption({ caption: 'x'.repeat(200) }, AUTO).length, 80);
});

test('KPI defaults have an empty caption', () =>
{
  assert.equal(WIDGET_TYPES.kpi.defaults.caption, '');
});

for (const app of ['APP1', 'APP2'])
{
  test(`${app} template: grid lines off, every KPI has a caption`, () =>
  {
    const tmpDef = JSON.parse(readFileSync(new URL(`../${app}/dashboard.template.json`, import.meta.url), 'utf8'));
    assert.equal(tmpDef.grid.showGrid, false);
    const tmpKpis = tmpDef.widgets.filter((w) => w.type === 'kpi');
    assert.ok(tmpKpis.length > 0);
    for (const w of tmpKpis)
    {
      assert.ok(w.config.caption && w.config.caption.length <= 80, w.id);
    }
  });
}
