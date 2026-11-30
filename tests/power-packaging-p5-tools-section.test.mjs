// Feature: power-packaging, Property 5: A Tools section lists every tool exactly once
// **Validates: Requirements 3.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { registeredTools, badMentionCounts, toolsSection, readReadme } from './power-packaging-helpers.mjs';

const word = fc.stringMatching(/^[a-z]{1,6}$/);
const base = fc.uniqueArray(fc.array(word, { minLength: 2, maxLength: 3 }).map((p) => p.join('_')), { minLength: 1, maxLength: 8 });
// every name also has a longer sibling that starts with it, so a prefix match would miscount
const withSiblings = base.map((l) => [...l, ...l.map((x) => `${x}_more`)]);
const count = fc.constantFrom(0, 1, 1, 2);

const doc = fc.tuple(withSiblings, fc.nat(), word).chain(([names, seed, w]) => fc.array(count, { minLength: names.length, maxLength: names.length }).map((counts) => {
  const section = '## Tools\n\n' + names.map((nm, i) => `${w}: ` + Array(counts[i]).fill('`' + nm + '`').join(', ')).join('\n') + '\n';
  const outside = names.map((nm) => '`' + nm + '`').join(' ');
  return { names, counts, text: `# Title\n\n${outside}\n\n${section}\n## Privacy\n\n${outside}\n` };
}));

test('names not mentioned exactly once are reported, and mentions outside the section do not count', () => {
  fc.assert(fc.property(doc, ({ names, counts, text }) => {
    const bad = badMentionCounts(toolsSection(text), names);
    assert.deepEqual(bad, names.filter((_, i) => counts[i] !== 1));
  }), { numRuns: 200 });
});

test('a document with no Tools section reports every name', () => {
  fc.assert(fc.property(withSiblings, (names) => {
    assert.deepEqual(badMentionCounts(toolsSection('# T\n\n## Other\n\n' + names.map((x) => '`' + x + '`').join(' ')), names), names);
  }));
});

test('the real README Tools section lists all registered tools once', () => {
  assert.deepEqual(badMentionCounts(toolsSection(readReadme()), registeredTools()), []);
});
