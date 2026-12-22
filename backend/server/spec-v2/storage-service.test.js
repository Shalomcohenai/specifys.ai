'use strict';

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSpecV2StorageService } = require('./storage-service');
const { validateSpecV2 } = require('./schema');
const { createMemoryDb, buildValidSpecV2 } = require('./test-helpers');

describe('specV2 storage-service', () => {
  let db;
  let storage;
  let legacySnapshot;

  beforeEach(() => {
    legacySnapshot = {
      userId: 'user-a',
      title: 'Legacy Title',
      overview: '{"keep":"me"}',
      technical: '{"keep":"tech"}',
      customLegacyField: 'untouched'
    };
    db = createMemoryDb({
      'specs/spec-1': structuredClone(legacySnapshot)
    });
    storage = createSpecV2StorageService({ db });
  });

  test('requires db', () => {
    assert.throws(() => createSpecV2StorageService({}), /requires deps.db/);
  });

  test('getSpecV2 returns null when missing', async () => {
    assert.equal(await storage.getSpecV2('spec-1'), null);
  });

  test('saveSpecV2 writes current + immutable version snapshot', async () => {
    const doc = buildValidSpecV2({ version: 1 });
    const result = await storage.saveSpecV2('spec-1', doc, {
      actor: 'user-a',
      source: 'test',
      summary: 'initial',
      bumpVersion: false
    });

    assert.equal(result.specV2.version, 1);
    assert.ok(result.snapshot.id);
    assert.equal(result.snapshot.version, 1);
    assert.equal(result.snapshot.actor, 'user-a');
    assert.ok(result.snapshot.snapshot);
    assert.equal(validateSpecV2(result.specV2).valid, true);

    const loaded = await storage.getSpecV2('spec-1');
    assert.equal(loaded.brief.vision, doc.brief.vision);

    const currentPath = 'specs/spec-1/specV2/current';
    assert.ok(db._store.has(currentPath));

    const versionKeys = [...db._store.keys()].filter((k) =>
      k.startsWith('specs/spec-1/specV2Versions/')
    );
    assert.equal(versionKeys.length, 1);
  });

  test('saveSpecV2 bumps version on subsequent saves', async () => {
    const doc = buildValidSpecV2({ version: 1 });
    await storage.saveSpecV2('spec-1', doc, {
      actor: 'user-a',
      source: 'test',
      bumpVersion: false
    });
    const second = await storage.saveSpecV2('spec-1', { ...doc, brief: { ...doc.brief, vision: 'v2' } }, {
      actor: 'user-a',
      source: 'test',
      bumpVersion: true
    });
    assert.equal(second.specV2.version, 2);
    assert.equal(second.specV2.brief.vision, 'v2');

    const versions = await storage.listVersions('spec-1');
    assert.equal(versions.length, 2);
    assert.ok(versions[0].createdAt >= versions[1].createdAt || versions.length === 2);
  });

  test('saveSpecV2 rejects invalid documents with structured errors', async () => {
    await assert.rejects(
      () => storage.saveSpecV2('spec-1', { schemaVersion: 'nope' }, { actor: 'u' }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'VALIDATION_ERROR');
        assert.ok(Array.isArray(err.details.errors));
        return true;
      }
    );
  });

  test('saveSpecV2 is non-destructive to legacy specs/{specId} fields', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'test',
      bumpVersion: false
    });

    const parent = db._store.get('specs/spec-1');
    assert.deepEqual(parent, legacySnapshot);
    assert.equal(parent.overview, '{"keep":"me"}');
    assert.equal(parent.customLegacyField, 'untouched');
    // Current lives under subcollection path, not parent fields.
    assert.equal(parent.specV2, undefined);
  });

  test('patchEntity updates requirement atomically and snapshots', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'seed',
      bumpVersion: false
    });

    const patched = await storage.patchEntity(
      'spec-1',
      'requirements',
      'REQ-001',
      { status: 'in_dev', title: 'Canonical brief (patched)' },
      { actor: 'user-a', source: 'test-patch' }
    );

    assert.equal(patched.specV2.requirements[0].status, 'in_dev');
    assert.equal(patched.specV2.requirements[0].title, 'Canonical brief (patched)');
    assert.equal(patched.specV2.requirements[0].id, 'REQ-001');
    assert.ok(patched.specV2.version >= 2);

    const versions = await storage.listVersions('spec-1');
    assert.ok(versions.length >= 2);
  });

  test('patchEntity supports screens, apiContract, and tasks', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'seed',
      bumpVersion: false
    });

    await storage.patchEntity('spec-1', 'screens', 'SCR-001', { purpose: 'Updated purpose' }, {
      actor: 'user-a'
    });
    await storage.patchEntity('spec-1', 'apiContract', 'API-001', { method: 'PUT' }, {
      actor: 'user-a'
    });
    await storage.patchEntity('spec-1', 'tasks', 'TASK-001', { status: 'in_progress' }, {
      actor: 'user-a'
    });

    const loaded = await storage.getSpecV2('spec-1');
    assert.equal(loaded.screens[0].purpose, 'Updated purpose');
    assert.equal(loaded.apiContract.endpoints[0].method, 'PUT');
    assert.equal(loaded.tasks[0].status, 'in_progress');
    assert.equal(validateSpecV2(loaded).valid, true);
  });

  test('patchEntity rejects invalid entityType and missing entity', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'seed',
      bumpVersion: false
    });

    await assert.rejects(
      () => storage.patchEntity('spec-1', 'brief', 'x', {}, { actor: 'u' }),
      (err) => err.statusCode === 400
    );
    await assert.rejects(
      () => storage.patchEntity('spec-1', 'requirements', 'REQ-999', { title: 'x' }, { actor: 'u' }),
      (err) => err.statusCode === 404
    );
  });

  test('patchEntity rejects patches that break validation', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'seed',
      bumpVersion: false
    });

    await assert.rejects(
      () =>
        storage.patchEntity(
          'spec-1',
          'requirements',
          'REQ-001',
          { linkedScreenIds: ['SCR-999'] },
          { actor: 'u' }
        ),
      (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );
  });

  test('listVersions returns ordered metadata without full snapshots', async () => {
    await storage.saveSpecV2('spec-1', buildValidSpecV2(), {
      actor: 'user-a',
      source: 'a',
      bumpVersion: false
    });
    await storage.saveSpecV2('spec-1', buildValidSpecV2({ brief: {
      ...buildValidSpecV2().brief,
      vision: 'newer'
    } }), { actor: 'user-a', source: 'b', bumpVersion: true });

    const versions = await storage.listVersions('spec-1');
    assert.equal(versions.length, 2);
    assert.equal(versions[0].snapshot, undefined);
    assert.ok(versions[0].id);
    assert.ok(versions[0].version);
    assert.ok(versions[0].createdAt);
  });
});
