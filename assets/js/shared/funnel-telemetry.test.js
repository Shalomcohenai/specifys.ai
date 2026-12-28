import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FUNNEL_EVENTS,
  isAllowedFunnelEvent,
  resolveFunnelApiBase,
  trackFunnelEvent,
  trackFunnelEventAsync,
  trackProCtaClicked,
  getOrCreateFunnelSessionId,
  trySendBeacon
} from './funnel-telemetry.js';

test('FUNNEL_EVENTS includes Sprint 8 + Sprint 11 activation events', () => {
  for (const name of [
    'wizard_started',
    'wizard_completed',
    'spec_generated',
    'quick_add_used',
    'ask_ai_used',
    'example_switched',
    'pro_upgrade_clicked',
    'pro_cta_clicked',
    'workspace_opened',
    'agents_md_copied',
    'brief_opened'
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

test('trackFunnelEvent posts allowlisted event with keepalive and never throws', async () => {
  const calls = [];
  const result = await trackFunnelEvent('wizard_started', {
    baseUrl: 'https://example.test',
    sessionId: 'sess_test',
    specId: null,
    meta: { step: 1 },
    preferBeacon: false,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 202 };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.transport, 'fetch');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v2\/telemetry\/funnel$/);
  assert.equal(calls[0].init.keepalive, true);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.event, 'wizard_started');
  assert.equal(body.sessionId, 'sess_test');
});

test('trackFunnelEvent prefers sendBeacon when unauthenticated', async () => {
  let beaconUrl = '';
  let beaconPayload = '';
  const result = await trackFunnelEvent('brief_opened', {
    baseUrl: 'https://example.test',
    sessionId: 'sess_beacon',
    sendBeaconImpl: (url, blob) => {
      beaconUrl = url;
      beaconPayload = blob;
      return true;
    },
    fetchImpl: async () => {
      throw new Error('fetch should not run when beacon succeeds');
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.transport, 'beacon');
  assert.match(beaconUrl, /\/api\/v2\/telemetry\/funnel$/);
  assert.equal(beaconPayload.type, 'application/json');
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
    preferBeacon: false,
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  assert.equal(result.ok, false);
});

test('trackFunnelEventAsync never throws even for bad events', () => {
  assert.doesNotThrow(() => trackFunnelEventAsync('wizard_completed'));
  assert.doesNotThrow(() => trackFunnelEventAsync('not_real'));
});

test('trackProCtaClicked fires pro_cta_clicked and legacy pro_upgrade_clicked', async () => {
  const events = [];
  const fetchImpl = async (_url, init) => {
    events.push(JSON.parse(init.body).event);
    return { ok: true, status: 202 };
  };
  trackProCtaClicked({
    surface: 'profile',
    href: '/pages/pricing.html',
    baseUrl: 'https://example.test',
    preferBeacon: false,
    fetchImpl,
    getAuthToken: async () => null
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(events, ['pro_cta_clicked', 'pro_upgrade_clicked']);
});

test('trySendBeacon returns false without an implementation', () => {
  assert.equal(trySendBeacon('https://example.test/x', '{}', { sendBeaconImpl: null }), false);
});

test('an event still waiting on its auth token is beaconed once when the page unloads', async () => {
  const realAdd = globalThis.addEventListener;
  const handlers = [];
  globalThis.addEventListener = (type, fn) => type === 'pagehide' && handlers.push(fn);
  try {
    // Fresh module instance, so the unload listener binds to the stub above.
    const mod = await import('./funnel-telemetry.js?unload-test');
    const beacons = [];
    const fetches = [];
    let resolveToken;
    const pending = mod.trackFunnelEvent('pro_cta_clicked', {
      baseUrl: 'https://example.test',
      getAuthToken: () => new Promise((resolve) => { resolveToken = resolve; }),
      sendBeaconImpl: (url) => beacons.push(url) > 0,
      fetchImpl: async (url) => {
        fetches.push(url);
        return { ok: true, status: 202 };
      }
    });
    assert.equal(handlers.length, 1);
    handlers[0]();
    assert.equal(beacons.length, 1);

    resolveToken('late-token');
    assert.equal((await pending).transport, 'beacon');
    handlers[0]();
    assert.equal(beacons.length, 1);
    assert.equal(fetches.length, 0);
  } finally {
    globalThis.addEventListener = realAdd;
  }
});
