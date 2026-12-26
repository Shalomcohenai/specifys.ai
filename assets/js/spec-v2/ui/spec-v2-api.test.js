import test from 'node:test';
import assert from 'node:assert/strict';

import { createSpecV2Api } from './spec-v2-api.js';
import { createDemoSpecV2 } from './demo-data.js';

test('resolveSpecV2BaseUrl defaults to Render backend', async () => {
  const { resolveSpecV2BaseUrl } = await import('./spec-v2-api.js');
  assert.equal(resolveSpecV2BaseUrl(''), 'https://specifys-ai-backend.onrender.com');
  assert.equal(resolveSpecV2BaseUrl('https://example.test/'), 'https://example.test');
});

test('getSpec falls back to clean catalog demo when API is offline', async () => {
  const api = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('network down');
    }
  });
  const result = await api.getSpec('saas-crm');
  assert.equal(result.source, 'demo');
  // Known catalog examples resolve locally without treating the load as an error fallback.
  assert.equal(result.usedFallback, false);
  assert.equal(result.spec.version, '2.0');
  assert.ok(result.spec.screens.length >= 3);
  assert.ok(result.spec.requirements.some((r) => r.id.startsWith('REQ-')));
  assert.doesNotMatch(JSON.stringify(result.spec), /relaydesk/i);
});

test('getSpec uses live API payload when available', async () => {
  const live = { ...createDemoSpecV2(), id: 'live-1', title: 'Live Spec' };
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      assert.match(url, /^https:\/\/example\.test\/api\/v2\/specs\/live-1$/);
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

test('getSpec stamps Firestore specId onto wizard payloads that omit document id', async () => {
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    getAuthToken: async () => 'tok',
    fetchImpl: async (url) => {
      assert.match(String(url), /\/api\/v2\/specs\/QLvLO40FHVLzN30PP1fD$/);
      return {
        ok: true,
        status: 200,
        async json() {
          // Mirrors production GET /api/v2/specs/:id for wizard-generated Specs:
          // top-level specId is present, but specV2 has title and no document id.
          return {
            success: true,
            specId: 'QLvLO40FHVLzN30PP1fD',
            specV2: {
              schemaVersion: '2.0',
              version: 1,
              title: 'Sprint9 Verified App',
              screens: [{ id: 'SCR-001', name: 'Home', purpose: 'Land' }],
              requirements: [],
              integrations: [],
              tasks: []
            },
            upgraded: true
          };
        }
      };
    }
  });
  const result = await api.getSpec('QLvLO40FHVLzN30PP1fD');
  assert.equal(result.source, 'api');
  assert.equal(result.specId, 'QLvLO40FHVLzN30PP1fD');
  assert.equal(result.spec.id, 'QLvLO40FHVLzN30PP1fD');
  assert.equal(result.spec.title, 'Sprint9 Verified App');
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
  const result = await api.upgradeLegacySpec('saas-crm');
  assert.equal(result.source, 'demo');
  assert.equal(result.spec.upgraded, true);
});

test('generateGoToMarket demo fallback returns distinct pillars and tactics', async () => {
  const offline = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  offline.seedCache(createDemoSpecV2());
  const result = await offline.generateGoToMarket('saas-crm');
  assert.equal(result.source, 'demo');
  assert.ok(result.goToMarket.channels.length);
  assert.ok(result.goToMarket.geoSeo.primaryQueries.length);
  assert.ok(result.goToMarket.geoSeo.contentPillars.length);
  const queries = new Set(result.goToMarket.geoSeo.primaryQueries.map((q) => q.toLowerCase()));
  for (const pillar of result.goToMarket.geoSeo.contentPillars) {
    assert.equal(queries.has(String(pillar).toLowerCase()), false);
  }
  assert.ok(result.goToMarket.launchPlan.every((p) => (p.tactics || []).length > 0));
});

test('generateSpec demo fallback returns honest preview (never Pipeflow clone)', async () => {
  const api = createSpecV2Api({ forceDemo: true });
  const result = await api.generateSpec({ idea: 'Habit tracker for remote teams', title: 'Pulse Habit' });
  assert.equal(result.source, 'demo');
  assert.match(result.spec.title, /Pulse Habit/);
  assert.equal(result.spec.preview, true);
  assert.ok(result.spec.screens?.length);
  assert.ok(result.spec.requirements?.length);
  assert.doesNotMatch(JSON.stringify(result.spec), /Pipeflow|RelayDesk/i);
});

test('regenerateWireframe demo fallback refreshes screen wireframe', async () => {
  const api = createSpecV2Api({ forceDemo: true });
  api.seedCache(createDemoSpecV2());
  const result = await api.regenerateWireframe('saas-crm', 'SCR-001');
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
  assert.ok(result.spec.brief.problem || result.spec.brief.vision);
  assert.ok(result.spec.apis.length);
  assert.ok(result.spec.dataModels?.[0]?.fields?.[0]?.name);
});

test('wizardGenerate / quickAdd / askAi hit Sprint 8 endpoints', async () => {
  const calls = [];
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    getAuthToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        async json() {
          if (String(url).includes('wizard-generate')) {
            return { specId: null, specV2: { title: 'W' }, persisted: false, demoMode: true };
          }
          if (String(url).includes('quick-add')) {
            return { ok: true, specId: 'abc', version: 2, addedItem: { id: 'SCR-009' }, specV2: { id: 'abc' } };
          }
          return {
            answer: 'It has three screens.',
            readOnly: true,
            mutated: false,
            source: 'spec-grounded',
            suggestedFollowUps: ['What is the MVP?']
          };
        }
      };
    }
  });

  const wizard = await api.wizardGenerate({
    appName: 'Pulse',
    ideaSummary: 'Habit coaching for remote teams',
    demoMode: true
  });
  assert.equal(wizard.demoMode, true);

  const added = await api.quickAdd('abc', { kind: 'screen', name: 'Home', purpose: 'Land' });
  assert.equal(added.ok, true);

  const ask = await api.askAi('demo', { question: 'How many screens?', specV2: { title: 'Pulse' } });
  assert.equal(ask.readOnly, true);
  assert.ok(ask.suggestedFollowUps.length);

  assert.ok(calls.some((c) => /\/api\/v2\/spec\/wizard-generate$/.test(c.url)));
  assert.ok(calls.some((c) => /\/api\/v2\/spec\/abc\/quick-add$/.test(c.url)));
  assert.ok(calls.some((c) => /\/api\/v2\/spec\/demo\/ask-ai$/.test(c.url)));
});

test('askAi still hits live demo endpoint when forceDemo is true', async () => {
  const calls = [];
  const api = createSpecV2Api({
    forceDemo: true,
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init?.method, body: init?.body });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            answer: 'Pipeflow CRM has several screens and features.',
            readOnly: true,
            mutated: false,
            source: 'llm',
            suggestedFollowUps: ['What should we build first for an MVP?']
          };
        }
      };
    }
  });

  // Mutations stay offline under forceDemo.
  await assert.rejects(() => api.quickAdd('demo', { kind: 'screen', name: 'X', purpose: 'Y' }), /demo mode/);

  const ask = await api.askAi('demo', {
    question: 'How many screens and features are in this plan?',
    specV2: { title: 'Pipeflow CRM', screens: [{ id: 'SCR-001' }] }
  });
  assert.equal(ask.readOnly, true);
  assert.match(ask.answer, /Pipeflow|screens/i);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v2\/spec\/demo\/ask-ai$/);
  assert.equal(calls[0].method, 'POST');
  const body = JSON.parse(calls[0].body);
  assert.equal(body.question, 'How many screens and features are in this plan?');
  assert.equal(body.specV2.title, 'Pipeflow CRM');
});

test('askAi propagates network failures so UI can fall back locally', async () => {
  const api = createSpecV2Api({
    forceDemo: true,
    baseUrl: 'https://example.test',
    fetchImpl: async () => {
      throw new Error('network down');
    }
  });
  await assert.rejects(
    () => api.askAi('demo', { question: 'Explain this app', specV2: { title: 'Demo' } }),
    /network down/
  );
});

test('authenticated getSpec attaches Authorization Bearer token', async () => {
  const live = { id: 'live-auth-1', title: 'Authed Spec', version: '2.0', screens: [], requirements: [] };
  let seenAuth = null;
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    getAuthToken: async () => 'id-token-abc',
    fetchImpl: async (url, init) => {
      seenAuth = init?.headers?.Authorization || null;
      assert.match(String(url), /\/api\/v2\/specs\/live-auth-1$/);
      return {
        ok: true,
        status: 200,
        async json() {
          return { spec: live };
        }
      };
    }
  });
  const result = await api.getSpec('live-auth-1');
  assert.equal(result.source, 'api');
  assert.equal(seenAuth, 'Bearer id-token-abc');
});

test('401 response retries once with forced token refresh', async () => {
  const calls = [];
  let tokenCalls = 0;
  const live = { id: 'retry-1', title: 'Retry Spec', version: '2.0', screens: [], requirements: [] };
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    getAuthToken: async (forceRefresh = false) => {
      tokenCalls += 1;
      return forceRefresh ? 'fresh-token' : 'stale-token';
    },
    fetchImpl: async (url, init) => {
      calls.push(init?.headers?.Authorization || null);
      if (calls.length === 1) {
        return {
          ok: false,
          status: 401,
          async json() {
            return { error: { message: 'No valid authorization header', code: 'UNAUTHORIZED' } };
          }
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return { spec: live };
        }
      };
    }
  });
  const result = await api.getSpec('retry-1');
  assert.equal(result.source, 'api');
  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'Bearer stale-token');
  assert.equal(calls[1], 'Bearer fresh-token');
  assert.ok(tokenCalls >= 2);
});

test('createShareLink and getSharedSpec hit Sprint 9 share endpoints', async () => {
  const calls = [];
  const api = createSpecV2Api({
    baseUrl: 'https://example.test',
    getAuthToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method || 'GET', auth: init?.headers?.Authorization });
      if (String(url).includes('/share') && !String(url).includes('/shared/')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              shareToken: 'shr_abc',
              shareUrl: '/pages/spec-v2.html?share=shr_abc'
            };
          }
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            specV2: { id: 'shared-1', title: 'Shared Spec', screens: [] },
            readOnly: true,
            title: 'Shared Spec'
          };
        }
      };
    }
  });

  const created = await api.createShareLink('spec-owned');
  assert.equal(created.shareToken, 'shr_abc');
  assert.match(created.shareUrl, /share=shr_abc/);

  const shared = await api.getSharedSpec('shr_abc');
  assert.equal(shared.readOnly, true);
  assert.equal(shared.specV2.title, 'Shared Spec');

  assert.ok(calls.some((c) => /\/api\/v2\/spec\/spec-owned\/share$/.test(c.url) && c.method === 'POST'));
  assert.ok(calls.some((c) => /\/api\/v2\/spec\/shared\/shr_abc$/.test(c.url)));
  assert.equal(calls[0].auth, 'Bearer tok');
});
