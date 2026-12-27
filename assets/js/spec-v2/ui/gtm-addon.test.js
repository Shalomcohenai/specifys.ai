import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoGoToMarket } from './demo-data.js';
import {
  bucketChannels,
  hydrateLaunchChecksFromSpec,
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

test('hydrateLaunchChecksFromSpec restores phase keys and checklistState after reload', () => {
  const checked = hydrateLaunchChecksFromSpec({
    checklistState: { 'phase-0-0': true, 'phase-1-1': true },
    gtm: {
      launchChecklist: [
        { id: 'check-positioning', phase: 'Pre-Launch', label: 'Pitch', done: true },
        { id: 'check-demo', phase: 'Pre-Launch', label: 'Demo', done: false },
        { id: 'check-announce', phase: 'Launch Day', label: 'Announce', done: true }
      ]
    }
  });
  assert.equal(checked['phase-0-0'], true);
  assert.equal(checked['phase-0-1'], false);
  assert.equal(checked['phase-1-0'], true);
  assert.equal(checked['phase-1-1'], true);
  assert.equal(checked['check-positioning'], true);

  const html = renderGtmAddonHtml(
    {
      positioning: 'Ship fast',
      icp: { title: 'Founders' },
      channels: ['LinkedIn'],
      launchPlan: [
        { phase: 'Pre-Launch', goals: ['Finalize positioning'], tactics: ['Pitch', 'Demo'] },
        { phase: 'Launch Day', goals: ['Announce and support'], tactics: ['Announce', 'Support'] }
      ],
      launchChecklist: [
        { id: 'check-positioning', phase: 'Pre-Launch', label: 'Pitch', done: true },
        { id: 'check-demo', phase: 'Pre-Launch', label: 'Demo', done: false },
        { id: 'check-announce', phase: 'Launch Day', label: 'Announce', done: true },
        { id: 'check-support', phase: 'Launch Day', label: 'Support', done: false }
      ]
    },
    { checked }
  );
  assert.match(html, /aria-valuenow="[1-9]\d*"/);
  assert.match(html, /data-item-id="check-positioning"/);
  assert.match(html, /launch-check-check-positioning[^>]*checked/);
  assert.match(html, /is-done/);
});

test('normalizeLaunchChecklist prefers stable item.id and done flags', () => {
  const checklist = normalizeLaunchChecklist([], {
    launchChecklist: [
      { id: 'check-demo', phase: 'Pre-Launch', label: 'Record demo', done: true },
      { id: 'check-announce', phase: 'Launch Day', label: 'Announce', done: false }
    ]
  });
  assert.equal(checklist[0].items[0].id, 'check-demo');
  assert.equal(checklist[0].items[0].done, true);
  assert.equal(checklist[1].items[0].id, 'check-announce');
});
