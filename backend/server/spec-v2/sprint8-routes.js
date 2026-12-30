'use strict';

/**
 * Sprint 8 Wave 1 — greenfield Express routers:
 *   POST /api/v2/spec/wizard-generate
 *   POST /api/v2/spec/:specId/quick-add
 *   POST /api/v2/spec/:specId/ask-ai
 *   POST /api/v2/telemetry/funnel
 *
 * Sprint 9 Wave 2 additions:
 *   Credit accounting on wizard-generate (non-demo)
 *   Dual-write parent.specV2 + specV2/current + workspace/state
 *   POST /api/v2/spec/:specId/share
 *   GET  /api/v2/spec/shared/:shareToken
 *
 * Mount (server.js):
 *   const { createSprint8SpecRouter, createSprint8TelemetryRouter } = require('./spec-v2/sprint8-routes');
 *   app.use('/api/v2/spec', createSprint8SpecRouter({ db, ... }));
 *   app.use('/api/v2/telemetry', createSprint8TelemetryRouter({ db, ... }));
 */

const crypto = require('crypto');
const express = require('express');
const { generateFounderSpecV2 } = require('./founder-spec-generator');
const { applyQuickAdd } = require('./quick-add-mutator');
const { answerAskAi } = require('./ask-ai-responder');
const { recordFunnelEvent, FUNNEL_EVENT_ALLOWLIST } = require('./funnel-telemetry');
const { runWizardEnglishPipeline } = require('./wizard-english-pipeline');
const { normalizeUserText, TRANSLATION_ERROR_CODE } = require('./english-input-normalizer');
const { sanitizeSpecForOutput } = require('./english-language');
const {
  sendInsufficientCredits,
  gatePersistCredits,
  consumePersistCredit,
  creditsPayload
} = require('./wizard-persist-credits');
const {
  newPreviewId,
  assertBodySize,
  preparePreviewSpec,
  readPreviewId,
  withClaimLock,
  readPreviewSave,
  writePreviewSave,
  deletePreviewSaveAndSpec,
  previewSaveDocId
} = require('./save-preview');
const {
  CURRENT_DOC_ID,
  createSpecV2StorageService,
  pickFresherSpecV2
} = require('./storage-service');

const { INSUFFICIENT_CREDITS_MESSAGE, UPGRADE_URL } = require('./wizard-persist-credits');

function nowIso() {
  return new Date().toISOString();
}

function generateShareToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function createHttpError(message, statusCode, code, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.errorCode = code;
  if (details !== undefined) err.details = details;
  return err;
}

function defaultAuthRequired(req, res, next) {
  const { verifyFirebaseToken } = require('../middleware/auth');
  return verifyFirebaseToken(req, res, next);
}

function defaultAuthOptional(req, res, next) {
  const { verifyFirebaseTokenOptional } = require('../middleware/auth');
  return verifyFirebaseTokenOptional(req, res, next);
}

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
  if (status === 413 || err.code === 'PAYLOAD_TOO_LARGE') {
    return next(createHttpError(err.message || 'Payload too large', 413, 'PAYLOAD_TOO_LARGE', err.details));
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
  if (status === 429) {
    return next(createHttpError(err.message || 'Too many requests', 429, 'RATE_LIMITED', err.details));
  }
  if (status === 402 || err.code === 'INSUFFICIENT_CREDITS') {
    return next(
      createHttpError(
        err.message || INSUFFICIENT_CREDITS_MESSAGE,
        402,
        'INSUFFICIENT_CREDITS',
        err.details || { upgradeUrl: UPGRADE_URL }
      )
    );
  }
  if (status === 503 || err.code === TRANSLATION_ERROR_CODE || err.code === 'MIXED_LANGUAGE') {
    const mapped = createHttpError(
      err.message ||
        'We could not prepare an English-only Spec from your idea. Your input was kept and no credit was charged. Please try again.',
      503,
      err.code || TRANSLATION_ERROR_CODE,
      {
        recoverable: true,
        preservedInput: err.preservedInput || err.details?.preservedInput || null,
        ...(err.details && typeof err.details === 'object' ? err.details : {})
      }
    );
    mapped.recoverable = true;
    mapped.preservedInput = err.preservedInput || null;
    return next(mapped);
  }
  return next(
    createHttpError(fallbackMessage || err.message || 'Internal error', 500, 'INTERNAL_ERROR', {
      details: err.message
    })
  );
}

function cleanString(value) {
  return String(value == null ? '' : value).trim();
}

function validateWizardBody(body = {}) {
  // Sprint 13: appName is optional — empty names get a suggested English name.
  const appName = cleanString(body.appName);
  const ideaSummary = cleanString(body.ideaSummary);
  const errors = [];
  if (!ideaSummary) errors.push('Please describe your idea in a short summary.');
  if (errors.length) {
    throw createHttpError(errors.join(' '), 400, 'VALIDATION_ERROR', { errors });
  }
  return {
    appName,
    ideaSummary,
    targetUsers: cleanString(body.targetUsers),
    mustHaveFeatures: Array.isArray(body.mustHaveFeatures) ? body.mustHaveFeatures : [],
    selectedIntegrations: Array.isArray(body.selectedIntegrations)
      ? body.selectedIntegrations
      : [],
    launchGoal: cleanString(body.launchGoal),
    demoMode: Boolean(body.demoMode)
  };
}

function sendTranslationFailure(res, err) {
  return res.status(503).json({
    success: false,
    error: {
      code: err.code || TRANSLATION_ERROR_CODE,
      message:
        err.message ||
        'We could not prepare an English-only Spec from your idea. Your input was kept and no credit was charged. Please try again.',
      recoverable: true,
      preservedInput: err.preservedInput || null
    }
  });
}

function workspaceFromSpecV2(specV2) {
  const ts = nowIso();
  const requirements = (Array.isArray(specV2?.requirements) ? specV2.requirements : []).map(
    (r, index) => ({
      id: r.id || `REQ-${String(index + 1).padStart(3, '0')}`,
      title: String(r.title || 'Requirement').slice(0, 500),
      description: String(r.description || '').slice(0, 20000),
      acceptanceCriteria: Array.isArray(r.acceptanceCriteria)
        ? r.acceptanceCriteria.map((c) => String(c)).slice(0, 100)
        : [],
      status: String(r.status || 'draft').toLowerCase(),
      priority: r.priority != null ? r.priority : 'must',
      updatedAt: ts
    })
  );
  const tasks = (Array.isArray(specV2?.tasks) ? specV2.tasks : []).map((t, index) => ({
    id: t.id || `TASK-${String(index + 1).padStart(3, '0')}`,
    requirementId: Array.isArray(t.requirementIds) ? t.requirementIds[0] || null : null,
    requirementIds: Array.isArray(t.requirementIds) ? t.requirementIds.slice() : [],
    title: String(t.title || 'Task').slice(0, 500),
    status: String(t.status || 'todo').toLowerCase(),
    agentNotes: [],
    linkedPrs: [],
    updatedAt: ts
  }));
  const arch = specV2?.architecture && typeof specV2.architecture === 'object' ? specV2.architecture : {};
  const components = Array.isArray(arch.components) && arch.components.length
    ? arch.components.map((c, index) => ({
        id: c.id || `cmp-${index + 1}`,
        name: c.name || c.label || `Component ${index + 1}`,
        role: c.role || c.description || '',
        layer: c.layer || c.type || 'service'
      }))
    : (Array.isArray(arch.nodes) ? arch.nodes : []).map((n, index) => ({
        id: n.id || `node-${index + 1}`,
        name: n.label || n.id || `Node ${index + 1}`,
        role: n.description || n.tech || '',
        layer: n.layer || n.type || 'service'
      }));
  const title = String(specV2?.title || specV2?.overview?.appName || '').slice(0, 500);
  return {
    title: title || undefined,
    requirements,
    tasks,
    architecture: {
      summary: String(arch.summary || '').slice(0, 5000),
      components,
      mermaid: String(arch.mermaid || ''),
      dataModels: Array.isArray(arch.dataModels)
        ? arch.dataModels
        : Array.isArray(specV2?.dataModels)
          ? specV2.dataModels
          : [],
      endpoints: Array.isArray(arch.endpoints)
        ? arch.endpoints
        : Array.isArray(specV2?.apiContract?.endpoints)
          ? specV2.apiContract.endpoints
          : Array.isArray(specV2?.apis)
            ? specV2.apis
            : []
    },
    technical: {
      dataModels: Array.isArray(specV2?.dataModels)
        ? specV2.dataModels
        : Array.isArray(arch.dataModels)
          ? arch.dataModels
          : [],
      apis: Array.isArray(specV2?.apis)
        ? specV2.apis
        : Array.isArray(arch.endpoints)
          ? arch.endpoints
          : Array.isArray(specV2?.apiContract?.endpoints)
            ? specV2.apiContract.endpoints
            : []
    },
    proposedChanges: [],
    driftAlerts: [],
    version: 1,
    updatedAt: ts,
    source: 'sprint8-wizard-generate'
  };
}

/**
 * @param {object} [deps]
 */
function createSprint8SpecRouter(deps = {}) {
  const db = deps.db;
  const authRequired = deps.authMiddleware || defaultAuthRequired;
  const authOptional = deps.authOptionalMiddleware || defaultAuthOptional;
  const generateFn = deps.generateFounderSpecV2 || generateFounderSpecV2;
  const wizardPipelineFn = deps.runWizardEnglishPipeline || runWizardEnglishPipeline;
  const applyQuickAddFn = deps.applyQuickAdd || applyQuickAdd;
  const answerAskAiFn = deps.answerAskAi || answerAskAi;
  const normalizeUserTextFn = deps.normalizeUserText || normalizeUserText;
  const storage =
    deps.storage || (db ? createSpecV2StorageService({ db }) : null);
  const getAvailableCreditsFn =
    deps.getAvailableCredits ||
    (async (userId) => {
      const { getAvailableCredits } = require('../credits-v3-service');
      return getAvailableCredits(userId);
    });
  const consumeCreditFn =
    deps.consumeCredit ||
    (async (userId, specId, options) => {
      const { consumeCredit } = require('../credits-v3-service');
      return consumeCredit(userId, specId, options);
    });
  const shareRateLimit =
    deps.shareRateLimit ||
    ((req, res, next) => {
      try {
        const { rateLimiters } = require('../security');
        return rateLimiters.monitoring(req, res, next);
      } catch (_err) {
        return next();
      }
    });

  const router = express.Router({ mergeParams: true });

  async function loadOwnedSpec(specId, userId) {
    if (!db) {
      throw createHttpError('Database unavailable', 500, 'INTERNAL_ERROR');
    }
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
    return { id: snap.id, data, ref: db.collection('specs').doc(specId) };
  }

  async function persistNewSpec(userId, specV2) {
    const safeSpec = sanitizeSpecForOutput(specV2);
    if (typeof deps.persistNewSpec === 'function') {
      return deps.persistNewSpec(userId, safeSpec);
    }
    if (!db) {
      throw createHttpError('Database unavailable', 500, 'INTERNAL_ERROR');
    }
    const now = nowIso();
    const payload = {
      userId,
      title: String(safeSpec.title || safeSpec.overview?.appName || 'Untitled Spec').slice(0, 500),
      specV2: safeSpec,
      createdAt: now,
      updatedAt: now,
      version: 1,
      source: 'sprint8-wizard-generate',
      schemaVersion: '2.0',
      isSpecV2: true
    };

    let specId;
    if (typeof db.collection('specs').add === 'function') {
      const ref = await db.collection('specs').add(payload);
      specId = ref.id;
    } else {
      specId = `spec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      await db.collection('specs').doc(specId).set({ ...payload, id: specId });
    }

    // Canonical Spec Viewer path: specs/{id}/specV2/current
    await db
      .collection('specs')
      .doc(specId)
      .collection('specV2')
      .doc(CURRENT_DOC_ID)
      .set({
        ...safeSpec,
        version: Number(safeSpec.version) || 1,
        createdAt: safeSpec.createdAt || now,
        updatedAt: now
      });

    // Initialize workspace/state for control-plane / Workspace v2.
    const workspace = workspaceFromSpecV2(safeSpec);
    await db.collection('specs').doc(specId).collection('workspace').doc('state').set(workspace);

    return { specId, specV2: safeSpec, workspace };
  }

  /**
   * Resolve the freshest specV2 across parent mirror + canonical subcollection.
   * Syncs both mirrors when one is ahead (fixes Quick-Add → GET /specs/:id drift).
   */
  async function loadFreshSpecV2(specId, parentData) {
    if (storage && typeof storage.loadCanonicalSpecV2 === 'function') {
      return storage.loadCanonicalSpecV2(specId, { parentData, sync: true });
    }
    if (!db) return parentData?.specV2 || null;
    let fromCurrent = null;
    try {
      const snap = await db
        .collection('specs')
        .doc(specId)
        .collection('specV2')
        .doc(CURRENT_DOC_ID)
        .get();
      if (snap.exists) fromCurrent = snap.data();
    } catch (_err) {
      fromCurrent = null;
    }
    const fromParent =
      parentData?.specV2 && typeof parentData.specV2 === 'object' ? parentData.specV2 : null;
    return pickFresherSpecV2(fromCurrent, fromParent).specV2;
  }

  async function saveSpecV2Atomic(specId, specV2, extra = {}) {
    const safeSpec = sanitizeSpecForOutput(specV2);
    if (typeof deps.saveSpecV2Atomic === 'function') {
      return deps.saveSpecV2Atomic(specId, safeSpec, extra);
    }
    if (!db) {
      throw createHttpError('Database unavailable', 500, 'INTERNAL_ERROR');
    }
    // Dual-write parent.specV2 + specs/{id}/specV2/current so signed-in GET
    // and share/ask-ai always see the same document after Quick-Add.
    if (storage && typeof storage.dualWriteSpecV2 === 'function') {
      return storage.dualWriteSpecV2(specId, safeSpec, { extraParentFields: extra });
    }
    const now = nowIso();
    const toSave = {
      ...safeSpec,
      version: Number(safeSpec.version) || 1,
      updatedAt: now,
      createdAt: safeSpec.createdAt || now
    };
    const parentPatch = {
      specV2: toSave,
      version: toSave.version,
      updatedAt: now,
      ...extra
    };
    const title = String(toSave.title || '').trim().slice(0, 500);
    if (title) parentPatch.title = title;
    await db.collection('specs').doc(specId).set(parentPatch, { merge: true });
    await db
      .collection('specs')
      .doc(specId)
      .collection('specV2')
      .doc(CURRENT_DOC_ID)
      .set(toSave);
    return toSave;
  }

  /**
   * POST /wizard-generate
   * Auth required unless demoMode: true (dry-run, no DB write).
   * Non-demo: Pro/unlimited free; Free plan consumes 1 credit (402 if none left).
   */
  router.post('/wizard-generate', authOptional, async (req, res, next) => {
    try {
      const input = validateWizardBody(req.body || {});
      const demoMode = input.demoMode === true;

      if (!demoMode && !req.user?.uid) {
        throw createHttpError(
          'Sign in to save your Spec, or pass demoMode: true for a preview.',
          401,
          'UNAUTHORIZED'
        );
      }

      let creditGate = { unlimited: false, total: null };
      if (!demoMode) {
        const gated = await gatePersistCredits(req.user.uid, getAvailableCreditsFn);
        creditGate = gated.creditGate;
        if (gated.blocked) return sendInsufficientCredits(res);
      }

      // Sprint 13: normalize to English before generation. Failures happen
      // before persist/credit consume — no charge, input preserved in error.
      let pipelineResult;
      try {
        pipelineResult = await wizardPipelineFn(input, {
          skipLlm: deps.skipLlm === true,
          enrichWithLlm: deps.enrichWithLlm,
          generateFounderSpecV2: generateFn,
          normalizeWizardInput: deps.normalizeWizardInput,
          translateBatch: deps.translateBatch,
          translateText: deps.translateText,
          suggestAppNameAsync: deps.suggestAppNameAsync,
          suggestNameWithLlm: deps.suggestNameWithLlm,
          ...deps.generateDeps
        });
      } catch (pipeErr) {
        if (pipeErr && (pipeErr.code === TRANSLATION_ERROR_CODE || pipeErr.code === 'MIXED_LANGUAGE')) {
          return sendTranslationFailure(res, pipeErr);
        }
        throw pipeErr;
      }

      const { specV2, source, nameSuggested, translated, parts } = pipelineResult;
      const safeSpecV2 = sanitizeSpecForOutput(specV2);

      if (demoMode) {
        const previewId = newPreviewId();
        const previewSpec = {
          ...safeSpecV2,
          previewId,
          metadata: {
            ...(safeSpecV2.metadata && typeof safeSpecV2.metadata === 'object' ? safeSpecV2.metadata : {}),
            previewId
          }
        };
        return res.status(200).json({
          specId: null,
          previewId,
          specV2: previewSpec,
          persisted: false,
          demoMode: true,
          source,
          parts: parts || null,
          nameSuggested: Boolean(nameSuggested),
          translated: Boolean(translated),
          viewerUrl: null,
          workspaceUrl: null
        });
      }

      const { specId } = await persistNewSpec(req.user.uid, safeSpecV2);

      const consumed = await consumePersistCredit(
        req.user.uid,
        specId,
        creditGate,
        consumeCreditFn
      );
      if (consumed.insufficient) return sendInsufficientCredits(res);
      const creditResult = consumed.creditResult;

      return res.status(201).json({
        specId,
        specV2: safeSpecV2,
        persisted: true,
        source,
        parts: parts || null,
        nameSuggested: Boolean(nameSuggested),
        translated: Boolean(translated),
        viewerUrl: `/pages/spec-v2.html?id=${specId}`,
        workspaceUrl: `/pages/workspace.html?id=${specId}`,
        credits: creditsPayload(creditResult, creditGate)
      });
    } catch (err) {
      if (err && (err.code === TRANSLATION_ERROR_CODE || err.code === 'MIXED_LANGUAGE')) {
        return sendTranslationFailure(res, err);
      }
      return mapError(err, next, 'Failed to generate Spec from wizard');
    }
  });

  /**
   * POST /save-preview
   * Authenticated. Persists the previewed Spec. No AI call.
   * Same free-plan and credit rules as a persisted wizard-generate.
   */
  const savePreviewRateLimit =
    deps.savePreviewRateLimit ||
    deps.rateLimit ||
    ((req, res, next) => {
      try {
        const { rateLimiters } = require('../security');
        return rateLimiters.general(req, res, next);
      } catch (_err) {
        return next();
      }
    });

  router.post('/save-preview', savePreviewRateLimit, authRequired, async (req, res, next) => {
    try {
      if (!req.user?.uid) {
        throw createHttpError('Sign in to save your Spec.', 401, 'UNAUTHORIZED');
      }
      assertBodySize(req);
      const previewId = readPreviewId(req.body || {});
      const userId = req.user.uid;
      const lockKey = previewSaveDocId(userId, previewId);

      const replay = await withClaimLock(lockKey, async () => {
        const existing = await readPreviewSave(db, userId, previewId);
        if (existing?.specId) return existing;
        return null;
      });
      if (replay?.specId) {
        const owned = await loadOwnedSpec(replay.specId, userId);
        const fresh = await loadFreshSpecV2(replay.specId, owned.data);
        return res.status(200).json({
          specId: replay.specId,
          specV2: sanitizeSpecForOutput(fresh || owned.data.specV2),
          persisted: true,
          idempotent: true,
          viewerUrl: `/pages/spec-v2.html?id=${replay.specId}`,
          workspaceUrl: `/pages/workspace.html?id=${replay.specId}`
        });
      }

      const gated = await gatePersistCredits(userId, getAvailableCreditsFn);
      if (gated.blocked) return sendInsufficientCredits(res);

      const now = nowIso();
      const safeSpecV2 = preparePreviewSpec(req.body?.specV2, now);
      const saved = await withClaimLock(lockKey, async () => {
        const existing = await readPreviewSave(db, userId, previewId);
        if (existing?.specId) return { replay: existing };
        const created = await persistNewSpec(userId, safeSpecV2);
        await writePreviewSave(db, userId, previewId, created.specId, now);
        const consumed = await consumePersistCredit(
          userId,
          created.specId,
          gated.creditGate,
          consumeCreditFn
        );
        if (consumed.insufficient) {
          await deletePreviewSaveAndSpec(db, userId, previewId, created.specId);
          return { insufficient: true };
        }
        return { created, consumed };
      });

      if (saved.replay?.specId) {
        const owned = await loadOwnedSpec(saved.replay.specId, userId);
        const fresh = await loadFreshSpecV2(saved.replay.specId, owned.data);
        return res.status(200).json({
          specId: saved.replay.specId,
          specV2: sanitizeSpecForOutput(fresh || owned.data.specV2),
          persisted: true,
          idempotent: true,
          viewerUrl: `/pages/spec-v2.html?id=${saved.replay.specId}`,
          workspaceUrl: `/pages/workspace.html?id=${saved.replay.specId}`
        });
      }

      if (saved.insufficient) return sendInsufficientCredits(res);

      const specId = saved.created.specId;
      return res.status(201).json({
        specId,
        specV2: saved.created.specV2,
        persisted: true,
        idempotent: false,
        viewerUrl: `/pages/spec-v2.html?id=${specId}`,
        workspaceUrl: `/pages/workspace.html?id=${specId}`,
        credits: creditsPayload(saved.consumed.creditResult, gated.creditGate)
      });
    } catch (err) {
      return mapError(err, next, 'Failed to save preview Spec');
    }
  });

  /**
   * GET /shared/:shareToken — public, rate-limited, STRICTLY READ-ONLY.
   * Must be registered before /:specId/* so "shared" is never treated as a specId.
   */
  router.get('/shared/:shareToken', shareRateLimit, async (req, res, next) => {
    try {
      if (!db) {
        throw createHttpError('Database unavailable', 500, 'INTERNAL_ERROR');
      }
      const shareToken = cleanString(req.params.shareToken);
      if (!shareToken || shareToken.length < 16) {
        throw createHttpError('Shared Spec not found', 404, 'RESOURCE_NOT_FOUND');
      }

      const snap = await db.collection('specs').where('shareToken', '==', shareToken).limit(1).get();
      if (!snap || snap.empty || !snap.docs?.length) {
        throw createHttpError('Shared Spec not found', 404, 'RESOURCE_NOT_FOUND');
      }

      const doc = snap.docs[0];
      const data = typeof doc.data === 'function' ? doc.data() : doc;
      const specId = doc.id;
      // Prefer freshest of parent.specV2 and canonical subcollection (read-only: no sync write).
      let fromCurrent = null;
      try {
        const currentSnap = await db
          .collection('specs')
          .doc(specId)
          .collection('specV2')
          .doc(CURRENT_DOC_ID)
          .get();
        if (currentSnap.exists) fromCurrent = currentSnap.data();
      } catch (_err) {
        fromCurrent = null;
      }
      const fromParent = data.specV2 && typeof data.specV2 === 'object' ? data.specV2 : null;
      const specV2 = pickFresherSpecV2(fromCurrent, fromParent).specV2;
      if (!specV2) {
        throw createHttpError('Shared Spec not found', 404, 'RESOURCE_NOT_FOUND');
      }
      const title =
        (typeof data.title === 'string' && data.title) ||
        specV2.title ||
        specV2.overview?.appName ||
        'Shared Spec';

      // NEVER return PII / private metadata / original-language input. NEVER write.
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        ok: true,
        readOnly: true,
        title,
        specV2: sanitizeSpecForOutput(specV2)
      });
    } catch (err) {
      return mapError(err, next, 'Failed to load shared Spec');
    }
  });

  /**
   * POST /:specId/share — owner-only; create or return existing shareToken.
   */
  router.post('/:specId/share', authRequired, async (req, res, next) => {
    try {
      const specId = cleanString(req.params.specId);
      if (!specId) {
        throw createHttpError('Missing spec id', 400, 'VALIDATION_ERROR');
      }
      if (!req.user?.uid) {
        throw createHttpError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const { data, ref } = await loadOwnedSpec(specId, req.user.uid);
      let shareToken = typeof data.shareToken === 'string' ? data.shareToken : null;
      let sharedAt = data.sharedAt || null;

      if (!shareToken || shareToken.length < 16) {
        shareToken = generateShareToken();
        sharedAt = nowIso();
        await ref.set({ shareToken, sharedAt }, { merge: true });
      }

      return res.status(200).json({
        ok: true,
        specId,
        shareToken,
        shareUrl: `/pages/spec-v2.html?share=${shareToken}`
      });
    } catch (err) {
      return mapError(err, next, 'Failed to create share link');
    }
  });

  /**
   * POST /:specId/quick-add
   */
  router.post('/:specId/quick-add', authRequired, async (req, res, next) => {
    try {
      const specId = cleanString(req.params.specId);
      if (!specId) {
        throw createHttpError('Missing spec id', 400, 'VALIDATION_ERROR');
      }
      const { data } = await loadOwnedSpec(specId, req.user.uid);
      const current = await loadFreshSpecV2(specId, data);
      if (!current || typeof current !== 'object') {
        throw createHttpError(
          'This Spec does not have a Spec 2.0 document to update yet.',
          404,
          'RESOURCE_NOT_FOUND'
        );
      }

      const body = { ...(req.body || {}) };
      const kind = cleanString(body.kind).toLowerCase();

      // Sprint 13: normalize Quick-Add user text to English before mutation.
      try {
        if (kind === 'screen') {
          const nameNorm = await normalizeUserTextFn(body.name, {
            purpose: 'screen name',
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          const purposeNorm = await normalizeUserTextFn(body.purpose, {
            purpose: 'screen purpose',
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          body.name = nameNorm.text;
          body.purpose = purposeNorm.text;
        } else if (kind === 'feature') {
          const titleNorm = await normalizeUserTextFn(body.title, {
            purpose: 'feature title',
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          const detailsNorm = await normalizeUserTextFn(body.details || body.title, {
            purpose: 'feature details',
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          body.title = titleNorm.text;
          body.details = detailsNorm.text;
        } else if (kind === 'integration') {
          const serviceNorm = await normalizeUserTextFn(body.service, {
            purpose: 'integration name',
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          body.service = serviceNorm.text;
          if (body.purpose) {
            const purposeNorm = await normalizeUserTextFn(body.purpose, {
              purpose: 'integration purpose',
              translateText: deps.translateText,
              ...deps.normalizeDeps
            });
            body.purpose = purposeNorm.text;
          }
        } else if (kind === 'rename') {
          const nameNorm = await normalizeUserTextFn(body.name || body.appName || body.newName, {
            purpose: 'app name',
            allowBrandShortcut: true,
            translateText: deps.translateText,
            ...deps.normalizeDeps
          });
          body.name = nameNorm.text;
          body.appName = nameNorm.text;
          body.newName = nameNorm.text;
        }
      } catch (normErr) {
        if (normErr && normErr.code === TRANSLATION_ERROR_CODE) {
          return sendTranslationFailure(res, normErr);
        }
        throw normErr;
      }

      const { specV2, addedItem } = applyQuickAddFn(current, body);
      const saved = await saveSpecV2Atomic(specId, specV2, {
        launchChecklistState: specV2.checklistState || data.launchChecklistState || {}
      });

      // Keep workspace/state.title aligned with Spec rename (header, AGENTS.md, exports).
      if (kind === 'rename' && db) {
        const newTitle = String(saved.title || body.name || '').trim().slice(0, 500);
        if (newTitle) {
          try {
            const wsRef = db.collection('specs').doc(specId).collection('workspace').doc('state');
            const wsSnap = await wsRef.get();
            if (wsSnap.exists) {
              await wsRef.set({ title: newTitle, updatedAt: nowIso() }, { merge: true });
            }
          } catch (_err) {
            // Spec title remains canonical via getWorkspace; do not fail the rename.
          }
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        ok: true,
        specId,
        version: saved.version,
        addedItem,
        nameSuggested:
          kind === 'rename' ? false : saved?.metadata?.nameSuggested ?? current?.metadata?.nameSuggested,
        specV2: sanitizeSpecForOutput(saved)
      });
    } catch (err) {
      if (err && err.code === TRANSLATION_ERROR_CODE) {
        return sendTranslationFailure(res, err);
      }
      return mapError(err, next, 'Failed to apply Quick-Add');
    }
  });

  /**
   * POST /:specId/ask-ai — STRICTLY READ-ONLY
   * Authenticated owners load from Firestore; demo/preview may pass { question, specV2 }.
   */
  router.post('/:specId/ask-ai', authOptional, async (req, res, next) => {
    try {
      const specId = cleanString(req.params.specId);
      const questionRaw = cleanString(req.body?.question);
      if (!questionRaw) {
        throw createHttpError('Please ask a question about this Spec.', 400, 'VALIDATION_ERROR');
      }

      // Sprint 13: questions may be any language; answers are always English.
      let question = questionRaw;
      try {
        const normalizedQ = await normalizeUserTextFn(questionRaw, {
          purpose: 'product question',
          translateText: deps.translateText,
          ...deps.normalizeDeps
        });
        question = normalizedQ.text || questionRaw;
      } catch (normErr) {
        if (normErr && normErr.code === TRANSLATION_ERROR_CODE) {
          return sendTranslationFailure(res, normErr);
        }
        throw normErr;
      }

      let specV2 = null;

      // Demo / preview path: caller supplies the Spec in the body.
      if (req.body?.specV2 && typeof req.body.specV2 === 'object') {
        specV2 = req.body.specV2;
      } else if (specId && specId !== 'demo' && specId !== 'preview') {
        if (!req.user?.uid) {
          throw createHttpError(
            'Sign in to ask about a saved Spec, or pass specV2 in the body for a preview.',
            401,
            'UNAUTHORIZED'
          );
        }
        const { data } = await loadOwnedSpec(specId, req.user.uid);
        specV2 = await loadFreshSpecV2(specId, data);
        if (!specV2) {
          throw createHttpError('Specification not found', 404, 'RESOURCE_NOT_FOUND');
        }
      } else if (req.body?.specV2) {
        specV2 = req.body.specV2;
      } else {
        throw createHttpError(
          'Provide a saved spec id while signed in, or pass specV2 for a preview ask.',
          400,
          'VALIDATION_ERROR'
        );
      }

      // Snapshot for invariant check — Ask AI must not mutate.
      const before = JSON.stringify(specV2);

      const result = await answerAskAiFn(specV2, question, {
        skipLlm: deps.skipLlm === true,
        answerWithLlm: deps.answerWithLlm,
        englishOnly: true,
        ...deps.askAiDeps
      });

      const after = JSON.stringify(specV2);
      if (before !== after) {
        // Restore safety: never allow accidental mutation of the in-memory object.
        throw createHttpError(
          'Ask AI violated read-only invariant',
          500,
          'INTERNAL_ERROR'
        );
      }

      return res.status(200).json({
        answer: result.answer,
        readOnly: true,
        mutated: false,
        source: result.source,
        suggestedFollowUps: result.suggestedFollowUps || []
      });
    } catch (err) {
      if (err && err.code === TRANSLATION_ERROR_CODE) {
        return sendTranslationFailure(res, err);
      }
      return mapError(err, next, 'Failed to answer Ask AI question');
    }
  });

  return router;
}

/**
 * @param {object} [deps]
 */
function createSprint8TelemetryRouter(deps = {}) {
  const db = deps.db;
  const authOptional = deps.authOptionalMiddleware || defaultAuthOptional;
  const recordFn = deps.recordFunnelEvent || recordFunnelEvent;
  const rateLimit =
    deps.rateLimit ||
    ((req, res, next) => {
      try {
        const { rateLimiters } = require('../security');
        return rateLimiters.monitoring(req, res, next);
      } catch (_err) {
        return next();
      }
    });

  const router = express.Router({ mergeParams: true });

  router.post('/funnel', rateLimit, authOptional, async (req, res, next) => {
    try {
      const body = req.body || {};
      const result = await recordFn(
        {
          event: body.event,
          sessionId: body.sessionId,
          specId: body.specId,
          meta: body.meta,
          userId: req.user?.uid || null
        },
        { db }
      );
      return res.status(202).json({ ok: true, event: result.event, stored: result.stored });
    } catch (err) {
      return mapError(err, next, 'Failed to record funnel event');
    }
  });

  // Helpful discovery for clients (optional, not required by deliverable).
  router.get('/funnel/events', (_req, res) => {
    res.status(200).json({ events: FUNNEL_EVENT_ALLOWLIST.slice() });
  });

  return router;
}

module.exports = {
  createSprint8SpecRouter,
  createSprint8TelemetryRouter,
  validateWizardBody,
  workspaceFromSpecV2
};
