import test from 'node:test';
import assert from 'node:assert/strict';

import { shouldShowUpgradeBanner, renderUpgradeBannerHtml } from './upgrade-banner.js';

test('upgrade banner shows only when legacyAvailable and not upgraded', () => {
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: true, upgraded: false }), true);
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: true, upgraded: true }), false);
  assert.equal(shouldShowUpgradeBanner({ legacyAvailable: false, upgraded: false }), false);
});

test('renderUpgradeBannerHtml includes 1-click CTA when needed', () => {
  const html = renderUpgradeBannerHtml({ legacyAvailable: true, upgraded: false });
  assert.match(html, /Upgrade Legacy Spec to Spec 2\.0 \(1 Click\)/);
  assert.match(html, /data-action="upgrade-legacy"/);
  assert.equal(renderUpgradeBannerHtml({ legacyAvailable: true, upgraded: true }), '');
});
