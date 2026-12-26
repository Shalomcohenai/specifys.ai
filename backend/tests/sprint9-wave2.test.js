'use strict';

/**
 * Sprint 9 Wave 2 — wizard credit accounting, share read-only API,
 * and wizard → GET /api/v2/specs/:id + workspace dual-write verification.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const {
  createSprint8SpecRouter,
  createSprint8TelemetryRouter
} = require('../server/spec-v2/sprint8-routes');
const { createSpecV2Router } = require('../server/spec-v2/routes');
const { createSpecV2StorageService } = require('../server/spec-v2/storage-service');
const {
  createControlPlaneRouter
} = require('../server/control-plane');
const { buildDeterministicSpecV2 } = require('../server/spec-v2/founder-spec-generator');
const { createMemoryDb, authAs } = require('../server/spec-v2/test-helpers');

function authOptionalAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    if (req.headers.authorization === 'Bearer bad') {
      req.user = null;
      return next();
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withApp(mountFn, fn) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  mountFn(app);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    const body = {
      success: false,
      error: {
        code: err.code || err.errorCode || 'ERROR',
        message: err.message,
        ...(err.details && typeof err.details === 'object' ? err.details : {})
      },
      code: err.code || err.errorCode || 'ERROR',
      details: err.details
    };
    res.status(status).json(body);
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { token, body, headers: extra } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, text };
}

const WIZARD_BODY = {
  appName: 'CreditGate CRM',
  ideaSummary: 'Track founder pipeline without spreadsheet chaos',
  targetUsers: 'Founder-led B2B teams',
  mustHaveFeatures: ['Deal board', 'Reminders'],
  selectedIntegrations: ['stripe'],
  launchGoal: '10 pilots'
};

describe('Sprint 9 Wave 2 — wizard credit accounting', () => {
  let db;
  let consumeCalls;

  beforeEach(() => {
    db = createMemoryDb({});
    consumeCalls = [];
  });

  function makeRouter({ getAvailableCredits, consumeCredit } = {}) {
    return createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      shareRateLimit: (_req, _res, next) => next(),
      getAvailableCredits:
        getAvailableCredits ||
        (async () => ({ unlimited: false, total: 1 })),
      consumeCredit:
        consumeCredit ||
        (async (userId, specId) => {
          consumeCalls.push({ userId, specId });
          return { success: true, unlimited: false, remaining: 0, creditType: 'free' };
        })
    });
  }

  test('Free plan with credits > 0 atomically decrements on persist', async () => {
    const router = makeRouter();
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        token: 'ok',
        body: WIZARD_BODY
      });
      assert.equal(res.status, 201);
      assert.equal(res.json.persisted, true);
      assert.ok(res.json.specId);
      assert.equal(consumeCalls.length, 1);
      assert.equal(consumeCalls[0].userId, 'user-a');
      assert.equal(consumeCalls[0].specId, res.json.specId);
      assert.equal(res.json.credits.consumed, true);
      assert.equal(res.json.credits.unlimited, false);
    });
  });

  test('Free plan with credits <= 0 returns 402 INSUFFICIENT_CREDITS', async () => {
    const router = makeRouter({
      getAvailableCredits: async () => ({ unlimited: false, total: 0 }),
      consumeCredit: async () => {
        throw new Error('should not consume');
      }
    });
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const before = db._store.size;
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        token: 'ok',
        body: WIZARD_BODY
      });
      assert.equal(res.status, 402);
      assert.equal(res.json.success, false);
      assert.equal(res.json.error.code, 'INSUFFICIENT_CREDITS');
      assert.match(res.json.error.message, /free spec credit/i);
      assert.equal(res.json.error.upgradeUrl, '/pages/pricing.html');
      assert.equal(db._store.size, before);
      assert.equal(consumeCalls.length, 0);
    });
  });

  test('Pro / unlimited bypasses credit decrement', async () => {
    const router = makeRouter({
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => {
        throw new Error('Pro must not consume');
      }
    });
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        token: 'ok',
        body: WIZARD_BODY
      });
      assert.equal(res.status, 201);
      assert.equal(res.json.credits.unlimited, true);
      assert.equal(res.json.credits.consumed, false);
      assert.equal(consumeCalls.length, 0);
    });
  });

  test('demoMode stays free and unauthenticated (no credit check)', async () => {
    let availableCalled = false;
    const router = makeRouter({
      getAvailableCredits: async () => {
        availableCalled = true;
        return { unlimited: false, total: 0 };
      }
    });
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        body: { ...WIZARD_BODY, demoMode: true }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.demoMode, true);
      assert.equal(res.json.persisted, false);
      assert.equal(availableCalled, false);
      assert.equal(consumeCalls.length, 0);
    });
  });
});

describe('Sprint 9 Wave 2 — share read-only API', () => {
  let db;
  let router;
  const seed = buildDeterministicSpecV2(WIZARD_BODY);

  beforeEach(() => {
    db = createMemoryDb({
      'specs/spec-owned': {
        userId: 'user-a',
        title: seed.title,
        specV2: seed,
        schemaVersion: '2.0',
        version: 1,
        email: 'owner@example.com',
        userEmail: 'owner@example.com'
      },
      'specs/spec-foreign': {
        userId: 'other',
        title: 'Foreign',
        specV2: seed,
        version: 1
      }
    });
    router = createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      shareRateLimit: (_req, _res, next) => next(),
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => ({ success: true, unlimited: true })
    });
  });

  test('POST /:specId/share requires auth (401)', async () => {
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/spec-owned/share');
      assert.equal(res.status, 401);
    });
  });

  test('POST /:specId/share enforces ownership (403) and missing (404)', async () => {
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const forbidden = await request(base, 'POST', '/api/v2/spec/spec-foreign/share', {
        token: 'ok'
      });
      assert.equal(forbidden.status, 403);

      const missing = await request(base, 'POST', '/api/v2/spec/nope/share', {
        token: 'ok'
      });
      assert.equal(missing.status, 404);
    });
  });

  test('POST /:specId/share creates token and returns shareUrl; second call reuses', async () => {
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const first = await request(base, 'POST', '/api/v2/spec/spec-owned/share', {
        token: 'ok'
      });
      assert.equal(first.status, 200);
      assert.equal(first.json.ok, true);
      assert.equal(first.json.specId, 'spec-owned');
      assert.ok(first.json.shareToken.length >= 24);
      assert.equal(
        first.json.shareUrl,
        `/pages/spec-v2.html?share=${first.json.shareToken}`
      );

      const parent = db._store.get('specs/spec-owned');
      assert.equal(parent.shareToken, first.json.shareToken);
      assert.ok(parent.sharedAt);

      const second = await request(base, 'POST', '/api/v2/spec/spec-owned/share', {
        token: 'ok'
      });
      assert.equal(second.status, 200);
      assert.equal(second.json.shareToken, first.json.shareToken);
    });
  });

  test('GET /shared/:shareToken is public read-only and strips PII', async () => {
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const created = await request(base, 'POST', '/api/v2/spec/spec-owned/share', {
        token: 'ok'
      });
      const token = created.json.shareToken;

      const res = await request(base, 'GET', `/api/v2/spec/shared/${token}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.ok, true);
      assert.equal(res.json.readOnly, true);
      assert.equal(res.json.title, seed.title);
      assert.ok(res.json.specV2);
      assert.equal(res.json.userId, undefined);
      assert.equal(res.json.email, undefined);
      assert.equal(res.json.userEmail, undefined);
      assert.equal(res.json.shareToken, undefined);
      assert.equal(res.json.specV2.userId, undefined);

      // Prove no write: sharedAt/shareToken unchanged, no extra docs from GET
      const beforeKeys = [...db._store.keys()].sort().join(',');
      await request(base, 'GET', `/api/v2/spec/shared/${token}`);
      const afterKeys = [...db._store.keys()].sort().join(',');
      assert.equal(afterKeys, beforeKeys);

      const missing = await request(base, 'GET', '/api/v2/spec/shared/not-a-real-token-zzzz');
      assert.equal(missing.status, 404);
    });
  });
});

describe('Sprint 9 Wave 2 — wizard dual-write readable by Spec + Workspace GET', () => {
  test('wizard-generate → GET /api/v2/specs/:id and GET /api/v2/workspace/:id return 200', async () => {
    const db = createMemoryDb({});
    const sprint8 = createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      shareRateLimit: (_req, _res, next) => next(),
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => ({ success: true, unlimited: true })
    });
    const specsRouter = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });
    const controlPlane = createControlPlaneRouter({
      db,
      authMiddleware: authAs('user-a')
    });

    await withApp(
      (app) => {
        app.use('/api/v2/spec', sprint8);
        app.use('/api/v2/specs', specsRouter);
        app.use('/api/v2', controlPlane);
      },
      async (base) => {
        const created = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
          token: 'ok',
          body: WIZARD_BODY
        });
        assert.equal(created.status, 201);
        const specId = created.json.specId;
        assert.ok(specId);
        assert.ok(db._store.has(`specs/${specId}`));
        assert.ok(db._store.has(`specs/${specId}/specV2/current`));
        assert.ok(db._store.has(`specs/${specId}/workspace/state`));

        const getSpec = await request(base, 'GET', `/api/v2/specs/${specId}`, {
          token: 'ok'
        });
        assert.equal(getSpec.status, 200);
        assert.equal(getSpec.json.success, true);
        assert.ok(getSpec.json.specV2);
        assert.equal(getSpec.json.specV2.schemaVersion, '2.0');
        assert.equal(getSpec.json.upgraded, true);
        assert.equal(getSpec.json.legacyAvailable, undefined);

        const getWs = await request(base, 'GET', `/api/v2/workspace/${specId}`, {
          token: 'ok'
        });
        assert.equal(getWs.status, 200);
        const ws = getWs.json.workspace || getWs.json;
        assert.ok(ws.requirements?.length > 0 || ws.tasks?.length > 0);
      }
    );
  });

  test('GET /api/v2/specs/:id falls back to parent.specV2 when subcollection missing', async () => {
    const seedSpec = buildDeterministicSpecV2(WIZARD_BODY);
    const db = createMemoryDb({
      'specs/parent-only': {
        userId: 'user-a',
        title: seedSpec.title,
        specV2: seedSpec,
        schemaVersion: '2.0',
        version: 1
      }
    });
    const specsRouter = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });

    await withApp((app) => app.use('/api/v2/specs', specsRouter), async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/parent-only', { token: 'ok' });
      assert.equal(res.status, 200);
      assert.equal(res.json.upgraded, true);
      assert.equal(res.json.specV2.title, seedSpec.title);
      // Hydrate should write canonical path
      assert.ok(db._store.has('specs/parent-only/specV2/current'));
    });
  });
});

describe('Sprint 9 — Quick-Add persistence across GET specs, ask-ai, and shared', () => {
  test('wizard → quick-add (screen+integration+feature+checklist) visible on GET/ask-ai/shared', async () => {
    const db = createMemoryDb({});
    const sprint8 = createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      shareRateLimit: (_req, _res, next) => next(),
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => ({ success: true, unlimited: true })
    });
    const specsRouter = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });

    await withApp(
      (app) => {
        app.use('/api/v2/spec', sprint8);
        app.use('/api/v2/specs', specsRouter);
      },
      async (base) => {
        const created = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
          token: 'ok',
          body: WIZARD_BODY
        });
        assert.equal(created.status, 201);
        const specId = created.json.specId;
        assert.ok(specId);
        assert.ok(db._store.has(`specs/${specId}/specV2/current`));

        const screen = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'screen', name: 'Client Approvals', purpose: 'Approve client work' }
        });
        assert.equal(screen.status, 200);
        assert.ok(
          (screen.json.specV2.screens || []).some((s) => s.name === 'Client Approvals')
        );

        const integ = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'integration', service: 'Slack Alerts', purpose: 'Notify the team' }
        });
        assert.equal(integ.status, 200);
        assert.ok(
          (integ.json.specV2.integrations || []).some((i) =>
            /slack/i.test(`${i.name || ''} ${i.service || ''} ${i.id || ''}`)
          )
        );

        const feature = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'feature', title: 'Weekly client summary', priority: 'must' }
        });
        assert.equal(feature.status, 200);
        assert.ok(
          (feature.json.specV2.requirements || []).some((r) =>
            /Weekly client summary/i.test(r.title || '')
          )
        );

        // UI Launch & Marketing keys (phase-0-0 = first Pre-Launch item).
        const checkA = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'checklist_toggle', itemId: 'phase-0-0', done: true }
        });
        assert.equal(checkA.status, 200);
        assert.equal(checkA.json.specV2.checklistState['phase-0-0'], true);
        assert.equal(
          checkA.json.specV2.gtm.launchChecklist.find((c) => c.phase === 'Pre-Launch')?.done,
          true
        );

        const checkB = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'checklist_toggle', itemId: 'phase-1-0', done: true }
        });
        assert.equal(checkB.status, 200);
        assert.equal(checkB.json.specV2.checklistState['phase-1-0'], true);

        // Dual-write: parent + subcollection must both carry the new version.
        const parent = db._store.get(`specs/${specId}`);
        const current = db._store.get(`specs/${specId}/specV2/current`);
        assert.ok(parent?.specV2);
        assert.ok(current);
        assert.equal(parent.specV2.version, current.version);
        assert.ok(parent.specV2.version > 1);
        assert.ok(parent.specV2.screens.some((s) => s.name === 'Client Approvals'));
        assert.ok(current.screens.some((s) => s.name === 'Client Approvals'));
        assert.equal(current.checklistState['phase-0-0'], true);
        assert.equal(current.checklistState['phase-1-0'], true);

        // Smoking-gun regression: signed-in GET must NOT return stale v1.
        const getSpec = await request(base, 'GET', `/api/v2/specs/${specId}`, {
          token: 'ok'
        });
        assert.equal(getSpec.status, 200);
        assert.ok(getSpec.json.specV2.version > 1);
        assert.ok(
          getSpec.json.specV2.screens.some((s) => s.name === 'Client Approvals')
        );
        assert.ok(
          getSpec.json.specV2.integrations.some((i) =>
            /slack/i.test(`${i.name || ''} ${i.service || ''}`)
          )
        );
        assert.ok(
          getSpec.json.specV2.requirements.some((r) =>
            /Weekly client summary/i.test(r.title || '')
          )
        );
        assert.equal(getSpec.json.specV2.checklistState['phase-0-0'], true);
        assert.equal(getSpec.json.specV2.checklistState['phase-1-0'], true);

        // Ask AI must read the same freshest document (screens + integrations).
        const askScreens = await request(base, 'POST', `/api/v2/spec/${specId}/ask-ai`, {
          token: 'ok',
          body: { question: 'Which screens are in this plan?' }
        });
        assert.equal(askScreens.status, 200);
        assert.equal(askScreens.json.mutated, false);
        assert.match(askScreens.json.answer, /Client Approvals/i);

        const askInteg = await request(base, 'POST', `/api/v2/spec/${specId}/ask-ai`, {
          token: 'ok',
          body: { question: 'Which integrations does this app need?' }
        });
        assert.equal(askInteg.status, 200);
        assert.equal(askInteg.json.mutated, false);
        assert.match(askInteg.json.answer, /Slack/i);

        // Shared read-only must also show Quick-Add + checklist ticks.
        const share = await request(base, 'POST', `/api/v2/spec/${specId}/share`, {
          token: 'ok'
        });
        assert.equal(share.status, 200);
        const shared = await request(
          base,
          'GET',
          `/api/v2/spec/shared/${share.json.shareToken}`
        );
        assert.equal(shared.status, 200);
        assert.ok(
          shared.json.specV2.screens.some((s) => s.name === 'Client Approvals')
        );
        assert.ok(
          shared.json.specV2.integrations.some((i) =>
            /slack/i.test(`${i.name || ''} ${i.service || ''}`)
          )
        );
        assert.ok(
          shared.json.specV2.requirements.some((r) =>
            /Weekly client summary/i.test(r.title || '')
          )
        );
        assert.equal(shared.json.specV2.checklistState['phase-0-0'], true);
        assert.equal(shared.json.specV2.checklistState['phase-1-0'], true);
      }
    );
  });

  test('GET /api/v2/specs/:id prefers newer parent.specV2 over stale subcollection', async () => {
    const seed = buildDeterministicSpecV2(WIZARD_BODY);
    const stale = { ...seed, version: 1, updatedAt: '2020-01-01T00:00:00.000Z' };
    const fresh = {
      ...seed,
      version: 4,
      updatedAt: '2026-12-26T00:00:00.000Z',
      screens: [
        ...(seed.screens || []),
        {
          id: 'SCR-999',
          name: 'Client Approvals',
          purpose: 'Approve',
          requirementIds: [],
          apiIds: [],
          taskIds: [],
          userFlowNextIds: [],
          position: { x: 0, y: 0 }
        }
      ],
      checklistState: { 'phase-0-0': true }
    };
    const db = createMemoryDb({
      'specs/drifted': {
        userId: 'user-a',
        title: fresh.title,
        specV2: fresh,
        schemaVersion: '2.0',
        version: 4
      },
      'specs/drifted/specV2/current': stale
    });
    const specsRouter = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });

    await withApp((app) => app.use('/api/v2/specs', specsRouter), async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/drifted', { token: 'ok' });
      assert.equal(res.status, 200);
      assert.equal(res.json.specV2.version, 4);
      assert.ok(res.json.specV2.screens.some((s) => s.name === 'Client Approvals'));
      assert.equal(res.json.specV2.checklistState['phase-0-0'], true);
      // Stale subcollection should be healed.
      const healed = db._store.get('specs/drifted/specV2/current');
      assert.equal(healed.version, 4);
      assert.ok(healed.screens.some((s) => s.name === 'Client Approvals'));
    });
  });
});
