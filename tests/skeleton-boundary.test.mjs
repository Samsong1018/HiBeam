// The skeleton rule, checked: Web/ knows nothing about APP1/ or APP2/, and the apps
// reach HiBeam only over its HTTP API (or the MCP server), never through Web/ internals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git']);
const CODE = /\.(?:js|mjs|cjs)$/;
// Markdown is left out: Web/README.md points forkers at the example apps by name.
const TEXT = /\.(?:js|mjs|cjs|html|css|json|sql)$/;

// Files under Web/ allowed to name an app. Each one only shows the apps to a visitor as examples.
// Nothing here may import from an app. Keep this list short.
export const NAME_ALLOWLIST = new Set([
  'Web/frontend/pages/login.html', // landing copy: the preview image and caption show Homelab Ops
  'Web/frontend/pages/home.html',  // the import dialog hint points at the APP1/ and APP2/ templates
]);

const APP_NAMES = /APP1|APP2|Homelab|crypt-01/;

export function Walk(pDir)
{
  const tmpOut = [];
  if (!fs.existsSync(pDir)) return tmpOut;
  for (const tmpEntry of fs.readdirSync(pDir, { withFileTypes: true }))
  {
    if (SKIP_DIRS.has(tmpEntry.name)) continue;
    const tmpFull = path.join(pDir, tmpEntry.name);
    if (tmpEntry.isDirectory()) tmpOut.push(...Walk(tmpFull));
    else tmpOut.push(tmpFull);
  }
  return tmpOut;
}

const Rel = (pFile) => path.relative(ROOT, pFile).split(path.sep).join('/');

// Every module specifier in a source file: import/export ... from 'x', import 'x', import('x'), require('x').
export function Specifiers(pSource)
{
  const tmpOut = [];
  const tmpPatterns = [
    /\b(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g,
    /\brequire\s*\(\s*['"`]([^'"`]+)['"`]/g,
  ];
  for (const tmpRe of tmpPatterns)
    for (const tmpMatch of pSource.matchAll(tmpRe)) tmpOut.push(tmpMatch[1]);
  return tmpOut;
}

// Where a relative specifier points, as a repo-relative path. Bare names (npm packages) give null.
export function Target(pFile, pSpec)
{
  if (!pSpec.startsWith('.') && !path.isAbsolute(pSpec)) return null;
  return Rel(path.resolve(path.dirname(pFile), pSpec));
}

const InDir = (pRel, pDir) => pRel === pDir || pRel.startsWith(`${pDir}/`);

// Returns the violations for a set of files: [{ file, why }]
export function FindImportViolations(pFiles, pForbidden, pLabel)
{
  const tmpBad = [];
  for (const tmpFile of pFiles.filter((f) => CODE.test(f)))
  {
    for (const tmpSpec of Specifiers(fs.readFileSync(tmpFile, 'utf8')))
    {
      const tmpTarget = Target(tmpFile, tmpSpec);
      const tmpHit = pForbidden.some((d) => (tmpTarget && InDir(tmpTarget, d)) || new RegExp(`(^|/)${d}(/|$)`).test(tmpSpec));
      if (tmpHit) tmpBad.push({ file: Rel(tmpFile), why: `${pLabel}: ${tmpSpec}` });
    }
  }
  return tmpBad;
}

const WEB_FILES = Walk(path.join(ROOT, 'Web'));
const APP_FILES = [...Walk(path.join(ROOT, 'APP1')), ...Walk(path.join(ROOT, 'APP2'))];

test('nothing under Web/ imports or requires from APP1/ or APP2/', () => {
  assert.ok(WEB_FILES.length > 50, 'found the Web/ files');
  assert.deepEqual(FindImportViolations(WEB_FILES, ['APP1', 'APP2'], 'imports an app'), []);
});

test('Web/ does not mention APP1, APP2, Homelab or crypt-01, except the allowlisted pages', () => {
  const tmpBad = [];
  for (const tmpFile of WEB_FILES.filter((f) => TEXT.test(f)))
  {
    const tmpRel = Rel(tmpFile);
    if (NAME_ALLOWLIST.has(tmpRel)) continue;
    const tmpLines = fs.readFileSync(tmpFile, 'utf8').split('\n');
    tmpLines.forEach((tmpLine, i) => { if (APP_NAMES.test(tmpLine)) tmpBad.push(`${tmpRel}:${i + 1}`); });
  }
  assert.deepEqual(tmpBad, []);
});

test('the name allowlist lists real files, and they only name apps in text, never in code', () => {
  for (const tmpRel of NAME_ALLOWLIST)
  {
    assert.ok(fs.existsSync(path.join(ROOT, tmpRel)), `${tmpRel} exists`);
    assert.ok(!CODE.test(tmpRel), `${tmpRel} is a page, not a script`);
  }
});

test('nothing under APP1/ or APP2/ imports from Web/ (apps use the HTTP API)', () => {
  assert.ok(APP_FILES.length > 10, 'found the app files');
  assert.deepEqual(FindImportViolations(APP_FILES, ['Web'], 'imports skeleton internals'), []);
});

test('the checker catches violations (scratch tree)', () => {
  const tmpDir = fs.mkdtempSync(path.join(ROOT, 'tmp-boundary-'));
  try
  {
    const tmpFile = path.join(tmpDir, 'bad.mjs');
    fs.writeFileSync(tmpFile, "import x from '../APP1/agent/agent.mjs';\nconst y = require('../../APP2/import/report.mjs');\nimport z from 'node:fs';\n");
    const tmpBad = FindImportViolations([tmpFile], ['APP1', 'APP2'], 'imports an app');
    assert.equal(tmpBad.length, 2);
    fs.writeFileSync(tmpFile, "import('../Web/backend/lib/db.js'); import a from './local.mjs';\n");
    assert.equal(FindImportViolations([tmpFile], ['Web'], 'x').length, 1);
  }
  finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
});
