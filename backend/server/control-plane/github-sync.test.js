'use strict';

/**
 * GitHub sync endpoint + action template tests (S3-WP4).
 * Run: node --test backend/server/control-plane/github-sync.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createControlPlaneRouter, createTokensService } = require('./index');
const { buildGithubActionTemplate } = require('./github-action-template');
const { createMemoryDb, authAs, withServer, request } = require('./test-helpers');

const UID = 'gh-user';
const SPEC = 'spec-gh';

describe('control-plane github sync', () => {
  let db;
  let router;
  let syncToken;
  let readToken;

  beforeEach(async () => {
    db = createMemoryDb({
      [`specs/${SPEC}`]: {
        userId: UID,
        title: 'GH Spec',
        requirements: [
          {
            id: 'REQ-001',
            title: 'Login',
            description: 'Auth',
            status: 'draft',
            acceptanceCriteria: [],
            updatedAt: new Date().toISOString()
          },
          {
            id: 'REQ-002',
            title: 'Stable',
            description: 'Old',
            status: 'verified',
            acceptanceCriteria: [],
            updatedAt: '2020-01-01T00:00:00.000Z'
          }
        ],
        tasks: [
          {
            id: 'TASK-001',
            title: 'Implement login',
            status: 'in_progress',
            requirementId: 'REQ-001',
            linkedPrs: [],
            agentNotes: []
          }
        ]
      }
    });

    const tokens = createTokensService({ db });
    syncToken = await tokens.createToken(UID, {
      name: 'GH Action',
      scopes: ['github:sync', 'spec:read']
    });
    readToken = await tokens.createToken(UID, {
      name: 'Read',
      scopes: ['spec:read']
    });

    router = createControlPlaneRouter({
      db,
      authMiddleware: authAs(UID),
      tokens
    });
  });

  test('POST github-sync links PR, marks merged tasks done, logs drift for draft reqs', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'POST', `/api/v2/workspace/${SPEC}/github-sync`, {
        token: syncToken.token,
        body: {
          prNumber: 42,
          prUrl: 'https://github.com/org/repo/pull/42',
          title: 'feat: login (REQ-001 TASK-001)',
          body: 'Implements REQ-001',
          changedFiles: ['src/auth/login.ts', 'README.md'],
          state: 'closed',
          merged: true
        }
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.json.linked.reqIds, ['REQ-001']);
      assert.ok(res.json.linked.taskIds.includes('TASK-001'));
      assert.equal(res.json.pr.merged, true);

      const task = res.json.workspace.tasks.find((t) => t.id === 'TASK-001');
      assert.equal(task.status, 'done');
      assert.equal(task.linkedPrs.length, 1);
      assert.equal(task.linkedPrs[0].prNumber, 42);

      const req = res.json.workspace.requirements.find((r) => r.id === 'REQ-001');
      assert.ok(req.linkedPrs.length >= 1);

      const drifts = res.json.workspace.driftAlerts.filter((d) => d.requirementId === 'REQ-001');
      assert.ok(drifts.length >= 1);
      assert.equal(drifts[0].status, 'open');
      assert.equal(drifts[0].source, 'github-sync');

      // Version snapshot written
      assert.ok(res.json.snapshot.id);
      const versions = [...db._store.keys()].filter((k) => k.startsWith(`specs/${SPEC}/versions/`));
      assert.ok(versions.length >= 1);
    });
  });

  test('extracts REQ/TASK from title/body when reqIds omitted', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'POST', `/api/v2/workspace/${SPEC}/github-sync`, {
        token: syncToken.token,
        body: {
          prNumber: 7,
          prUrl: 'https://example.com/7',
          title: 'Fix TASK-001',
          body: 'Related to REQ-001',
          changedFiles: ['a.js'],
          state: 'open',
          merged: false
        }
      });
      assert.equal(res.status, 200);
      assert.ok(res.json.linked.reqIds.includes('REQ-001'));
      assert.ok(res.json.linked.taskIds.includes('TASK-001'));
      const task = res.json.workspace.tasks.find((t) => t.id === 'TASK-001');
      assert.equal(task.status, 'in_progress'); // not merged
    });
  });

  test('requires github:sync scope and ownership', async () => {
    await withServer(router, async (base) => {
      const denied = await request(base, 'POST', `/api/v2/workspace/${SPEC}/github-sync`, {
        token: readToken.token,
        body: { prNumber: 1, title: 'x', merged: false }
      });
      assert.equal(denied.status, 403);

      // Foreign ownership
      db._store.set('specs/foreign', { userId: 'other', title: 'F' });
      const foreign = await request(base, 'POST', '/api/v2/workspace/foreign/github-sync', {
        token: syncToken.token,
        body: { prNumber: 1, title: 'REQ-001', merged: false, changedFiles: [] }
      });
      assert.equal(foreign.status, 403);
    });
  });

  test('GET github-action-template returns YAML with pre-filled specId', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', `/api/v2/workspace/${SPEC}/github-action-template`, {
        token: 'firebase'
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') || '', /yaml|text/);
      assert.match(res.text, new RegExp(SPEC));
      assert.match(res.text, /SPECIFYS_TOKEN/);
      assert.match(res.text, /\/api\/v2\/workspace\//);
      assert.match(res.text, /github-sync/);
      assert.match(res.text, /pull_request/);
    });
  });

  test('drop-in workflow template file exists and is self-contained', () => {
    const file = path.join(
      __dirname,
      '..',
      '..',
      '..',
      '.github',
      'workflows',
      'templates',
      'specifys-drift-check.yml'
    );
    assert.ok(fs.existsSync(file), `missing template at ${file}`);
    const yaml = fs.readFileSync(file, 'utf8');
    assert.match(yaml, /name: Specifys Drift Check/);
    assert.match(yaml, /secrets\.SPECIFYS_TOKEN/);
    assert.match(yaml, /vars\.SPECIFYS_SPEC_ID/);
    assert.match(yaml, /\/api\/v2\/workspace\/\$\{SPEC_ID\}\/github-sync/);
    assert.match(yaml, /Zero GitHub App lock-in/i);
    assert.doesNotMatch(yaml, /app_id|APP_ID|github.?app.?token/i);

    const generated = buildGithubActionTemplate({ specId: 'my-spec' });
    assert.match(generated, /my-spec/);
  });
});
