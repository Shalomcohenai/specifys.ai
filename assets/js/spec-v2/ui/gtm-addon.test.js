import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoGoToMarket } from './demo-data.js';
import { isGtmOptionalHidden, renderGtmAddonHtml } from './gtm-addon.js';

test('GTM stays optional/hidden until generated', () => {
  assert.equal(isGtmOptionalHidden(null), true);
  assert.equal(isGtmOptionalHidden(createDemoGoToMarket()), false);
  const empty = renderGtmAddonHtml(null);
  assert.match(empty, /Generate Go-To-Market Add-On/);
  assert.match(empty, /data-action="generate-gtm"/);
});

test('renderGtmAddonHtml shows channels and GEO/SEO when present', () => {
  const html = renderGtmAddonHtml(createDemoGoToMarket(), { source: 'demo' });
  assert.match(html, /GEO \/ SEO/);
  assert.match(html, /AI app specification generator/);
  assert.match(html, /Source: demo/);
});
