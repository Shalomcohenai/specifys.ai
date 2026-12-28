/**
 * CI-visible unit coverage for Sprint 8 Wave 2 helpers living outside assets/js/spec-v2/ui.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FUNNEL_EVENTS,
  isAllowedFunnelEvent,
  trackFunnelEvent
} from '../../shared/funnel-telemetry.js';
import {
  FEATURE_STARTERS,
  INTEGRATION_STARTERS,
  SAMPLE_IDEAS,
  WIZARD_PREVIEW_STORAGE_KEY
} from '../../pages/new-spec.js';
import { founderFriendlyChecklistCopy, normalizeLaunchChecklist } from './gtm-addon.js';
import { readBootOptions, resolveGtmSourceLabel } from './app.js';

test('shared funnel telemetry allowlist is Sprint 8 complete', () => {
  assert.ok(FUNNEL_EVENTS.includes('wizard_started'));
  assert.ok(FUNNEL_EVENTS.includes('spec_generated'));
  assert.equal(isAllowedFunnelEvent('ask_ai_used'), true);
  assert.ok(FUNNEL_EVENTS.includes('pro_cta_clicked'));
  assert.ok(FUNNEL_EVENTS.includes('brief_opened'));
});

test('trackFunnelEvent posts to /api/v2/telemetry/funnel', async () => {
  let url = '';
  await trackFunnelEvent('wizard_completed', {
    baseUrl: 'https://example.test',
    sessionId: 'sess_ci',
    fetchImpl: async (u) => {
      url = u;
      return { ok: true, status: 202 };
    }
  });
  assert.match(url, /\/api\/v2\/telemetry\/funnel$/);
});

test('wizard helpers expose sample ideas and preview storage key', () => {
  assert.ok(FEATURE_STARTERS.includes('Dashboard'));
  assert.ok(INTEGRATION_STARTERS.some((i) => i.label.includes('Stripe')));
  assert.ok(SAMPLE_IDEAS.length >= 3);
  assert.equal(WIZARD_PREVIEW_STORAGE_KEY, 'specifys_wizard_preview_spec');
});

test('readBootOptions recognizes preview=wizard', () => {
  const boot = readBootOptions(new URLSearchParams('preview=wizard'));
  assert.equal(boot.wizardPreview, true);
  assert.equal(boot.demo, false);
});

test('resolveGtmSourceLabel prefers generated for wizard previews (never demo)', () => {
  assert.equal(
    resolveGtmSourceLabel({ preview: true, gtm: { source: 'generated' } }),
    'generated'
  );
  assert.equal(
    resolveGtmSourceLabel({ meta: { wizardPreview: true }, goToMarket: { source: 'generated' } }),
    'generated'
  );
  assert.equal(resolveGtmSourceLabel({ preview: true, gtm: { source: 'demo' } }), 'generated');
  assert.equal(resolveGtmSourceLabel({ preview: true }), 'generated');
});

test('founderFriendlyChecklistCopy replaces technical API token docs item', () => {
  const rewritten = founderFriendlyChecklistCopy(
    'Publish API token docs on /pages/spec-v2.html example'
  );
  assert.match(rewritten, /beta testers/i);
  assert.doesNotMatch(rewritten, /API token docs/i);

  const checklist = normalizeLaunchChecklist([
    {
      phase: 'Pre-Launch',
      goals: [],
      tactics: ['Publish API token docs on /pages/spec-v2.html example']
    }
  ]);
  assert.match(checklist[0].items.map((item) => item.label || item).join(' '), /beta testers/i);
  assert.ok(checklist[0].items[0].id);
});
