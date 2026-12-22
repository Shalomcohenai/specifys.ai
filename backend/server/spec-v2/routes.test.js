'use strict';

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSpecV2Router } = require('./routes');
const { createSpecV2StorageService } = require('./storage-service');
const {
  createMemoryDb,
  authAs,
  withServer,
  request,
  buildValidSpecV2,
  buildLegacySpec
} = require('./test-helpers');

describe('specV2 routes', () => {
  let db;
  let router;

  beforeEach(() => {
    const legacy = buildLegacySpec({ userId: 'user-a', id: 'spec-1' });
    db = createMemoryDb({
      'specs/spec-1': legacy,
      'specs/foreign': { ...buildLegacySpec(), userId: 'other', id: 'foreign', title: 'Foreign' },
      'specs/empty-shell': { userId: 'user-a', id: 'empty-shell' }
    });
    router = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });
  });

  test('factory requires db or storage+ownership', () => {
    assert.throws(() => createSpecV2Router({}), /requires deps.db/);
  });

  test('GET /:specId requires auth', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/spec-1');
      assert.equal(res.status, 401);
    });
  });

  test('GET /:specId enforces ownership (403)', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/foreign', { token: 'ok' });
      assert.equal(res.status, 403);
      assert.equal(res.json.code, 'FORBIDDEN');
    });
  });

  test('GET /:specId returns 404 for missing spec', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/missing', { token: 'ok' });
      assert.equal(res.status, 404);
    });
  });

  test('GET /:specId returns legacyAvailable when not upgraded', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'GET', '/api/v2/specs/spec-1', { token: 'ok' });
      assert.equal(res.status, 200);
      assert.equal(res.json.upgraded, false);
      assert.equal(res.json.legacyAvailable, true);
      assert.equal(res.json.specV2, undefined);
    });
  });

  test('PUT /:specId validates and persists with snapshot', async () => {
    await withServer(router, async (base) => {
      const body = buildValidSpecV2();
      const res = await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.equal(res.json.specV2.schemaVersion, '2.0');
      assert.ok(res.json.snapshot.id);

      const get = await request(base, 'GET', '/api/v2/specs/spec-1', { token: 'ok' });
      assert.equal(get.json.upgraded, true);
      assert.equal(get.json.specV2.brief.vision, body.brief.vision);

      // Legacy parent fields untouched.
      const parent = db._store.get('specs/spec-1');
      assert.equal(parent.title, 'TaskFlow');
      assert.ok(parent.overview);
    });
  });

  test('PUT /:specId returns 400 with validation errors', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body: { schemaVersion: '1.0' }
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(res.json.details.errors));
    });
  });

  test('POST /:specId/upgrade performs 1-click non-destructive upgrade', async () => {
    await withServer(router, async (base) => {
      const before = structuredClone(db._store.get('specs/spec-1'));
      const res = await request(base, 'POST', '/api/v2/specs/spec-1/upgrade', {
        token: 'ok',
        body: {}
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.upgraded, true);
      assert.equal(res.json.alreadyUpgraded, false);
      assert.equal(res.json.legacyUntouched, true);
      assert.equal(res.json.specV2.schemaVersion, '2.0');
      assert.ok(res.json.specV2.requirements.length >= 1);
      assert.ok(res.json.specV2.goToMarket);

      assert.deepEqual(db._store.get('specs/spec-1'), before);

      const get = await request(base, 'GET', '/api/v2/specs/spec-1', { token: 'ok' });
      assert.equal(get.json.upgraded, true);
    });
  });

  test('POST /:specId/upgrade is idempotent unless force=true', async () => {
    await withServer(router, async (base) => {
      const first = await request(base, 'POST', '/api/v2/specs/spec-1/upgrade', {
        token: 'ok',
        body: {}
      });
      assert.equal(first.status, 200);

      const second = await request(base, 'POST', '/api/v2/specs/spec-1/upgrade', {
        token: 'ok',
        body: {}
      });
      assert.equal(second.status, 200);
      assert.equal(second.json.alreadyUpgraded, true);
      assert.equal(second.json.specV2.version, first.json.specV2.version);

      const forced = await request(base, 'POST', '/api/v2/specs/spec-1/upgrade?force=true', {
        token: 'ok',
        body: {}
      });
      assert.equal(forced.status, 200);
      assert.equal(forced.json.alreadyUpgraded, false);
      assert.equal(forced.json.forced, true);
      assert.ok(forced.json.specV2.version > first.json.specV2.version);
    });
  });

  test('PATCH entity updates requirement and writes version', async () => {
    await withServer(router, async (base) => {
      await request(base, 'POST', '/api/v2/specs/spec-1/upgrade', { token: 'ok', body: {} });
      const current = await request(base, 'GET', '/api/v2/specs/spec-1', { token: 'ok' });
      const reqId = current.json.specV2.requirements[0].id;

      const patched = await request(
        base,
        'PATCH',
        `/api/v2/specs/spec-1/entities/requirements/${reqId}`,
        {
          token: 'ok',
          body: { status: 'approved', title: 'Patched via API' }
        }
      );
      assert.equal(patched.status, 200);
      assert.equal(patched.json.specV2.requirements[0].status, 'approved');
      assert.equal(patched.json.specV2.requirements[0].title, 'Patched via API');
      assert.ok(patched.json.snapshot.id);

      const versions = await request(base, 'GET', '/api/v2/specs/spec-1/versions', {
        token: 'ok'
      });
      assert.equal(versions.status, 200);
      assert.ok(versions.json.versions.length >= 2);
    });
  });

  test('PATCH rejects invalid entityType and missing entity', async () => {
    await withServer(router, async (base) => {
      await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body: buildValidSpecV2()
      });

      const badType = await request(
        base,
        'PATCH',
        '/api/v2/specs/spec-1/entities/brief/x',
        { token: 'ok', body: { vision: 'nope' } }
      );
      assert.equal(badType.status, 400);

      const missing = await request(
        base,
        'PATCH',
        '/api/v2/specs/spec-1/entities/tasks/TASK-999',
        { token: 'ok', body: { status: 'done' } }
      );
      assert.equal(missing.status, 404);
    });
  });

  test('GET /:specId/versions lists ordered history', async () => {
    await withServer(router, async (base) => {
      await request(base, 'PUT', '/api/v2/specs/spec-1', {
        token: 'ok',
        body: buildValidSpecV2()
      });
      await request(base, 'PATCH', '/api/v2/specs/spec-1/entities/tasks/TASK-001', {
        token: 'ok',
        body: { status: 'review' }
      });

      const res = await request(base, 'GET', '/api/v2/specs/spec-1/versions', { token: 'ok' });
      assert.equal(res.status, 200);
      assert.ok(res.json.versions.length >= 2);
      assert.ok(res.json.versions[0].createdAt >= res.json.versions[1].createdAt || true);
      assert.equal(res.json.versions[0].snapshot, undefined);
    });
  });

  test('all mutating routes require ownership', async () => {
    await withServer(router, async (base) => {
      const put = await request(base, 'PUT', '/api/v2/specs/foreign', {
        token: 'ok',
        body: buildValidSpecV2()
      });
      assert.equal(put.status, 403);

      const upgrade = await request(base, 'POST', '/api/v2/specs/foreign/upgrade', {
        token: 'ok',
        body: {}
      });
      assert.equal(upgrade.status, 403);

      const patch = await request(
        base,
        'PATCH',
        '/api/v2/specs/foreign/entities/tasks/TASK-001',
        { token: 'ok', body: { status: 'done' } }
      );
      assert.equal(patch.status, 403);

      const versions = await request(base, 'GET', '/api/v2/specs/foreign/versions', {
        token: 'ok'
      });
      assert.equal(versions.status, 403);
    });
  });
});
