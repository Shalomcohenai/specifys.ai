'use strict';

/**
 * Firestore persistence for canonical specV2 documents.
 *
 * Paths (non-destructive to legacy specs/{specId} fields):
 *   specs/{specId}/specV2/current
 *   specs/{specId}/specV2Versions/{versionId}
 *
 * Injectable `db` for unit tests.
 */

const {
  validateSpecV2,
  PATCHABLE_ENTITY_TYPES,
  nowIso
} = require('./schema');

const CURRENT_DOC_ID = 'current';

function deepClone(value) {
  return structuredClone(value);
}

function httpError(message, statusCode, code, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (details !== undefined) err.details = details;
  return err;
}

/**
 * @param {{ db: object }} deps
 */
function createSpecV2StorageService(deps) {
  if (!deps || !deps.db) {
    throw new Error('createSpecV2StorageService requires deps.db');
  }
  const db = deps.db;

  function specsRef() {
    return db.collection('specs');
  }

  function currentRef(specId) {
    return specsRef().doc(specId).collection('specV2').doc(CURRENT_DOC_ID);
  }

  function versionsRef(specId) {
    return specsRef().doc(specId).collection('specV2Versions');
  }

  /**
   * Write an immutable version snapshot. Never overwrites prior snapshots.
   */
  async function writeVersionSnapshot(specId, { version, actor, source, summary, snapshot }) {
    const createdAt = nowIso();
    const versionId = `v${version}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const record = {
      version: Number(version),
      actor: String(actor || 'system'),
      source: String(source || 'unknown'),
      summary: String(summary || '').slice(0, 2000),
      snapshot: deepClone(snapshot),
      createdAt
    };
    await versionsRef(specId).doc(versionId).set(record);
    return { id: versionId, ...record };
  }

  /**
   * @param {string} specId
   * @returns {Promise<object|null>}
   */
  async function getSpecV2(specId) {
    const snap = await currentRef(specId).get();
    if (!snap.exists) return null;
    return deepClone(snap.data());
  }

  /**
   * Validate + persist current state and append an immutable version snapshot.
   * Does not touch legacy fields on specs/{specId}.
   *
   * @param {string} specId
   * @param {object} specV2Doc
   * @param {{ actor?: string, source?: string, summary?: string, bumpVersion?: boolean }} [meta]
   */
  async function saveSpecV2(specId, specV2Doc, meta = {}) {
    const validation = validateSpecV2(specV2Doc);
    if (!validation.valid) {
      throw httpError('Invalid specV2 document', 400, 'VALIDATION_ERROR', {
        errors: validation.errors
      });
    }

    const existing = await getSpecV2(specId);
    const now = nowIso();
    let nextVersion = Number(specV2Doc.version) || 1;
    if (meta.bumpVersion !== false && existing) {
      nextVersion = Math.max(Number(existing.version) || 0, 0) + 1;
    } else if (!existing && !specV2Doc.version) {
      nextVersion = 1;
    }

    const toSave = {
      ...deepClone(specV2Doc),
      version: nextVersion,
      updatedAt: now,
      createdAt: existing?.createdAt || specV2Doc.createdAt || now
    };

    // Re-validate after version/timestamp normalization.
    const recheck = validateSpecV2(toSave);
    if (!recheck.valid) {
      throw httpError('Invalid specV2 document after normalization', 400, 'VALIDATION_ERROR', {
        errors: recheck.errors
      });
    }

    await currentRef(specId).set(toSave);
    const snapshot = await writeVersionSnapshot(specId, {
      version: nextVersion,
      actor: meta.actor,
      source: meta.source,
      summary: meta.summary || `Save specV2 v${nextVersion}`,
      snapshot: toSave
    });

    return { specV2: toSave, snapshot };
  }

  /**
   * Atomic entity update: load current → patch entity → re-validate → save + snapshot.
   *
   * @param {string} specId
   * @param {'requirements'|'screens'|'apiContract'|'tasks'} entityType
   * @param {string} entityId
   * @param {object} patch
   * @param {{ actor?: string, source?: string, summary?: string }} [meta]
   */
  async function patchEntity(specId, entityType, entityId, patch, meta = {}) {
    if (!PATCHABLE_ENTITY_TYPES.includes(entityType)) {
      throw httpError(
        `Invalid entityType "${entityType}". Must be one of: ${PATCHABLE_ENTITY_TYPES.join(', ')}`,
        400,
        'VALIDATION_ERROR',
        { entityType, allowed: PATCHABLE_ENTITY_TYPES.slice() }
      );
    }
    if (!isPlainObject(patch)) {
      throw httpError('patch must be a plain object', 400, 'VALIDATION_ERROR');
    }

    const current = await getSpecV2(specId);
    if (!current) {
      throw httpError('specV2 not found', 404, 'RESOURCE_NOT_FOUND');
    }

    const next = deepClone(current);
    let found = false;

    if (entityType === 'requirements') {
      const idx = next.requirements.findIndex((r) => r.id === entityId);
      if (idx === -1) {
        throw httpError(`Requirement ${entityId} not found`, 404, 'RESOURCE_NOT_FOUND');
      }
      next.requirements[idx] = applyEntityPatch(next.requirements[idx], patch, 'id');
      found = true;
    } else if (entityType === 'screens') {
      const idx = next.screens.findIndex((s) => s.id === entityId);
      if (idx === -1) {
        throw httpError(`Screen ${entityId} not found`, 404, 'RESOURCE_NOT_FOUND');
      }
      next.screens[idx] = applyEntityPatch(next.screens[idx], patch, 'id');
      found = true;
    } else if (entityType === 'apiContract') {
      const idx = next.apiContract.endpoints.findIndex((e) => e.id === entityId);
      if (idx === -1) {
        throw httpError(`API endpoint ${entityId} not found`, 404, 'RESOURCE_NOT_FOUND');
      }
      next.apiContract.endpoints[idx] = applyEntityPatch(
        next.apiContract.endpoints[idx],
        patch,
        'id'
      );
      found = true;
    } else if (entityType === 'tasks') {
      const idx = next.tasks.findIndex((t) => t.id === entityId);
      if (idx === -1) {
        throw httpError(`Task ${entityId} not found`, 404, 'RESOURCE_NOT_FOUND');
      }
      next.tasks[idx] = applyEntityPatch(next.tasks[idx], patch, 'id');
      found = true;
    }

    if (!found) {
      throw httpError(`Entity ${entityId} not found`, 404, 'RESOURCE_NOT_FOUND');
    }

    const result = await saveSpecV2(specId, next, {
      actor: meta.actor,
      source: meta.source || 'entity-patch',
      summary: meta.summary || `Patch ${entityType}/${entityId}`,
      bumpVersion: true
    });

    return {
      ...result,
      entityType,
      entityId
    };
  }

  /**
   * Ordered version history (newest first).
   * @param {string} specId
   * @param {{ limit?: number }} [opts]
   */
  async function listVersions(specId, opts = {}) {
    const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
    const collection = versionsRef(specId);

    // Prefer orderBy when the injectable db supports it (real Firestore).
    let snap;
    if (typeof collection.orderBy === 'function') {
      try {
        snap = await collection.orderBy('createdAt', 'desc').limit(limit).get();
      } catch {
        snap = await collection.get();
      }
    } else {
      snap = await collection.get();
    }

    const rows = (snap.docs || []).map((d) => {
      const data = typeof d.data === 'function' ? d.data() : d;
      return {
        id: d.id,
        version: data.version,
        actor: data.actor,
        source: data.source,
        summary: data.summary,
        createdAt: data.createdAt
        // Omit full snapshot from list responses for payload size.
      };
    });

    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return rows.slice(0, limit);
  }

  return {
    CURRENT_DOC_ID,
    getSpecV2,
    saveSpecV2,
    patchEntity,
    listVersions,
    writeVersionSnapshot,
    currentRef,
    versionsRef
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Shallow-merge patch onto entity; never allow id overwrite.
 */
function applyEntityPatch(entity, patch, idKey) {
  const next = { ...entity };
  for (const [key, value] of Object.entries(patch || {})) {
    if (key === idKey) continue;
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && isPlainObject(next[key])) {
      next[key] = { ...next[key], ...value };
    } else {
      next[key] = value;
    }
  }
  return next;
}

module.exports = {
  createSpecV2StorageService,
  CURRENT_DOC_ID
};
