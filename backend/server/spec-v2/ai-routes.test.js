'use strict';

/**
 * Sprint 5 Wave 1 — Spec V2 AI route wiring tests.
 * Covers POST /generate, /:specId/screens/:screenId/wireframe, /:specId/gtm.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSpecV2Router } = require('./routes');
const { createSpecV2StorageService } = require('./storage-service');
const { validateSpecV2 } = require('./schema');
const {
  createMemoryDb,
  authAs,
  withServer,
  request,
  buildValidSpecV2,
  buildLegacySpec
} = require('./test-helpers');

describe('specV2 AI routes', () => {
  let db;
  let router;
  let generateCalls;
  let wireframeCalls;
  let gtmCalls;

  beforeEach(() => {
    generateCalls = [];
    wireframeCalls = [];
    gtmCalls = [];

    const legacy = buildLegacySpec({ userId: 'user-a', id: 'spec-1' });
    db = createMemoryDb({
      'specs/spec-1': legacy,
      'specs/foreign': { ...buildLegacySpec(), userId: 'other', id: 'foreign', title: 'Foreign' }
    });

    router = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db }),
      generateSpecV2Core: async (opts) => {
        generateCalls.push(opts);
        return {
          schemaVersion: '2.0',
          brief: {
            title: opts.title || 'Generated App',
            summary: opts.idea,
            problem: 'Problem',
            targetUsers: ['Builders'],
            goals: ['Ship MVP'],
            nonGoals: ['Enterprise'],
            successMetrics: ['Happy path works']
          },
          requirements: [
            {
              id: 'REQ-001',
              title: 'Core journey',
              description: 'Primary flow',
              priority: 'must',
              acceptanceCriteria: ['Works'],
              linkedScreenIds: [],
              linkedApiIds: [],
              linkedTaskIds: []
            }
          ],
          screens: [
            {
              id: 'SCR-001',
              name: 'Home',
              purpose: 'Landing',
              route: '/',
              requirementIds: ['REQ-001'],
              userFlowNextIds: [],
              wireframe: {
                layout: 'single-column',
                components: [],
                states: ['default']
              }
            }
          ],
          architecture: {
            summary: 'Simple stack',
            stack: ['Node'],
            nodes: [{ id: 'web', label: 'Web' }],
            edges: [],
            dataModels: [{ name: 'Item', fields: [], relations: [] }]
          },
          apiContract: {
            basePath: '/api',
            authStrategy: 'bearer',
            endpoints: [
              {
                id: 'API-001',
                method: 'GET',
                path: '/api/items',
                requirementIds: ['REQ-001'],
                requestSchema: null,
                responseSchema: { type: 'object' }
              }
            ]
          },
          tasks: [
            {
              id: 'TASK-001',
              title: 'Build home',
              description: 'Implement SCR-001',
              requirementIds: ['REQ-001'],
              screenIds: ['SCR-001'],
              apiIds: ['API-001'],
              agentBriefSeed: { goal: 'Ship home' }
            }
          ],
          mode: 'fallback',
          meta: { mode: 'fallback' }
        };
      },
      generateScreenWireframe: async (opts) => {
        wireframeCalls.push(opts);
        return {
          screenId: opts.screen?.id || 'SCR-001',
          layout: 'form',
          viewport: 'desktop',
          components: [
            {
              id: 'cmp-1',
              type: 'input',
              label: 'Email',
              requirementIds: ['REQ-001']
            }
          ],
          states: ['default', 'error'],
          linkedRequirementIds: ['REQ-001'],
          mode: 'fallback',
          source: 'heuristic'
        };
      },
      generateGoToMarketAddon: async (opts) => {
        gtmCalls.push(opts);
        return {
          positioning: 'Position',
          icp: 'ICP',
          competitorWedges: ['Wedge'],
          messagingAngles: ['Angle'],
          launchChannels: ['Channel'],
          geoSeoPlan: {
            primaryKeywords: ['kw'],
            geoTargets: ['US'],
            contentPillars: ['Pillar']
          },
          mode: 'fallback',
          source: 'heuristic'
        };
      }
    });
  });

  test('POST /generate requires auth and idea', async () => {
    await withServer(router, async (base) => {
      const noAuth = await request(base, 'POST', '/api/v2/specs/generate', {
        body: { idea: 'x' }
      });
      assert.equal(noAuth.status, 401);

      const noIdea = await request(base, 'POST', '/api/v2/specs/generate', {
        token: 'ok',
        body: {}
      });
      assert.equal(noIdea.status, 400);
      assert.equal(noIdea.json.code, 'MISSING_REQUIRED_FIELD');
    });
  });

  test('POST /generate creates owned spec + specV2/current + version snapshot', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'POST', '/api/v2/specs/generate', {
        token: 'ok',
        body: { idea: 'A kanban board for freelancers', title: 'FlowBoard', offline: true }
      });
      assert.equal(res.status, 201);
      assert.equal(res.json.success, true);
      assert.ok(res.json.specId);
      assert.equal(res.json.specV2.schemaVersion, '2.0');
      assert.ok(res.json.snapshot.id);
      assert.equal(generateCalls.length, 1);
      assert.equal(generateCalls[0].idea, 'A kanban board for freelancers');

      const parent = db._store.get(`specs/${res.json.specId}`);
      assert.equal(parent.userId, 'user-a');
      assert.ok(parent.title);

      const current = db._store.get(`specs/${res.json.specId}/specV2/current`);
      assert.ok(current);
      assert.equal(validateSpecV2(current).valid, true);

      const versions = [...db._store.keys()].filter((k) =>
        k.startsWith(`specs/${res.json.specId}/specV2Versions/`)
      );
      assert.equal(versions.length, 1);

      // "generate" must not be captured by /:specId
      const mistook = await request(base, 'GET', '/api/v2/specs/generate', { token: 'ok' });
      assert.equal(mistook.status, 404);
    });
  });

  test('POST /:specId/screens/:screenId/wireframe updates screen atomically', async () => {
    await withServer(router, async (base) => {
      await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body: buildValidSpecV2()
      });

      const res = await request(base, 'POST', '/api/v2/specs/spec-1/screens/SCR-001/wireframe', {
        token: 'ok',
        body: { offline: true }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.equal(res.json.screenId, 'SCR-001');
      assert.equal(res.json.wireframe.layout, 'form');
      assert.equal(res.json.screen.wireframe.layout, 'form');
      assert.ok(res.json.specV2.screens[0].wireframe.components.length >= 1);
      assert.ok(res.json.snapshot.id);
      assert.equal(wireframeCalls.length, 1);

      const forbidden = await request(
        base,
        'POST',
        '/api/v2/specs/foreign/screens/SCR-001/wireframe',
        { token: 'ok', body: {} }
      );
      assert.equal(forbidden.status, 403);

      const missingScreen = await request(
        base,
        'POST',
        '/api/v2/specs/spec-1/screens/SCR-999/wireframe',
        { token: 'ok', body: {} }
      );
      assert.equal(missingScreen.status, 404);
    });
  });

  test('POST /:specId/gtm saves goToMarket and respects include flags', async () => {
    await withServer(router, async (base) => {
      await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body: buildValidSpecV2()
      });

      const res = await request(base, 'POST', '/api/v2/specs/spec-1/gtm', {
        token: 'ok',
        body: { includeMarket: true, includeSeoGeo: true, offline: true }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.ok(res.json.goToMarket.generatedAt);
      assert.equal(res.json.goToMarket.market.positioning, 'Position');
      assert.deepEqual(res.json.goToMarket.seoGeo.primaryKeywords, ['kw']);
      assert.equal(res.json.specV2.goToMarket.market.icp, 'ICP');
      assert.ok(res.json.snapshot.id);
      assert.equal(gtmCalls.length, 1);
      assert.equal(gtmCalls[0].includeMarket, true);
      assert.equal(gtmCalls[0].includeSeoGeo, true);

      const seoOnly = await request(base, 'POST', '/api/v2/specs/spec-1/gtm', {
        token: 'ok',
        body: { includeMarket: false, includeSeoGeo: true }
      });
      assert.equal(seoOnly.status, 200);
      assert.equal(seoOnly.json.goToMarket.market, undefined);
      assert.ok(seoOnly.json.goToMarket.seoGeo);

      const forbidden = await request(base, 'POST', '/api/v2/specs/foreign/gtm', {
        token: 'ok',
        body: {}
      });
      assert.equal(forbidden.status, 403);
    });
  });
});
