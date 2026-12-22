/**
 * Spec 2.0 telemetry unit tests.
 * Run: node --test assets/js/spec-v2/telemetry/spec-v2-telemetry.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEC_V2_EVENTS,
  SPEC_V2_VIEWS,
  createSpecV2Telemetry,
  sanitizeTelemetryProps,
  validateSpecV2Event,
  trackSpecV2Opened,
  trackSpecV2ViewSwitched
} from './spec-v2-telemetry.js';

const ALL_EIGHT = [
  'spec_v2_opened',
  'spec_v2_view_switched',
  'spec_v2_screen_selected',
  'spec_v2_wireframe_req_clicked',
  'spec_v2_legacy_upgrade_clicked',
  'spec_v2_legacy_upgrade_completed',
  'spec_v2_gtm_addon_requested',
  'spec_v2_sent_to_workspace'
];

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

test('exports exactly the 8 Spec 2.0 events', () => {
  assert.deepEqual([...SPEC_V2_EVENTS], ALL_EIGHT);
  assert.equal(SPEC_V2_EVENTS.length, 8);
});

test('view enum is brief_map|wireframes|architecture|api|requirements|tasks|gtm', () => {
  assert.deepEqual([...SPEC_V2_VIEWS], [
    'brief_map',
    'wireframes',
    'architecture',
    'api',
    'requirements',
    'tasks',
    'gtm'
  ]);
});

test('validateSpecV2Event accepts all 8 events and rejects unknown', () => {
  for (const name of ALL_EIGHT) {
    const props = name === 'spec_v2_view_switched' ? { view: 'brief_map' } : {};
    const result = validateSpecV2Event(name, props);
    assert.equal(result.ok, true, `${name} should be valid`);
  }
  const bad = validateSpecV2Event('spec_v2_not_real', {});
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /Unknown Spec 2.0 event/);
});

test('spec_v2_view_switched validates view enum (accept + reject)', () => {
  for (const view of SPEC_V2_VIEWS) {
    assert.equal(validateSpecV2Event('spec_v2_view_switched', { view }).ok, true);
  }
  const invalid = validateSpecV2Event('spec_v2_view_switched', { view: 'legacy_overview' });
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.join(' '), /Invalid view/);
  const missing = validateSpecV2Event('spec_v2_view_switched', {});
  assert.equal(missing.ok, false);
});

test('sanitizeTelemetryProps strips sensitive/secret fields', () => {
  const cleaned = sanitizeTelemetryProps({
    spec_id: 'saas-crm',
    password: 'hunter2',
    api_key: 'sk-live-xxx',
    token: 'abc',
    authorization: 'Bearer x',
    nested: { secret: 'nope', screen_id: 'SCR-001' },
    ok_field: 'keep'
  });
  assert.equal(cleaned.spec_id, 'saas-crm');
  assert.equal(cleaned.ok_field, 'keep');
  assert.equal(cleaned.nested.screen_id, 'SCR-001');
  assert.equal('password' in cleaned, false);
  assert.equal('api_key' in cleaned, false);
  assert.equal('token' in cleaned, false);
  assert.equal('authorization' in cleaned, false);
  assert.equal('secret' in cleaned.nested, false);
});

test('dual-write dispatches Firestore transport + GA4 for all 8 helpers', async () => {
  const posts = [];
  const ga4 = [];
  const client = createSpecV2Telemetry({
    apiBaseUrl: 'https://analytics.test',
    storage: memoryStorage({ specifys_analytics_anon_id: 'anon-fixed-1' }),
    transport: async (url, body) => {
      posts.push({ url, body });
      return { ok: true };
    },
    ga4Dispatch: (name, props) => {
      ga4.push({ name, props });
    }
  });

  const calls = [
    () => client.trackSpecV2Opened({ spec_id: 'saas-crm' }),
    () => client.trackSpecV2ViewSwitched('wireframes', { spec_id: 'saas-crm' }),
    () => client.trackSpecV2ScreenSelected({ spec_id: 'saas-crm', screen_id: 'SCR-002' }),
    () => client.trackSpecV2WireframeReqClicked({ spec_id: 'saas-crm', requirement_id: 'REQ-001' }),
    () => client.trackSpecV2LegacyUpgradeClicked({ spec_id: 'legacy-1' }),
    () => client.trackSpecV2LegacyUpgradeCompleted({ spec_id: 'legacy-1' }),
    () => client.trackSpecV2GtmAddonRequested({ spec_id: 'saas-crm' }),
    () => client.trackSpecV2SentToWorkspace({ spec_id: 'saas-crm' })
  ];

  for (const call of calls) {
    const result = await call();
    assert.equal(result.ok, true);
  }

  assert.equal(posts.length, 8);
  assert.equal(ga4.length, 8);
  assert.deepEqual(
    posts.map((p) => p.body.type),
    ALL_EIGHT
  );
  assert.deepEqual(
    ga4.map((g) => g.name),
    ALL_EIGHT
  );

  for (const post of posts) {
    assert.equal(post.url, 'https://analytics.test/api/analytics/event');
    assert.equal(post.body.anonId, 'anon-fixed-1');
    assert.equal(post.body.entityType, 'spec_v2');
    assert.equal(post.body.metadata.anon_id, 'anon-fixed-1');
  }

  const viewPost = posts.find((p) => p.body.type === 'spec_v2_view_switched');
  assert.equal(viewPost.body.metadata.view, 'wireframes');
});

test('default transport uses keepalive: true via fetchImpl', async () => {
  const fetches = [];
  const client = createSpecV2Telemetry({
    apiBaseUrl: 'https://analytics.test',
    storage: memoryStorage(),
    fetchImpl: async (url, init) => {
      fetches.push({ url, init });
      return { ok: true };
    },
    ga4Dispatch: () => {}
  });

  await client.trackSpecV2Opened({ spec_id: 'x' });
  assert.equal(fetches.length, 1);
  assert.equal(fetches[0].init.method, 'POST');
  assert.equal(fetches[0].init.keepalive, true);
  assert.match(fetches[0].init.body, /spec_v2_opened/);
});

test('reuses persisted specifys_analytics_anon_id', async () => {
  const storage = memoryStorage({ specifys_analytics_anon_id: 'persisted-anon' });
  const client = createSpecV2Telemetry({ storage, apiBaseUrl: '' });
  assert.equal(client.getAnonId(), 'persisted-anon');
});

test('invalid view is skipped (no dual-write) and does not throw', async () => {
  const posts = [];
  const ga4 = [];
  const client = createSpecV2Telemetry({
    apiBaseUrl: 'https://analytics.test',
    transport: async (url, body) => {
      posts.push(body);
      return { ok: true };
    },
    ga4Dispatch: (name, props) => ga4.push({ name, props })
  });

  const result = await client.trackSpecV2ViewSwitched('not_a_view', { spec_id: 'x' });
  assert.equal(result.ok, false);
  assert.equal(result.skipped, true);
  assert.equal(posts.length, 0);
  assert.equal(ga4.length, 0);
});

test('fire-and-forget: transport failures are swallowed', async () => {
  const client = createSpecV2Telemetry({
    apiBaseUrl: 'https://analytics.test',
    transport: async () => {
      throw new Error('network down');
    },
    ga4Dispatch: () => {
      throw new Error('gtag broken');
    }
  });

  await assert.doesNotReject(() => client.trackSpecV2Opened({ spec_id: 'saas-crm' }));
  const result = await client.trackSpecV2ScreenSelected({ screen_id: 'SCR-001' });
  assert.equal(result.ok, true);
});

test('module default helpers never reject (module-level exports)', async () => {
  await assert.doesNotReject(() => trackSpecV2Opened({ spec_id: 'x' }));
  await assert.doesNotReject(() => trackSpecV2ViewSwitched('gtm', { spec_id: 'x' }));
});

test('exposes SpecifysSpecV2Telemetry on globalThis', async () => {
  assert.ok(globalThis.SpecifysSpecV2Telemetry);
  assert.equal(typeof globalThis.SpecifysSpecV2Telemetry.createSpecV2Telemetry, 'function');
  assert.deepEqual([...globalThis.SpecifysSpecV2Telemetry.SPEC_V2_EVENTS], ALL_EIGHT);
});
