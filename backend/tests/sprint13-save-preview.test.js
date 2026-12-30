'use strict';

/**
 * Save the previewed Spec after sign-in. No second AI generation.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const { createSprint8SpecRouter } = require('../server/spec-v2/sprint8-routes');
const { createControlPlaneRouter } = require('../server/control-plane');
const { createMemoryDb, authAs } = require('../server/spec-v2/test-helpers');
const { SAVE_PREVIEW_MAX_BYTES } = require('../server/spec-v2/save-preview');

const WIZARD_BODY = {
  appName: 'Easy Cut',
  ideaSummary: 'An app that helps small barbershops manage appointments and reminders',
  mustHaveFeatures: ['Appointment booking', 'Client reminders'],
  selectedIntegrations: ['whatsapp'],
  launchGoal: '10 shops',
  demoMode: true
};

function authOptionalAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withApp(mountFn, fn) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  mountFn(app);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      success: false,
      error: { code: err.code || 'INTERNAL_ERROR', message: err.message }
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

describe('Sprint 13 — save preview', () => {
  let db;
  let consumeCalls;

  beforeEach(() => {
    db = createMemoryDb({});
    consumeCalls = [];
  });

  function makeRouter(overrides = {}) {
    return createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      savePreviewRateLimit: (_req, _res, next) => next(),
      getAvailableCredits: overrides.getAvailableCredits || (async () => ({ unlimited: false, total: 2 })),
      consumeCredit:
        overrides.consumeCredit ||
        (async (userId, specId) => {
          consumeCalls.push({ userId, specId });
          return { success: true, unlimited: false, remaining: 1 };
        })
    });
  }

  async function demoPreview(base) {
    const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', { body: WIZARD_BODY });
    assert.equal(res.status, 200);
    assert.ok(res.json.previewId);
    return res.json;
  }

  test('saved spec keeps the previewed rename and added screen', async () => {
    const router = makeRouter();
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const preview = await demoPreview(base);
      const specV2 = {
        ...preview.specV2,
        title: 'Renamed Cut Shop',
        userId: 'attacker',
        owner: 'attacker',
        plan: 'pro',
        status: 'published',
        injected: 'drop-me',
        screens: [
          ...preview.specV2.screens,
          {
            id: 'SCR-099',
            name: 'Walk-in list',
            purpose: 'See who is waiting.',
            route: '/walk-in-list',
            userFlowNextIds: [],
            linkedReqIds: [],
            wireframe: { layout: 'stack', components: [], states: [] }
          }
        ]
      };
      const saved = await request(base, 'POST', '/api/v2/spec/save-preview', {
        token: 'ok',
        body: { previewId: preview.previewId, specV2, userId: 'attacker' }
      });
      assert.equal(saved.status, 201);
      assert.equal(saved.json.specV2.title, 'Renamed Cut Shop');
      assert.equal(saved.json.specV2.injected, undefined);
      assert.ok(saved.json.specV2.screens.some((screen) => screen.name === 'Walk-in list'));
      assert.equal(saved.json.specV2.screens.length, preview.specV2.screens.length + 1);
      const parent = db._store.get(`specs/${saved.json.specId}`);
      assert.equal(parent.userId, 'user-a');
      assert.equal(consumeCalls.length, 1);
    });
  });

  test('client owner is ignored and unauthenticated save is rejected', async () => {
    const router = makeRouter();
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const preview = await demoPreview(base);
      const denied = await request(base, 'POST', '/api/v2/spec/save-preview', {
        body: { previewId: preview.previewId, specV2: preview.specV2 }
      });
      assert.equal(denied.status, 401);
    });
  });

  test('oversized and invalid bodies are rejected', async () => {
    const router = makeRouter();
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const preview = await demoPreview(base);
      const invalid = await request(base, 'POST', '/api/v2/spec/save-preview', {
        token: 'ok',
        body: { previewId: preview.previewId, specV2: { title: 'Nope', screens: 'bad' } }
      });
      assert.equal(invalid.status, 400);

      const huge = {
        previewId: preview.previewId,
        specV2: { ...preview.specV2, title: 'x'.repeat(SAVE_PREVIEW_MAX_BYTES) }
      };
      const oversized = await request(base, 'POST', '/api/v2/spec/save-preview', {
        token: 'ok',
        body: huge
      });
      assert.equal(oversized.status, 413);
    });
  });

  test('save-preview → rename → workspace header uses the new name', async () => {
    const router = makeRouter();
    const workspaceRouter = createControlPlaneRouter({
      db,
      authMiddleware: authAs('user-a')
    });
    await withApp((app) => {
      app.use('/api/v2/spec', router);
      app.use('/api/v2', workspaceRouter);
    }, async (base) => {
      const preview = await demoPreview(base);
      const saved = await request(base, 'POST', '/api/v2/spec/save-preview', {
        token: 'ok',
        body: {
          previewId: preview.previewId,
          specV2: { ...preview.specV2, title: 'Garage Appointment Manager' }
        }
      });
      assert.equal(saved.status, 201);
      const specId = saved.json.specId;
      const wsBefore = db._store.get(`specs/${specId}/workspace/state`);
      assert.equal(wsBefore.title, 'Garage Appointment Manager');

      const renamed = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
        token: 'ok',
        body: { kind: 'rename', name: 'Garage Pilot' }
      });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.json.specV2.title, 'Garage Pilot');

      const wsAfter = db._store.get(`specs/${specId}/workspace/state`);
      assert.equal(wsAfter.title, 'Garage Pilot');

      const workspaceGet = await request(base, 'GET', `/api/v2/workspace/${specId}`, {
        token: 'ok'
      });
      assert.equal(workspaceGet.status, 200);
      assert.equal(workspaceGet.json.workspace.title, 'Garage Pilot');

      // Already-renamed docs: Spec title wins even if workspace/state lags.
      db._store.set(`specs/${specId}/workspace/state`, {
        ...wsAfter,
        title: 'Garage Appointment Manager'
      });
      const staleGet = await request(base, 'GET', `/api/v2/workspace/${specId}`, {
        token: 'ok'
      });
      assert.equal(staleGet.status, 200);
      assert.equal(staleGet.json.workspace.title, 'Garage Pilot');
    });
  });

  test('saving the same preview twice creates one spec and consumes one credit', async () => {
    const router = makeRouter();
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const preview = await demoPreview(base);
      const body = { previewId: preview.previewId, specV2: preview.specV2 };
      const first = await request(base, 'POST', '/api/v2/spec/save-preview', { token: 'ok', body });
      const second = await request(base, 'POST', '/api/v2/spec/save-preview', { token: 'ok', body });
      assert.equal(first.status, 201);
      assert.equal(second.status, 200);
      assert.equal(second.json.specId, first.json.specId);
      assert.equal(second.json.idempotent, true);
      assert.equal(consumeCalls.length, 1);
      const specs = [...db._store.keys()].filter((key) => /^specs\/[^/]+$/.test(key));
      assert.equal(specs.length, 1);
    });
  });

  test('free limit reached returns 402 and does not persist', async () => {
    const router = makeRouter({
      getAvailableCredits: async () => ({ unlimited: false, total: 0 }),
      consumeCredit: async () => {
        throw new Error('should not consume');
      }
    });
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const preview = await demoPreview(base);
      const before = db._store.size;
      const res = await request(base, 'POST', '/api/v2/spec/save-preview', {
        token: 'ok',
        body: { previewId: preview.previewId, specV2: preview.specV2 }
      });
      assert.equal(res.status, 402);
      assert.equal(res.json.error.code, 'INSUFFICIENT_CREDITS');
      assert.equal(db._store.size, before);
      assert.equal(consumeCalls.length, 0);
    });
  });

  test('two different previews with one credit leave exactly one saved spec', async () => {
    let remaining = 1;
    const router = makeRouter({
      getAvailableCredits: async () => ({ unlimited: false, total: remaining > 0 ? 1 : 0 }),
      consumeCredit: async (userId, specId) => {
        if (remaining <= 0) {
          const err = new Error('Insufficient credits');
          throw err;
        }
        remaining -= 1;
        consumeCalls.push({ userId, specId });
        return { success: true, unlimited: false, remaining };
      }
    });
    await withApp((app) => app.use('/api/v2/spec', router), async (base) => {
      const firstPreview = await demoPreview(base);
      const secondPreview = await demoPreview(base);
      assert.notEqual(firstPreview.previewId, secondPreview.previewId);

      const [a, b] = await Promise.all([
        request(base, 'POST', '/api/v2/spec/save-preview', {
          token: 'ok',
          body: { previewId: firstPreview.previewId, specV2: firstPreview.specV2 }
        }),
        request(base, 'POST', '/api/v2/spec/save-preview', {
          token: 'ok',
          body: { previewId: secondPreview.previewId, specV2: secondPreview.specV2 }
        })
      ]);

      const statuses = [a.status, b.status].sort();
      assert.deepEqual(statuses, [201, 402]);
      assert.equal(consumeCalls.length, 1);
      const specs = [...db._store.keys()].filter((key) => /^specs\/[^/]+$/.test(key));
      assert.equal(specs.length, 1);
      const previewSaves = [...db._store.keys()].filter((key) => key.startsWith('previewSaves/'));
      assert.equal(previewSaves.length, 1);
      const currentDocs = [...db._store.keys()].filter((key) =>
        /^specs\/[^/]+\/specV2\/current$/.test(key)
      );
      assert.equal(currentDocs.length, 1);
      const workspaceDocs = [...db._store.keys()].filter((key) =>
        /^specs\/[^/]+\/workspace\/state$/.test(key)
      );
      assert.equal(workspaceDocs.length, 1);

      const failed = a.status === 402 ? a : b;
      const won = a.status === 201 ? a : b;
      assert.equal(failed.json.error.code, 'INSUFFICIENT_CREDITS');
      assert.ok(currentDocs[0].startsWith(`specs/${won.json.specId}/`));
    });
  });
});
