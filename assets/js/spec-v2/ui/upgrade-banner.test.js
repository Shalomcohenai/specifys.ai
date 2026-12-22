import test from 'node:test';
import assert from 'node:assert/strict';

import { shouldShowUpgradeBanner, renderUpgradeBannerHtml } from './upgrade-banner.js';

test('legacy upgrade banner stays retired (never shown)', () => {
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: true, upgraded: false }), false);
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: true, upgraded: true }), false);
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: false, upgraded: false }), false);
});

test('renderUpgradeBannerHtml always returns empty', () => {
  assert.equal(renderUpgradeBannerHtml({ legacyAvailable: true, upgraded: false }), '');
  assert.equal(renderUpgradeBannerHtml({ legacyAvailable: true, upgraded: true }), '');
});
