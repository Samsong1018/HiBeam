// Feature: power-packaging, Property 7: The launcher path stays inside the power folder
// **Validates: Requirements 5.3, 5.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import fc from 'fast-check';
import { resolvePluginRoot, launcherArgOk, readMcpJson, powerDir } from './power-packaging-helpers.mjs';

const chars = [...'abcXYZ019 .-_${}&\'é日本'];
const folder = fc.oneof(
  fc.constantFrom('$&', "$'", '$`', '$$', '${PLUGIN_ROOT}', 'a b', '.hidden', 'dir.with.dots', 'é日本'),
  fc.array(fc.constantFrom(...chars), { minLength: 1, maxLength: 30 }).map((c) => c.join('')),
).filter((f) => f !== '.' && f !== '..' && !f.includes('/') && f.trim() !== '');
const seg = fc.stringMatching(/^[a-z0-9]{1,6}$/);
const inside = fc.array(seg, { minLength: 1, maxLength: 3 }).map((s) => '${PLUGIN_ROOT}/' + s.join('/'));
const outside = fc.oneof(
  seg.map((s) => '/etc/' + s),
  seg.map((s) => `C:\\${s}`),
  seg.map((s) => '~/' + s),
  seg.map((s) => '${PLUGIN_ROOT}/../' + s),
  seg.map((s) => '${PLUGIN_ROOT}/' + s + '/../../x'),
  seg.map((s) => '../' + s),
  seg.map((s) => '${PLUGIN_ROOT}//etc/' + s),
  seg.map((s) => s + '/${PLUGIN_ROOT}/x'),
);
const flag = fc.constantFrom('--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--no-warnings', '-e');

test('substituting the plugin root changes nothing but the placeholder, whatever the folder is called', () => {
  fc.assert(fc.property(folder, inside, (f, arg) => {
    const dir = path.join('/tmp/base', f);
    const out = resolvePluginRoot(arg, dir);
    assert.equal(out, arg.split('${PLUGIN_ROOT}').join(dir));
    assert.ok(out.startsWith(dir + '/'));
    assert.ok(!path.relative(dir, out).startsWith('..'));
  }), { numRuns: 300 });
});

test('the inside check accepts plugin-root paths and flags, and rejects absolute and escaping paths', () => {
  fc.assert(fc.property(inside, flag, outside, (i, fl, o) => {
    assert.equal(launcherArgOk(i), true);
    assert.equal(launcherArgOk(fl), true);
    assert.equal(launcherArgOk(o), false);
  }), { numRuns: 300 });
});

test('the real mcp.json args stay inside the folder, cwd is the plugin root, and the server file exists', () => {
  const s = JSON.parse(readMcpJson()).mcpServers.hibeam;
  for (const a of s.args) assert.equal(launcherArgOk(a), true, a);
  assert.equal(s.cwd, '${PLUGIN_ROOT}');
  const target = s.args.find((a) => a.endsWith('/server.mjs'));
  assert.ok(target, 'no server.mjs arg');
  assert.ok(fs.statSync(resolvePluginRoot(target, powerDir)).isFile());
});
