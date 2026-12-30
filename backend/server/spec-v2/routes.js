'use strict';

/**
 * Express router factory for /api/v2/specs (Sprint 4 Wave 1 — S4-A + Sprint 5 Wave 1 AI wiring).
 *
 * Mount:
 *   app.use('/api/v2/specs', createSpecV2Router({ db, authMiddleware }));
 *
 * Endpoints:
 *   POST   /generate
 *   GET    /:specId
 *   PUT    /:specId
 *   POST   /:specId/upgrade
 *   PATCH  /:specId/entities/:entityType/:entityId
 *   GET    /:specId/versions
 *   POST   /:specId/screens/:screenId/wireframe
 *   POST   /:specId/gtm
 */

const express = require('express');
const { validateSpecV2, PATCHABLE_ENTITY_TYPES, nowIso } = require('./schema');
const { createSpecV2StorageService } = require('./storage-service');
const { upgradeLegacySpecToV2 } = require('./legacy-upgrader');
const {
  canonicalizeGeneratedSpecV2,
  canonicalizeWireframeForScreen,
  shapeGoToMarketAddon
} = require('./canonicalize-generated');
const { sanitizeSpecForOutput } = require('./english-language');

function defaultAuthMiddleware(req, res, next) {
  const { verifyFirebaseToken } = require('../middleware/auth');
  return verifyFirebaseToken(req, res, next);
}

function defaultGenerateSpecV2Core(...args) {
  return require('../spec-v2-ai').generateSpecV2Core(...args);
}

function defaultGenerateScreenWireframe(...args) {
  return require('../spec-v2-ai').generateScreenWireframe(...args);
}

function defaultGenerateGoToMarketAddon(...args) {
  return require('../spec-v2-ai').generateGoToMarketAddon(...args);
}

function createHttpError(message, statusCode, code, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.errorCode = code;
  if (details !== undefined) err.details = details;
  return err;
}

/**
 * Default ownership check against specs/{specId}.userId.
 * @param {object} db
 */
function createDefaultVerifySpecOwnership(db) {
  return async function verifySpecOwnership(specId, userId) {
    const snap = await db.collection('specs').doc(specId).get();
    if (!snap.exists) {
      throw createHttpError('Specification not found', 404, 'RESOURCE_NOT_FOUND');
    }
    const data = snap.data() || {};
    if (data.userId !== userId) {
      throw createHttpError(
        'Unauthorized: User does not own this spec',
        403,
        'FORBIDDEN'
      );
    }
    return { id: snap.id, data };
  };
}

function hasLegacyContent(specData) {
  if (!specData || typeof specData !== 'object') return false;
  const keys = [
    'overview',
    'technical',
    'market',
    'design',
    'architecture',
    'visibility',
    'prompts',
    'title'
  ];
  return keys.some((k) => {
    const v = specData[k];
    if (v == null || v === '') return false;
    if (typeof v === 'string') return v.trim().length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.keys(v).length > 0;
    return true;
  });
}

/**
 * @param {object} [deps]
 * @param {object} [deps.db] Firestore (required unless storage + verifySpecOwnership provided)
 * @param {Function} [deps.authMiddleware]
 * @param {Function} [deps.verifySpecOwnership]
 * @param {ReturnType<typeof createSpecV2StorageService>} [deps.storage]
 * @param {Function} [deps.upgradeFn]
 * @param {Function} [deps.generateSpecV2Core] injectable AI override
 * @param {Function} [deps.generateScreenWireframe] injectable AI override
 * @param {Function} [deps.generateGoToMarketAddon] injectable AI override
 * @param {Function} [deps.createOwnedSpecDoc] (userId, meta) => Promise<string specId>
 */
function createSpecV2Router(deps = {}) {
  const auth = deps.authMiddleware || defaultAuthMiddleware;
  const db = deps.db;
  const storage =
    deps.storage ||
    (db ? createSpecV2StorageService({ db }) : null);
  const verifySpecOwnership =
    deps.verifySpecOwnership ||
    (db ? createDefaultVerifySpecOwnership(db) : null);
  const upgradeFn = deps.upgradeFn || upgradeLegacySpecToV2;
  const generateSpecV2CoreFn = deps.generateSpecV2Core || defaultGenerateSpecV2Core;
  const generateScreenWireframeFn =
    deps.generateScreenWireframe || defaultGenerateScreenWireframe;
  const generateGoToMarketAddonFn =
    deps.generateGoToMarketAddon || defaultGenerateGoToMarketAddon;

  if (!storage || !verifySpecOwnership) {
    throw new Error(
      'createSpecV2Router requires deps.db or both deps.storage and deps.verifySpecOwnership'
    );
  }

  async function createOwnedSpecDoc(userId, meta = {}) {
    if (typeof deps.createOwnedSpecDoc === 'function') {
      return deps.createOwnedSpecDoc(userId, meta);
    }
    if (!db) {
      throw createHttpError(
        'createSpecV2Router requires deps.db (or deps.createOwnedSpecDoc) for POST /generate',
        500,
        'INTERNAL_ERROR'
      );
    }
    const now = nowIso();
    const payload = {
      userId,
      title: String(meta.title || 'Untitled Spec').slice(0, 500),
      createdAt: now,
      updatedAt: now,
      source: 'spec-v2-generate',
      schemaVersion: '2.0'
    };
    if (typeof db.collection('specs').add === 'function') {
      const ref = await db.collection('specs').add(payload);
      return ref.id;
    }
    const id = `spec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await db.collection('specs').doc(id).set({ ...payload, id });
    return id;
  }

  const router = express.Router({ mergeParams: true });

  function mapError(err, next, fallbackMessage) {
    const status = err.statusCode || err.status || 500;
    if (status === 404 || err.code === 'RESOURCE_NOT_FOUND') {
      return next(createHttpError(err.message || 'Not found', 404, 'RESOURCE_NOT_FOUND', err.details));
    }
    if (status === 403 || err.code === 'FORBIDDEN') {
      return next(createHttpError(err.message || 'Forbidden', 403, 'FORBIDDEN', err.details));
    }
    if (status === 401 || err.code === 'UNAUTHORIZED' || err.code === 'INVALID_TOKEN') {
      return next(
        createHttpError(err.message || 'Unauthorized', status || 401, err.code || 'UNAUTHORIZED', err.details)
      );
    }
    if (status === 400 || err.code === 'VALIDATION_ERROR' || err.code === 'MISSING_REQUIRED_FIELD') {
      return next(
        createHttpError(
          err.message || 'Invalid request',
          400,
          err.code || 'VALIDATION_ERROR',
          err.details
        )
      );
    }
    if (status === 409 || err.code === 'CONFLICT') {
      return next(createHttpError(err.message || 'Conflict', 409, 'CONFLICT', err.details));
    }
    return next(
      createHttpError(fallbackMessage || err.message || 'Internal error', 500, 'INTERNAL_ERROR', {
        details: err.message
      })
    );
  }

  /**
   * POST /generate — AI Spec 2.0 core generation.
   * MUST be registered before /:specId so "generate" is never treated as a specId.
   */
  router.post('/generate', auth, async (req, res, next) => {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      const idea = req.body?.idea != null ? String(req.body.idea).trim() : '';
      if (!idea) {
        return next(
          createHttpError('idea is required', 400, 'MISSING_REQUIRED_FIELD', { field: 'idea' })
        );
      }

      const generated = await generateSpecV2CoreFn({
        idea,
        title: req.body?.title,
        context: req.body?.context,
        constraints: req.body?.constraints,
        targetTools: req.body?.targetTools,
        model: req.body?.model,
        offline: req.body?.offline === true
      });

      const specV2 = canonicalizeGeneratedSpecV2(generated);
      const title =
        (generated?.brief && (generated.brief.title || generated.brief.summary)) ||
        specV2.brief?.vision ||
        idea.slice(0, 80);

      const specId = await createOwnedSpecDoc(userId, { title: String(title).slice(0, 500) });
      const result = await storage.saveSpecV2(specId, specV2, {
        actor: userId,
        source: 'api-generate',
        summary: 'AI generate Spec 2.0 core',
        bumpVersion: false
      });

      return res.status(201).json({
        success: true,
        specId,
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        }
      });
    } catch (err) {
      return mapError(err, next, 'Failed to generate specV2');
    }
  });

  /**
   * GET /:specId
   * - { specV2, upgraded: true } when specV2/current exists
   * - { legacyAvailable: true, upgraded: false } when only legacy exists
   * - 404 when neither exists
   */
  router.get('/:specId', auth, async (req, res, next) => {
    try {
      const { specId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      // Authenticated Spec reads must never be served from an intermediary cache.
      res.setHeader('Cache-Control', 'no-store');

      const { data: legacyData } = await verifySpecOwnership(specId, userId);

      // Unify parent.specV2 (Quick-Add / share) with specs/{id}/specV2/current.
      // Always return the freshest copy and sync the stale mirror.
      let specV2 = null;
      if (typeof storage.loadCanonicalSpecV2 === 'function') {
        specV2 = await storage.loadCanonicalSpecV2(specId, {
          parentData: legacyData,
          sync: true
        });
      } else {
        specV2 = await storage.getSpecV2(specId);
        if (!specV2 && legacyData?.specV2 && typeof legacyData.specV2 === 'object') {
          specV2 = legacyData.specV2;
          if (db) {
            try {
              const now = nowIso();
              await db
                .collection('specs')
                .doc(specId)
                .collection('specV2')
                .doc('current')
                .set(
                  {
                    ...specV2,
                    version: Number(specV2.version) || 1,
                    updatedAt: specV2.updatedAt || now,
                    createdAt: specV2.createdAt || now
                  },
                  { merge: true }
                );
            } catch (_hydrateErr) {
              // Non-fatal: still return the parent payload.
            }
          }
        }
      }

      if (specV2) {
        return res.json({
          success: true,
          specId,
          specV2: sanitizeSpecForOutput(specV2),
          upgraded: true
        });
      }

      if (hasLegacyContent(legacyData)) {
        return res.json({
          success: true,
          specId,
          legacyAvailable: true,
          upgraded: false
        });
      }

      return next(createHttpError('Specification not found', 404, 'RESOURCE_NOT_FOUND'));
    } catch (err) {
      return mapError(err, next, 'Failed to load specV2');
    }
  });

  /**
   * PUT /:specId — validate + save current + version snapshot
   */
  router.put('/:specId', auth, async (req, res, next) => {
    try {
      const { specId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      await verifySpecOwnership(specId, userId);

      const body = req.body?.specV2 || req.body;
      const validation = validateSpecV2(body);
      if (!validation.valid) {
        return next(
          createHttpError('Invalid specV2 document', 400, 'VALIDATION_ERROR', {
            errors: validation.errors
          })
        );
      }

      const result = await storage.saveSpecV2(specId, body, {
        actor: userId,
        source: 'api-put',
        summary: req.body?.summary || 'PUT specV2',
        bumpVersion: true
      });

      return res.json({
        success: true,
        specId,
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        }
      });
    } catch (err) {
      return mapError(err, next, 'Failed to save specV2');
    }
  });

  /**
   * POST /:specId/upgrade — 1-click non-destructive legacy → specV2
   * Idempotent unless ?force=true
   */
  router.post('/:specId/upgrade', auth, async (req, res, next) => {
    try {
      const { specId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      const { data: legacyData } = await verifySpecOwnership(specId, userId);
      const force =
        String(req.query.force || '').toLowerCase() === 'true' ||
        req.body?.force === true;

      const existing = await storage.getSpecV2(specId);
      if (existing && !force) {
        return res.json({
          success: true,
          specId,
          upgraded: true,
          alreadyUpgraded: true,
          specV2: existing
        });
      }

      if (!hasLegacyContent(legacyData) && !existing) {
        return next(
          createHttpError(
            'No legacy specification content available to upgrade',
            404,
            'RESOURCE_NOT_FOUND'
          )
        );
      }

      const upgraded = upgradeFn(legacyData);
      const validation = validateSpecV2(upgraded);
      if (!validation.valid) {
        return next(
          createHttpError('Upgraded document failed validation', 400, 'VALIDATION_ERROR', {
            errors: validation.errors
          })
        );
      }

      const result = await storage.saveSpecV2(specId, upgraded, {
        actor: userId,
        source: force ? 'api-upgrade-force' : 'api-upgrade',
        summary: force ? 'Force re-upgrade from legacy' : '1-click legacy upgrade to specV2',
        bumpVersion: Boolean(existing)
      });

      // Prove non-destructive: we never wrote to the parent specs/{specId} doc.
      return res.json({
        success: true,
        specId,
        upgraded: true,
        alreadyUpgraded: false,
        forced: Boolean(force && existing),
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        },
        legacyUntouched: true
      });
    } catch (err) {
      return mapError(err, next, 'Failed to upgrade legacy spec');
    }
  });

  /**
   * PATCH /:specId/entities/:entityType/:entityId
   */
  router.patch('/:specId/entities/:entityType/:entityId', auth, async (req, res, next) => {
    try {
      const { specId, entityType, entityId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      await verifySpecOwnership(specId, userId);

      if (!PATCHABLE_ENTITY_TYPES.includes(entityType)) {
        return next(
          createHttpError(
            `Invalid entityType "${entityType}". Must be one of: ${PATCHABLE_ENTITY_TYPES.join(', ')}`,
            400,
            'VALIDATION_ERROR',
            { allowed: PATCHABLE_ENTITY_TYPES.slice() }
          )
        );
      }

      const patch = req.body?.patch || req.body;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return next(createHttpError('patch body must be an object', 400, 'VALIDATION_ERROR'));
      }

      const result = await storage.patchEntity(specId, entityType, entityId, patch, {
        actor: userId,
        source: 'api-entity-patch',
        summary: `PATCH ${entityType}/${entityId}`
      });

      return res.json({
        success: true,
        specId,
        entityType,
        entityId,
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        }
      });
    } catch (err) {
      return mapError(err, next, 'Failed to patch entity');
    }
  });

  /**
   * GET /:specId/versions
   */
  router.get('/:specId/versions', auth, async (req, res, next) => {
    try {
      const { specId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      await verifySpecOwnership(specId, userId);
      const versions = await storage.listVersions(specId, {
        limit: req.query.limit ? Number(req.query.limit) : 100
      });

      return res.json({
        success: true,
        specId,
        versions
      });
    } catch (err) {
      return mapError(err, next, 'Failed to list versions');
    }
  });

  /**
   * POST /:specId/screens/:screenId/wireframe — on-demand AI wireframe for one screen.
   */
  router.post('/:specId/screens/:screenId/wireframe', auth, async (req, res, next) => {
    try {
      const { specId, screenId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      await verifySpecOwnership(specId, userId);
      const current = await storage.getSpecV2(specId);
      if (!current) {
        return next(createHttpError('specV2 not found', 404, 'RESOURCE_NOT_FOUND'));
      }

      const screenIndex = (current.screens || []).findIndex((s) => s.id === screenId);
      if (screenIndex < 0) {
        return next(
          createHttpError(`Screen ${screenId} not found`, 404, 'RESOURCE_NOT_FOUND')
        );
      }

      const screen = current.screens[screenIndex];
      const wireframeRaw = await generateScreenWireframeFn({
        screen: {
          ...screen,
          requirementIds: screen.linkedReqIds || screen.requirementIds || []
        },
        requirements: (current.requirements || []).map((r) => ({
          id: r.id,
          title: r.title,
          description: r.userStory || r.description || '',
          priority: r.priority
        })),
        brief: current.brief,
        instructions: req.body?.instructions,
        existingWireframe: req.body?.existingWireframe || screen.wireframe,
        offline: req.body?.offline,
        model: req.body?.model
      });

      const wireframe = canonicalizeWireframeForScreen(wireframeRaw);
      const linkedReqIds = Array.isArray(wireframe.linkedRequirementIds)
        ? wireframe.linkedRequirementIds.filter((id) => typeof id === 'string')
        : screen.linkedReqIds || [];

      const result = await storage.patchEntity(
        specId,
        'screens',
        screenId,
        {
          wireframe,
          ...(linkedReqIds.length ? { linkedReqIds } : {})
        },
        {
          actor: userId,
          source: 'api-wireframe',
          summary: `AI wireframe for ${screenId}`
        }
      );

      const updatedScreen = (result.specV2.screens || []).find((s) => s.id === screenId);

      return res.json({
        success: true,
        specId,
        screenId,
        screen: updatedScreen,
        wireframe: updatedScreen?.wireframe || wireframe,
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        }
      });
    } catch (err) {
      return mapError(err, next, 'Failed to generate screen wireframe');
    }
  });

  /**
   * POST /:specId/gtm — on-demand Go-To-Market add-on.
   */
  router.post('/:specId/gtm', auth, async (req, res, next) => {
    try {
      const { specId } = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return next(createHttpError('Unauthorized', 401, 'UNAUTHORIZED'));
      }

      await verifySpecOwnership(specId, userId);
      const current = await storage.getSpecV2(specId);
      if (!current) {
        return next(createHttpError('specV2 not found', 404, 'RESOURCE_NOT_FOUND'));
      }

      const includeMarket = req.body?.includeMarket !== false;
      const includeSeoGeo = req.body?.includeSeoGeo !== false;

      const gtmRaw = await generateGoToMarketAddonFn({
        specV2: current,
        includeMarket,
        includeSeoGeo,
        offline: req.body?.offline,
        model: req.body?.model
      });

      const goToMarket = shapeGoToMarketAddon(gtmRaw, { includeMarket, includeSeoGeo });
      const nextDoc = {
        ...current,
        goToMarket
      };

      const result = await storage.saveSpecV2(specId, nextDoc, {
        actor: userId,
        source: 'api-gtm',
        summary: 'AI Go-To-Market add-on',
        bumpVersion: true
      });

      return res.json({
        success: true,
        specId,
        goToMarket: result.specV2.goToMarket,
        specV2: result.specV2,
        snapshot: {
          id: result.snapshot.id,
          version: result.snapshot.version,
          createdAt: result.snapshot.createdAt
        }
      });
    } catch (err) {
      return mapError(err, next, 'Failed to generate go-to-market add-on');
    }
  });

  router._specV2 = {
    storage,
    verifySpecOwnership,
    upgradeFn,
    PATCHABLE_ENTITY_TYPES,
    generateSpecV2Core: generateSpecV2CoreFn,
    generateScreenWireframe: generateScreenWireframeFn,
    generateGoToMarketAddon: generateGoToMarketAddonFn
  };

  return router;
}

module.exports = {
  createSpecV2Router,
  createDefaultVerifySpecOwnership,
  hasLegacyContent
};
