// The browser side of push sources that needs no DOM: the type is offered with no fields, the one-time
// panel's text helpers, and the source list never holding the token.
// Spec: .kiro/specs/push-source (Requirements 6.1, 6.4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SOURCE_TYPES, SOURCE_TYPE_BY_ID, packSourceKey } from '../Web/frontend/scripts/editor/source-types.js';
import { ingestUrl, curlExample } from '../Web/frontend/scripts/editor/push-help.js';

test('Push is offered as a source type with nothing to fill in', () => {
  assert.ok(SOURCE_TYPES.some((t) => t.id === 'push'));
  const push = SOURCE_TYPE_BY_ID.push;
  assert.deepEqual(push.fields, []);
  assert.equal(push.short.length, 3);
  assert.ok(push.note.length > 0);
  assert.equal(packSourceKey('push', {}), '{}');
});

test('the endpoint URL puts the id in the path and nothing else in it', () => {
  assert.equal(ingestUrl('https://hibeam.example', 'src_abc-1'), 'https://hibeam.example/api/ingest/src_abc-1');
  assert.equal(ingestUrl('https://hibeam.example/', 'src_abc'), 'https://hibeam.example/api/ingest/src_abc');
  assert.equal(ingestUrl('http://localhost:8000', 'a b/c'), 'http://localhost:8000/api/ingest/a%20b%2Fc');
});

test('the example reads the token from an environment variable, so it can be pasted without the secret', () => {
  const text = curlExample('https://hibeam.example/api/ingest/src_abc');
  assert.match(text, /^curl -X POST 'https:\/\/hibeam\.example\/api\/ingest\/src_abc'/);
  assert.match(text, /Authorization: Bearer \$HIBEAM_PUSH_TOKEN/);
  assert.match(text, /"rows"/);
  assert.equal(/\?token=/.test(text), false);
});

test('the token is not kept in the sources list or written into the markup', () => {
  const registry = readFileSync(new URL('../Web/frontend/scripts/editor/sources.js', import.meta.url), 'utf8');
  assert.match(registry, /const \{ token, \.\.\.created \} = await api\.createSource/);
  assert.match(registry, /sources = \[\.\.\.sources, created\]/);

  const panel = readFileSync(new URL('../Web/frontend/scripts/editor/source-panel.js', import.meta.url), 'utf8');
  assert.equal(/innerHTML/.test(panel), false);
  assert.equal(/localStorage|sessionStorage/.test(panel), false);
  assert.match(panel, /tokenField\.input\.value = ''/, 'the token is cleared on the way out');
  assert.match(panel, /panel\.remove\(\)/);
});
