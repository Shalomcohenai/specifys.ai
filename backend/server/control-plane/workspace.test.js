'use strict';

/**
 * Control-plane workspace sync tests (S3-WP0).
 * Run: node --test backend/server/control-plane/workspace.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  createControlPlaneRouter,
  createWorkspaceService
} = require('./index');
const { createMemoryDb, authAs, withServer, request } = require('./test-helpers');

const UID = 'user-owner';
const SPEC = 'spec-alpha';

function seedLegacySpec(db, overrides = {}) {
  db._store.set(`specs/${SPEC}`, {
    userId: UID,
    title: 'Legacy Spec',
    overview: {
      epics: [
        {
          id: 'E1',
          name: 'Auth',
          stories: [
            {
              id: 'REQ-001',
              title: 'Login',
              description: 'Users can log in',
              acceptanceCriteria: ['Email login works']
            }
          ]
        }
      ]
    },
    tasks: [{ id: 'TASK-001', title: 'Implement login', status: 'todo', requirementId: 'REQ-001' }],
    ...overrides
  });
}

describe('control-plane workspace sync', () => {
  let db;
  let router;

  beforeEach(() => {
    db = createMemoryDb();
    seedLegacySpec(db);
    router = createControlPlaneRouter({
      db,
      authMiddleware: authAs(UID)
    });
  });

  test('GET migrates legacy spec into workspace/state without mutating legacy fields', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      assert.equal(res.status, 200);
      assert.equal(res.json.migrated, true);
      assert.ok(res.json.workspace.requirements.length >= 1);
      assert.equal(res.json.workspace.requirements[0].id, 'REQ-001');
      assert.equal(res.json.workspace.tasks[0].id, 'TASK-001');
      assert.equal(res.json.workspace.version, 1);
      assert.ok(Array.isArray(res.json.workspace.proposedChanges));
      assert.ok(Array.isArray(res.json.workspace.driftAlerts));

      // Legacy top-level fields untouched
      const legacy = db._store.get(`specs/${SPEC}`);
      assert.equal(legacy.title, 'Legacy Spec');
      assert.ok(legacy.overview);

      // State persisted
      assert.ok(db._store.has(`specs/${SPEC}/workspace/state`));

      // Immutable version snapshot written
      const versions = [...db._store.keys()].filter((k) => k.startsWith(`specs/${SPEC}/versions/`));
      assert.equal(versions.length, 1);
      const snap = db._store.get(versions[0]);
      assert.equal(snap.version, 1);
      assert.equal(snap.source, 'legacy_migration');
      assert.ok(snap.state);
      assert.ok(snap.createdAt);
    });
  });

  test('GET returns existing workspace without re-migrating', async () => {
    await withServer(router, async (base) => {
      await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      const res = await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      assert.equal(res.status, 200);
      assert.equal(res.json.migrated, false);
      assert.equal(res.json.workspace.version, 1);
      const versions = [...db._store.keys()].filter((k) => k.startsWith(`specs/${SPEC}/versions/`));
      assert.equal(versions.length, 1);
    });
  });

  test('PUT updates workspace and appends immutable version snapshot', async () => {
    await withServer(router, async (base) => {
      await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      const res = await request(base, 'PUT', `/api/v2/workspace/${SPEC}`, {
        token: 'firebase',
        body: {
          requirements: [
            {
              id: 'REQ-001',
              title: 'Login v2',
              description: 'Updated',
              acceptanceCriteria: ['SSO'],
              status: 'approved',
              priority: 'high'
            }
          ],
          tasks: [
            { id: 'TASK-001', title: 'Implement login', status: 'in_progress', requirementId: 'REQ-001' }
          ]
        }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.workspace.version, 2);
      assert.equal(res.json.workspace.requirements[0].title, 'Login v2');
      assert.ok(res.json.workspace.requirements[0].contentHash);
      assert.ok(res.json.snapshot.id);

      const versions = [...db._store.keys()].filter((k) => k.startsWith(`specs/${SPEC}/versions/`));
      assert.equal(versions.length, 2);
      // Prior snapshot still present (immutable)
      const v1 = [...db._store.values()].find((v) => v && v.version === 1 && v.source === 'legacy_migration');
      assert.ok(v1);
    });
  });

  test('PATCH task updates status and versions', async () => {
    await withServer(router, async (base) => {
      await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      const res = await request(base, 'PATCH', `/api/v2/workspace/${SPEC}/tasks/TASK-001`, {
        token: 'firebase',
        body: { status: 'done', note: 'Finished in PR' }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.task.status, 'done');
      assert.equal(res.json.task.agentNotes.length, 1);
      assert.equal(res.json.workspace.version, 2);
    });
  });

  test('proposal approve applies requirement change + contentHash; reject does not', async () => {
    await withServer(router, async (base) => {
      // Seed structured workspace with pending proposal
      const ws = createWorkspaceService({ db });
      await ws.putWorkspace(SPEC, UID, {
        requirements: [
          {
            id: 'REQ-001',
            title: 'Login',
            description: 'Old',
            acceptanceCriteria: ['a'],
            status: 'approved'
          }
        ],
        tasks: [],
        proposedChanges: [
          {
            id: 'prop_1',
            requirementId: 'REQ-001',
            proposedTitle: 'Login SSO',
            proposedDescription: 'New desc',
            proposedAcceptanceCriteria: ['SSO works'],
            reason: 'Need SSO',
            source: 'test',
            actor: 'agent',
            status: 'pending',
            createdAt: new Date().toISOString(),
            decidedAt: null,
            decidedBy: null
          },
          {
            id: 'prop_2',
            requirementId: 'REQ-001',
            proposedTitle: 'Rejected title',
            proposedDescription: 'Nope',
            proposedAcceptanceCriteria: [],
            reason: 'bad',
            source: 'test',
            actor: 'agent',
            status: 'pending',
            createdAt: new Date().toISOString(),
            decidedAt: null,
            decidedBy: null
          }
        ]
      });

      const beforeHash = db._store.get(`specs/${SPEC}/workspace/state`).requirements[0].contentHash;

      const rejectRes = await request(
        base,
        'POST',
        `/api/v2/workspace/${SPEC}/proposals/prop_2/decision`,
        { token: 'firebase', body: { decision: 'reject' } }
      );
      assert.equal(rejectRes.status, 200);
      assert.equal(rejectRes.json.proposal.status, 'rejected');
      assert.equal(rejectRes.json.workspace.requirements[0].title, 'Login');
      assert.equal(rejectRes.json.workspace.requirements[0].contentHash, beforeHash);

      const approveRes = await request(
        base,
        'POST',
        `/api/v2/workspace/${SPEC}/proposals/prop_1/decision`,
        { token: 'firebase', body: { decision: 'approve' } }
      );
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.json.proposal.status, 'approved');
      assert.equal(approveRes.json.workspace.requirements[0].title, 'Login SSO');
      assert.equal(approveRes.json.workspace.requirements[0].description, 'New desc');
      assert.notEqual(approveRes.json.workspace.requirements[0].contentHash, beforeHash);
      assert.ok(approveRes.json.workspace.requirements[0].updatedAt);
    });
  });

  test('ownership: foreign user gets 403; missing spec 404', async () => {
    const foreign = createControlPlaneRouter({
      db,
      authMiddleware: authAs('other-user')
    });
    await withServer(foreign, async (base) => {
      const forbidden = await request(base, 'GET', `/api/v2/workspace/${SPEC}`, { token: 'firebase' });
      assert.equal(forbidden.status, 403);
      const missing = await request(base, 'GET', '/api/v2/workspace/nope', { token: 'firebase' });
      assert.equal(missing.status, 404);
    });
  });

  test('unauthenticated requests are rejected', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', `/api/v2/workspace/${SPEC}`);
      assert.equal(res.status, 401);
    });
  });
});
