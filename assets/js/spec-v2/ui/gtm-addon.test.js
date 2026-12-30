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
  assert.match(html, /Search terms/);
  assert.match(html, /Content pillars/);
  // Demo tactics are already checklist lines — do not repeat them.
  assert.doesNotMatch(html, /data-testid="launch-tactics"/);
  assert.doesNotMatch(html, /Go-To-Market Channels GEO Content pillars Tactics:/);
  assert.match(html, /Source: demo/);
  assert.match(html, /Refresh Plan/);
});

test('renderGtmAddonHtml hides Source and Refresh Plan on examples', () => {
  const html = renderGtmAddonHtml(createDemoGoToMarket(), {
    source: 'demo',
    showSource: false,
    showRefresh: false
  });
  assert.doesNotMatch(html, /Source: demo/);
  assert.doesNotMatch(html, /Refresh Plan/);
  assert.doesNotMatch(html, /data-testid="refresh-launch-plan"/);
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

test('bucketChannels never duplicates the same WhatsApp line across buckets', () => {
  const buckets = bucketChannels([
    'Instagram Reels + Stories aimed at yoga students showing a 30s class booking',
    'WhatsApp broadcast to warm studio contacts offering a free trial week',
    'Partner with 3 local instructors for a co-hosted launch week'
  ]);
  const allActions = buckets.flatMap((b) => b.actions);
  const whatsapp = allActions.filter((a) => /whatsapp/i.test(a));
  assert.equal(whatsapp.length, 1, `WhatsApp duplicated: ${JSON.stringify(allActions)}`);
  assert.ok(buckets.find((b) => b.id === 'partners')?.actions.some((a) => /partner/i.test(a)));
  assert.ok(buckets.find((b) => b.id === 'communities')?.actions.length >= 1);
  // Communities must not reuse the Instagram organic line either.
  const communities = buckets.find((b) => b.id === 'communities')?.actions || [];
  assert.ok(!communities.some((a) => /instagram/i.test(a) && /whatsapp/i.test(a) === false && /partner/i.test(a) === false && a === allActions[0]));
});

test('renderGtmAddonHtml never shows Source: generated', () => {
  const html = renderGtmAddonHtml(createDemoGoToMarket(), { source: 'generated' });
  assert.doesNotMatch(html, /Source: generated/);
  assert.doesNotMatch(html, /data-testid="launch-source"/);
});

test('Launch tactics stay when they are not already in the checklist', () => {
  const gtm = {
    ...createDemoGoToMarket(),
    // Structured checklist without the tactic lines — tactics stay as their own list.
    launchChecklist: [
      { phase: 'Pre-Launch', label: 'Finalize positioning', done: false },
      { phase: 'Launch Day', label: 'Announce launch', done: false },
      { phase: 'First 100 Users', label: 'Onboard early users', done: false }
    ],
    launchPlan: [
      {
        phase: 'Pre-Launch',
        goals: ['Finalize positioning'],
        tactics: ['Host a live demo night for first customers']
      },
      {
        phase: 'Launch Day',
        goals: ['Announce launch'],
        tactics: ['Email the waitlist on day one']
      },
      {
        phase: 'First 100 Users',
        goals: ['Onboard early users'],
        tactics: ['Offer a 1:1 onboarding call']
      }
    ]
  };
  const html = renderGtmAddonHtml(gtm, { source: 'demo', showSource: false });
  assert.match(html, /data-testid="launch-tactics"/);
  assert.match(html, /Host a live demo night/);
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
