// Feature: power-packaging, Property 6: Tool-like code words are real tools
// **Validates: Requirements 3.3, 3.4**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, unknownToolMentions, toolMentions, NON_TOOL_TERMS, readReadme, readSkill, readPluginJson } from './power-packaging-helpers.mjs';

const registered = registeredTools();
const word = fc.stringMatching(/^[a-z]{1,8}$/);
const snake = fc.array(word, { minLength: 2, maxLength: 3 }).map((p) => p.join('_')).filter((x) => !registered.includes(x) && !NON_TOOL_TERMS.includes(x));
// code words the rule must ignore: one word, upper case, hyphenated, with a star
const ignored = fc.oneof(word, word.map((w) => w.toUpperCase() + '_KEY'), fc.tuple(word, word).map(([a, b]) => `${a}-${b}`), word.map((w) => `${w}_*`));
const piece = fc.oneof(
  fc.constantFrom(...registered).map((t) => ({ kind: 'real', text: '`' + t + '`' })),
  snake.map((s) => ({ kind: 'unknown', word: s, text: '`' + s + '`' })),
  ignored.map((s) => ({ kind: 'ignored', text: '`' + s + '`' })),
  word.map((w) => ({ kind: 'prose', text: w })),
);

test('exactly the generated non-tool snake_case code words are reported', () => {
  fc.assert(fc.property(fc.array(piece, { maxLength: 25 }), (pieces) => {
    const text = pieces.map((p) => p.text).join(' ');
    const expected = [...new Set(pieces.filter((p) => p.kind === 'unknown').map((p) => p.word))].sort();
    assert.deepEqual(unknownToolMentions(text, registered).sort(), expected);
  }), { numRuns: 300 });
});

test('a snake_case word outside code formatting is not a mention', () => {
  fc.assert(fc.property(snake, (s) => assert.deepEqual(toolMentions(`call ${s} now`), [])));
});

test('the real README, SKILL and plugin description mention only registered tools, and name lint and screenshot', () => {
  const texts = [readReadme(), readSkill(), JSON.parse(readPluginJson()).description];
  for (const t of texts) assert.deepEqual(unknownToolMentions(t, registered), []);
  const all = texts.join('\n');
  assert.ok(all.includes('`lint_dashboard`'));
  assert.ok(all.includes('`screenshot_dashboard`'));
});
