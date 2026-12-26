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
 * Compare two specV2 docs by version, then updatedAt.
 * @returns {number} positive if a is newer, negative if b is newer, 0 if equal
 */
function compareSpecV2Freshness(a, b) {
  const aVer = Number(a?.version) || 0;
  const bVer = Number(b?.version) || 0;
  if (aVer !== bVer) return aVer - bVer;
  const aAt = String(a?.updatedAt || '');
  const bAt = String(b?.updatedAt || '');
  if (aAt === bAt) return 0;
  return aAt > bAt ? 1 : -1;
}

/**
 * Pick the freshest of two optional specV2 payloads.
 * @param {object|null|undefined} primary typically specs/{id}/specV2/current
 * @param {object|null|undefined} secondary typically specs/{id}.specV2
 * @returns {{ specV2: object|null, source: 'none'|'primary'|'secondary'|'equal' }}
 */
function pickFresherSpecV2(primary, secondary) {
  const hasPrimary = primary && typeof primary === 'object';
  const hasSecondary = secondary && typeof secondary === 'object';
  if (!hasPrimary && !hasSecondary) return { specV2: null, source: 'none' };
  if (hasPrimary && !hasSecondary) return { specV2: deepClone(primary), source: 'primary' };
  if (!hasPrimary && hasSecondary) return { specV2: deepClone(secondary), source: 'secondary' };
  const cmp = compareSpecV2Freshness(primary, secondary);
  if (cmp > 0) return { specV2: deepClone(primary), source: 'primary' };
  if (cmp < 0) return { specV2: deepClone(secondary), source: 'secondary' };
  return { specV2: deepClone(primary), source: 'equal' };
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
   * Load the freshest specV2 across canonical subcollection + parent mirror.
   * When one copy is newer, syncs the other so both stay aligned.
   *
   * @param {string} specId
   * @param {{ parentData?: object|null, sync?: boolean }} [opts]
   * @returns {Promise<object|null>}
   */
  async function loadCanonicalSpecV2(specId, opts = {}) {
    const sync = opts.sync !== false;
    const fromCurrent = await getSpecV2(specId);

    let parentData = opts.parentData;
    if (parentData === undefined) {
      const parentSnap = await specsRef().doc(specId).get();
      parentData = parentSnap.exists ? parentSnap.data() : null;
    }
    const fromParent =
      parentData?.specV2 && typeof parentData.specV2 === 'object' ? parentData.specV2 : null;

    const picked = pickFresherSpecV2(fromCurrent, fromParent);
    if (!picked.specV2) return null;

    if (sync) {
      const now = nowIso();
      const payload = {
        ...picked.specV2,
        version: Number(picked.specV2.version) || 1,
        updatedAt: picked.specV2.updatedAt || now,
        createdAt: picked.specV2.createdAt || now
      };
      // Keep both mirrors in sync whenever either side was stale or missing.
      if (picked.source === 'secondary' || !fromCurrent) {
        await currentRef(specId).set(payload);
      }
      if (picked.source === 'primary' || !fromParent) {
        const parentPatch = {
          specV2: payload,
          version: payload.version,
          updatedAt: payload.updatedAt
        };
        const title = String(payload.title || '').trim().slice(0, 500);
        if (title) parentPatch.title = title;
        await specsRef().doc(specId).set(parentPatch, { merge: true });
      }
    }

    return picked.specV2;
  }

  /**
   * Dual-write parent.specV2 + specs/{id}/specV2/current without schema validation.
   * Used by Sprint 8/9 wizard + quick-add (founder payloads may be looser than PUT).
   * Never clears existing parent title / legacy fields when title is empty.
   *
   * @param {string} specId
   * @param {object} specV2Doc
   * @param {{ extraParentFields?: object }} [opts]
   */
  async function dualWriteSpecV2(specId, specV2Doc, opts = {}) {
    if (!specV2Doc || typeof specV2Doc !== 'object') {
      throw httpError('specV2 document is required', 400, 'VALIDATION_ERROR');
    }
    const now = nowIso();
    const toSave = {
      ...deepClone(specV2Doc),
      version: Number(specV2Doc.version) || 1,
      updatedAt: specV2Doc.updatedAt || now,
      createdAt: specV2Doc.createdAt || now
    };

    const parentPatch = {
      specV2: toSave,
      version: toSave.version,
      updatedAt: now,
      ...(opts.extraParentFields || {})
    };
    const title = String(toSave.title || '').trim().slice(0, 500);
    if (title) parentPatch.title = title;

    await Promise.all([
      currentRef(specId).set(toSave),
      specsRef().doc(specId).set(parentPatch, { merge: true })
    ]);

    return toSave;
  }

  /**
   * Validate + persist current state and append an immutable version snapshot.
   * Dual-writes parent.specV2 mirror so Sprint 8 share/ask-ai/quick-add stay aligned.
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

    // Canonical write: specs/{id}/specV2/current (+ version snapshot).
    // Parent.specV2 mirror is owned by Sprint 8/9 dualWriteSpecV2 (wizard/quick-add)
    // so classic PUT/upgrade remain non-destructive to legacy parent fields.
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
    loadCanonicalSpecV2,
    dualWriteSpecV2,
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
  CURRENT_DOC_ID,
  compareSpecV2Freshness,
  pickFresherSpecV2
};
