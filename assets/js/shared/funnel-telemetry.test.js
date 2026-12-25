import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FUNNEL_EVENTS,
  isAllowedFunnelEvent,
  resolveFunnelApiBase,
  trackFunnelEvent,
  getOrCreateFunnelSessionId
} from './funnel-telemetry.js';

test('FUNNEL_EVENTS includes Sprint 8 activation events', () => {
  for (const name of [
    'wizard_started',
    'wizard_completed',
    'spec_generated',
    'quick_add_used',
    'ask_ai_used',
    'example_switched',
    'pro_upgrade_clicked'
  ]) {
    assert.equal(isAllowedFunnelEvent(name), true, name);
    assert.ok(FUNNEL_EVENTS.includes(name));
  }
  assert.equal(isAllowedFunnelEvent('not_a_real_event'), false);
});

test('resolveFunnelApiBase defaults to Render backend', () => {
  assert.equal(resolveFunnelApiBase(''), 'https://specifys-ai-backend.onrender.com');
  assert.equal(resolveFunnelApiBase('https://example.test/'), 'https://example.test');
});

test('getOrCreateFunnelSessionId returns a stable-looking id', () => {
  const id = getOrCreateFunnelSessionId();
  assert.match(id, /^sess_/);
});

test('trackFunnelEvent posts allowlisted event and never throws', async () => {
  const calls = [];
  const result = await trackFunnelEvent('wizard_started', {
    baseUrl: 'https://example.test',
    sessionId: 'sess_test',
    specId: null,
    meta: { step: 1 },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 202 };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v2\/telemetry\/funnel$/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.event, 'wizard_started');
  assert.equal(body.sessionId, 'sess_test');
});

test('trackFunnelEvent skips unknown events', async () => {
  let called = false;
  const result = await trackFunnelEvent('hack_the_planet', {
    fetchImpl: async () => {
      called = true;
      return { ok: true, status: 202 };
    }
  });
  assert.equal(result.skipped, true);
  assert.equal(called, false);
});

test('trackFunnelEvent swallows network errors', async () => {
  const result = await trackFunnelEvent('ask_ai_used', {
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  assert.equal(result.ok, false);
});
