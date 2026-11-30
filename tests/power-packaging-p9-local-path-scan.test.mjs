// Feature: power-packaging, Property 9: The local-path scan finds every planted path
// **Validates: Requirements 7.1, 7.3, 7.4, 7.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { POWER_DEFAULT_URL } from '../tools/build-power.mjs';
import { scanLocalPaths, scanEnvValues, parseEnv, readBundle, readMcpJson, readPluginJson, root } from './power-packaging-helpers.mjs';

const prose = fc.array(fc.stringMatching(/^[a-z]{1,8}$/), { maxLength: 12 }).map((w) => w.join(' '));
const seg = fc.stringMatching(/^[A-Za-z0-9._-]{1,10}$/).filter((s) => s !== '.' && s !== '..');
const absPath = fc.array(seg, { minLength: 1, maxLength: 4 }).map((s) => '/' + s.join('/'));
const position = fc.oneof(fc.constant(0), fc.constant(1e9), fc.nat(60));
const insertAt = (text, piece, pos) => `${text.slice(0, pos)} ${piece} ${text.slice(pos)}`;

test('a planted absolute path is found at any position, and absent otherwise', () => {
  fc.assert(fc.property(prose, fc.uniqueArray(absPath, { minLength: 1, maxLength: 4 }), fc.nat(), position, (p, paths, pick, pos) => {
    const i = pick % paths.length;
    const withPath = insertAt(p, paths[i], Math.min(pos, p.length));
    const found = scanLocalPaths(withPath, paths);
    assert.ok(found.includes(i));
    // other paths are found only when they are a prefix of the planted one
    for (const j of found) assert.ok(j === i || paths[i].includes(paths[j]));
    assert.deepEqual(scanLocalPaths(p, paths), []);
  }), { numRuns: 300 });
});

// values of length 7 and 8 sit on the limit; a value starts with V so prose cannot hold it
const value = fc.oneof(fc.constantFrom(7, 8, 9).map((n) => 'V' + 'x'.repeat(n - 1)), fc.stringMatching(/^V[A-Za-z0-9]{0,30}$/));
const envFile = fc.uniqueArray(fc.tuple(fc.stringMatching(/^[A-Z][A-Z0-9_]{0,10}$/), value, fc.constantFrom('plain', 'quoted', 'export')), { selector: (e) => e[0], minLength: 1, maxLength: 6 })
  .filter((rows) => rows.every((a, i) => rows.every((b, j) => i === j || !a[1].includes(b[1]))));
const render = (rows) => rows.map(([k, v, s]) => (s === 'quoted' ? `${k}="${v}"` : s === 'export' ? `export ${k}=${v}` : `${k}=${v}`)).join('\n');

test('an env value of 8 characters or more is found when it occurs, and only then', () => {
  fc.assert(fc.property(envFile, fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }), prose, (rows, flags, p) => {
    assert.deepEqual(parseEnv(render(rows)).map(([k, v]) => [k, v]), rows.map(([k, v]) => [k, v]));
    const inserted = rows.filter((_, i) => flags[i]);
    const text = p + ' ' + inserted.map(([, v]) => v).join(' ');
    const expected = inserted.filter(([, v]) => v.length >= 8).map(([k]) => k).sort();
    assert.deepEqual(scanEnvValues(text, render(rows)).sort(), expected);
    assert.deepEqual(scanEnvValues(p, render(rows)), []);
    // an allowed value (the public default URL case) is never reported
    assert.deepEqual(scanEnvValues(text, render(rows), rows.map((r) => r[1])), []);
  }), { numRuns: 300 });
});

test('the real bundle and manifests hold no local path and no value from a local env file', () => {
  const texts = { bundle: readBundle(), 'mcp.json': readMcpJson(), 'plugin.json': readPluginJson() };
  const paths = [root, os.homedir()];
  for (const [name, text] of Object.entries(texts)) {
    assert.deepEqual(scanLocalPaths(text, paths), [], `${name} contains a local path`);
    for (const rel of ['.env', 'Web/backend/.env', 'mcp/.env']) {
      const file = path.join(root, rel);
      if (!fs.existsSync(file)) continue;
      assert.deepEqual(scanEnvValues(text, fs.readFileSync(file, 'utf8'), [POWER_DEFAULT_URL]), [], `${name} contains a value from ${rel}`);
    }
  }
});
