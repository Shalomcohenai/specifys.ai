import test from 'node:test';
import assert from 'node:assert/strict';

import { createSpecV2Api } from './spec-v2-api.js';
import { createDemoSpecV2 } from './demo-data.js';

test('getSpec falls back to embedded demo when API is offline', async () => {
  const api = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('network down');
    }
  });
  const result = await api.getSpec('demo-relaydesk-v2');
  assert.equal(result.source, 'demo');
  assert.equal(result.usedFallback, true);
  assert.equal(result.spec.version, '2.0');
  assert.ok(result.spec.screens.length >= 3);
  assert.ok(result.spec.requirements.some((r) => r.id.startsWith('REQ-')));
});

test('getSpec uses live API payload when available', async () => {
  const live = { ...createDemoSpecV2(), id: 'live-1', title: 'Live Spec' };
  const api = createSpecV2Api({
    fetchImpl: async (url) => {
      assert.match(url, /\/api\/v2\/specs\/live-1$/);
      return {
        ok: true,
        async json() {
          return { spec: live };
        }
      };
    }
  });
  const result = await api.getSpec('live-1');
  assert.equal(result.source, 'api');
  assert.equal(result.spec.title, 'Live Spec');
  assert.equal(api.didUseFallback(), false);
});

test('upgradeLegacySpec demo fallback marks upgraded true', async () => {
  const api = createSpecV2Api({
    fetchImpl: async () => {
      const err = new Error('404');
      err.status = 404;
      throw err;
    }
  });
  api.seedCache({ ...createDemoSpecV2(), legacyAvailable: true, upgraded: false });
  const result = await api.upgradeLegacySpec('demo-relaydesk-v2');
  assert.equal(result.source, 'demo');
  assert.equal(result.spec.upgraded, true);
  assert.equal(result.spec.legacyAvailable, true);
});

test('generateGoToMarket demo fallback returns channels and geoSeo', async () => {
  const offline = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  offline.seedCache(createDemoSpecV2());
  const result = await offline.generateGoToMarket('demo-relaydesk-v2');
  assert.equal(result.source, 'demo');
  assert.ok(result.goToMarket.channels.length);
  assert.ok(result.goToMarket.geoSeo.primaryQueries.length);
});

test('generateSpec demo fallback returns a Spec 2.0 document', async () => {
  const api = createSpecV2Api({ forceDemo: true });
  const result = await api.generateSpec({ idea: 'Habit tracker for remote teams', title: 'Pulse Habit' });
  assert.equal(result.source, 'demo');
  assert.match(result.spec.title, /Pulse Habit/);
  assert.ok(result.spec.screens?.length);
  assert.ok(result.spec.requirements?.length);
});

test('regenerateWireframe demo fallback refreshes screen wireframe', async () => {
  const api = createSpecV2Api({ forceDemo: true });
  api.seedCache(createDemoSpecV2());
  const result = await api.regenerateWireframe('demo-relaydesk-v2', 'SCR-001');
  assert.equal(result.source, 'demo');
  assert.ok(result.wireframe.states.default);
  assert.ok(result.wireframe.components.length);
});

test('getSpec loads clean Spec 2.0 example by id', async () => {
  const api = createSpecV2Api({ forceDemo: true });
  const result = await api.getSpec('saas-crm');
  assert.equal(result.source, 'demo');
  assert.equal(result.spec.id, 'saas-crm');
  assert.doesNotMatch(JSON.stringify(result.spec), /relaydesk/i);
  assert.ok(result.spec.brief.vision);
  assert.ok(result.spec.apis.length);
});
