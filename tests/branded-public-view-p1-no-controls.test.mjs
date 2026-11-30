// Feature: branded-public-view, Property 1: A visitor never gets an edit, share or export control
// **Validates: Requirements 4.1, 5.4, 8.1**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { brandingMode } from '../Web/frontend/scripts/view/branding.js';
const brandingArb = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.record({
    enabled: fc.oneof(fc.boolean(), fc.constantFrom('true', 1, null, undefined)),
    title: fc.option(fc.string({ maxLength: 100 }), { nil: undefined }),
    logoUrl: fc.option(fc.oneof(fc.string({ maxLength: 60 }), fc.webUrl(), fc.constant('javascript:alert(1)')), { nil: undefined }),
  }),
);
const previewArb = fc.oneof(fc.boolean(), fc.constantFrom('branded', 'true', 1, null, undefined));
test('a non-owner never gets controls, the preview bar or the preview toggle', () => {
  fc.assert(fc.property(brandingArb, previewArb, (branding, preview) => {
    const mode = brandingMode({ branding, isOwner: false, preview });
    assert.equal(mode.showControls, mode.showChrome); // both follow "not branded"
    assert.equal(mode.showPreviewBar, false);
    assert.equal(mode.showPreviewToggle, false);
    // when the board is branded for them, chrome and controls are both gone
    if (mode.branded) {
      assert.equal(mode.showChrome, false);
      assert.equal(mode.showControls, false);
    }
  }), { numRuns: 500 });
});
test('a non-owner of an enabled branded board always sees the branded view, whatever preview says', () => {
  fc.assert(fc.property(fc.string({ maxLength: 40 }), previewArb, (title, preview) => {
    const mode = brandingMode({ branding: { enabled: true, title }, isOwner: false, preview });
    assert.equal(mode.branded, true);
    assert.equal(mode.showControls, false);
    assert.equal(mode.showChrome, false);
  }), { numRuns: 200 });
});
test('a non-owner who never reaches the branded view still gets no preview controls', () => {
  fc.assert(fc.property(previewArb, (preview) => {
    for (const branding of [undefined, { enabled: false }]) {
      const mode = brandingMode({ branding, isOwner: false, preview });
      assert.equal(mode.showPreviewBar || mode.showPreviewToggle, false);
    }
  }));
});
test('the owner keeps the normal page until they preview, and previews with a way back', () => {
  const branding = { enabled: true, title: 'x' };
  const normal = brandingMode({ branding, isOwner: true, preview: false });
  assert.deepEqual([normal.branded, normal.showControls, normal.showPreviewToggle, normal.showPreviewBar], [false, true, true, false]);
  const previewing = brandingMode({ branding, isOwner: true, preview: true });
  assert.deepEqual([previewing.branded, previewing.showControls, previewing.showPreviewToggle, previewing.showPreviewBar], [true, false, false, true]);
  const off = brandingMode({ branding: { enabled: false }, isOwner: true, preview: true });
  assert.deepEqual([off.branded, off.showControls, off.showPreviewToggle, off.showPreviewBar], [false, true, false, false]);
});
test('an unsafe logo never reaches the view', () => {
  fc.assert(fc.property(fc.constantFrom('javascript:alert(1)', 'http://a.example/x.png', '//a.example/x.png', 'data:image/svg+xml;base64,AAAA'), (logoUrl) => {
    assert.equal(brandingMode({ branding: { enabled: true, logoUrl }, isOwner: false }).logoUrl, null);
  }));
});
