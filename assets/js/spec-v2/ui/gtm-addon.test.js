import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoGoToMarket } from './demo-data.js';
import {
  bucketChannels,
  isGtmOptionalHidden,
  normalizeLaunchChecklist,
  renderGtmAddonHtml
} from './gtm-addon.js';

test('GTM stays optional/hidden until generated', () => {
  assert.equal(isGtmOptionalHidden(null), true);
  assert.equal(isGtmOptionalHidden(createDemoGoToMarket()), false);
  const empty = renderGtmAddonHtml(null);
  assert.match(empty, /Generate Launch & Marketing Plan/);
  assert.match(empty, /data-action="generate-gtm"/);
});

test('renderGtmAddonHtml shows visual launch dashboard', () => {
  const html = renderGtmAddonHtml(createDemoGoToMarket(), { source: 'demo' });
  assert.match(html, /Launch & Marketing/);
  assert.match(html, /Who It/);
  assert.match(html, /Core Value Pitch/);
  assert.match(html, /Acquisition Channels/);
  assert.match(html, /Interactive Launch Checklist/);
  assert.match(html, /Go-To-Market|Channels|GEO|Content pillars/i);
  assert.match(html, /Tactics:/);
  assert.match(html, /Source: demo/);
});

test('bucketChannels and checklist helpers produce three groups', () => {
  const buckets = bucketChannels([
    'Founder LinkedIn content',
    'Indie Hackers community post',
    'Partnership with sales coaches'
  ]);
  assert.equal(buckets.length, 3);
  const checklist = normalizeLaunchChecklist([
    { phase: 'A', goals: ['Prep'], tactics: ['Demo'] },
    { phase: 'B', goals: ['Launch'], tactics: ['Announce'] },
    { phase: 'C', goals: ['Grow'], tactics: ['Onboard'] }
  ]);
  assert.deepEqual(
    checklist.map((c) => c.label),
    ['Pre-Launch', 'Launch Day', 'First 100 Users']
  );
});
