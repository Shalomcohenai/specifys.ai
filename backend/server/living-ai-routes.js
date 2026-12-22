/**
 * Living AI Refinement Engine routes (Sprint 2 Wave 1)
 * Mounted at /api/specs — same auth + ownership patterns as specs-routes.
 *
 * Endpoints:
 *   POST   /:id/impact-preview
 *   POST   /:id/refine-section
 *   GET    /:id/versions
 *   POST   /:id/versions/:versionId/restore
 *   POST   /:id/apply-chat-action
 */

const express = require('express');
const { createError, ERROR_CODES } = require('./error-handler');
const { logger } = require('./logger');
const {
  createLivingAiRefinementService,
  isSectionKey,
  normalizeImpactPreviewRequest,
  normalizeRefineSectionRequest,
  buildUiImpactPreviewAlias,
  buildUiRefinedAlias
} = require('./living-ai-refinement-service');

function defaultAuthMiddleware(req, res, next) {
  // Lazy-require so unit tests can import the router factory without Firebase Admin.
  const { verifyFirebaseToken } = require('./middleware/auth');
  return verifyFirebaseToken(req, res, next);
}

function mapLivingAiError(error, next, fallbackMessage) {
  const status = error.statusCode || error.status || 500;
  if (status === 404 || error.code === 'RESOURCE_NOT_FOUND' || error.message === 'Spec not found' || error.message === 'Version not found') {
    return next(createError(error.message || 'Not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
  }
  if (
    status === 403 ||
    error.code === 'FORBIDDEN' ||
    error.message === 'Unauthorized: User does not own this spec' ||
    (error.message && error.message.includes('Unauthorized'))
  ) {
    return next(createError('Unauthorized', ERROR_CODES.FORBIDDEN, 403));
  }
  if (status === 400 || error.code === 'VALIDATION_ERROR' || error.code === 'MISSING_REQUIRED_FIELD') {
    const code =
      error.code === 'MISSING_REQUIRED_FIELD'
        ? ERROR_CODES.MISSING_REQUIRED_FIELD
        : ERROR_CODES.VALIDATION_ERROR;
    return next(createError(error.message || 'Invalid request', code, 400));
  }
  if (error.message && /OpenAI not configured/i.test(error.message)) {
    return next(createError('OpenAI not configured', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 503));
  }
  return next(
    createError(fallbackMessage, ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    })
  );
}

/**
 * @param {{ livingAi: object, authMiddleware?: Function, openaiConfigured?: boolean }} deps
 * @returns {import('express').Router}
 */
function createLivingAiRouter(deps) {
  const livingAi = deps.livingAi;
  const auth = deps.authMiddleware || defaultAuthMiddleware;
  const openaiConfigured =
    deps.openaiConfigured !== undefined
      ? deps.openaiConfigured
      : Boolean(process.env.OPENAI_API_KEY);

  const router = express.Router();

/**
 * POST /api/specs/:id/impact-preview
 * Accepts legacy shape OR PR #77 UI shape (targetType / proposedChange / context).
 * Response includes both engine fields and UI aliases (`ok`, `preview`).
 */
router.post('/:id/impact-preview', auth, async (req, res, next) => {
  const requestId = req.requestId || `impact-preview-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const specId = req.params.id;
  const userId = req.user.uid;

  try {
    if (!openaiConfigured) {
      return next(createError('OpenAI not configured', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 503, { requestId }));
    }

    const normalized = normalizeImpactPreviewRequest(req.body || {});
    const {
      sectionKey,
      requirementId,
      instruction,
      currentSpec,
      proposedChange,
      contextRequirements,
      sourceShape
    } = normalized;

    if (!sectionKey || !isSectionKey(sectionKey)) {
      return next(
        createError(
          'sectionKey is required and must be a valid spec section (or provide targetType/targetId)',
          ERROR_CODES.VALIDATION_ERROR,
          400,
          { requestId }
        )
      );
    }
    if (typeof instruction !== 'string' || !instruction.trim()) {
      return next(createError('instruction is required', ERROR_CODES.MISSING_REQUIRED_FIELD, 400, { requestId }));
    }

    const preview = await livingAi.impactPreview({
      specId,
      userId,
      sectionKey,
      requirementId,
      instruction,
      currentSpec,
      proposedChange,
      contextRequirements,
      // Legacy clients still get a hard 400 when requirementId is unknown and no UI context.
      requireExistingRequirement: sourceShape === 'legacy'
    });

    const uiPreview = buildUiImpactPreviewAlias(preview);

    logger.info(
      { requestId, specId, userId, sectionKey, sourceShape },
      '[living-ai] POST /impact-preview - Success'
    );
    res.json({
      success: true,
      ok: true,
      summary: preview.summary,
      proposedContent: preview.proposedContent,
      affectedSections: preview.affectedSections,
      affectedTasks: preview.affectedTasks,
      warnings: preview.warnings,
      preview: uiPreview,
      requestId
    });
  } catch (error) {
    logger.error({ requestId, specId, userId, error: error.message }, '[living-ai] POST /impact-preview - Error');
    return mapLivingAiError(error, next, 'Failed to generate impact preview');
  }
});

/**
 * POST /api/specs/:id/refine-section
 * Accepts legacy shape OR PR #77 UI shape (targetType / current / applyMode).
 * applyMode=preview → AI only, no Firestore mutation / no version snapshot.
 */
router.post('/:id/refine-section', auth, async (req, res, next) => {
  const requestId = req.requestId || `refine-section-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const specId = req.params.id;
  const userId = req.user.uid;

  try {
    const normalized = normalizeRefineSectionRequest(req.body || {});
    const {
      sectionKey,
      requirementId,
      instruction,
      proposedContent,
      label,
      current,
      applyMode,
      sourceShape
    } = normalized;

    if (!sectionKey || !isSectionKey(sectionKey)) {
      return next(
        createError(
          'sectionKey is required and must be a valid spec section (or provide targetType/targetId)',
          ERROR_CODES.VALIDATION_ERROR,
          400,
          { requestId }
        )
      );
    }

    const needsOpenAI = proposedContent === undefined || proposedContent === null;
    if (needsOpenAI && !openaiConfigured) {
      return next(createError('OpenAI not configured', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 503, { requestId }));
    }

    const result = await livingAi.refineSection({
      specId,
      userId,
      sectionKey,
      requirementId,
      instruction,
      proposedContent,
      label,
      current,
      applyMode
    });

    const applied = applyMode !== 'preview' && result.applied !== false;
    const refined = buildUiRefinedAlias(result.appliedContent, current);
    const impactPreview = result.summary
      ? {
          summary: result.summary,
          impacts: [],
          riskLevel: 'low',
          suggestedFollowUps: []
        }
      : null;

    logger.info(
      {
        requestId,
        specId,
        userId,
        sectionKey,
        applyMode,
        applied,
        sourceShape,
        versionId: result.version?.id || null
      },
      '[living-ai] POST /refine-section - Success'
    );
    res.json({
      success: true,
      ok: true,
      applied,
      sectionKey: result.sectionKey,
      requirementId: result.requirementId,
      version: result.version,
      summary: result.summary,
      appliedContent: result.appliedContent,
      refined,
      impactPreview,
      requestId
    });
  } catch (error) {
    logger.error({ requestId, specId, userId, error: error.message }, '[living-ai] POST /refine-section - Error');
    return mapLivingAiError(error, next, 'Failed to refine section');
  }
});

/**
 * GET /api/specs/:id/versions
 */
router.get('/:id/versions', auth, async (req, res, next) => {
  const requestId = req.requestId || `versions-list-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const specId = req.params.id;
  const userId = req.user.uid;

  try {
    await livingAi.verifySpecOwnership(specId, userId);
    const versions = await livingAi.listVersions(specId);
    logger.info({ requestId, specId, userId, count: versions.length }, '[living-ai] GET /versions - Success');
    res.json({
      success: true,
      versions,
      requestId
    });
  } catch (error) {
    logger.error({ requestId, specId, userId, error: error.message }, '[living-ai] GET /versions - Error');
    return mapLivingAiError(error, next, 'Failed to list versions');
  }
});

/**
 * POST /api/specs/:id/versions/:versionId/restore
 */
router.post('/:id/versions/:versionId/restore', auth, async (req, res, next) => {
  const requestId = req.requestId || `version-restore-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const specId = req.params.id;
  const versionId = req.params.versionId;
  const userId = req.user.uid;

  try {
    await livingAi.verifySpecOwnership(specId, userId);
    const result = await livingAi.restoreVersion(specId, versionId, userId);
    logger.info(
      { requestId, specId, userId, versionId, safetySnapshotId: result.safetySnapshot?.id },
      '[living-ai] POST /versions/:versionId/restore - Success'
    );
    res.json({
      success: true,
      restoredVersionId: result.restoredVersionId,
      safetySnapshot: result.safetySnapshot,
      restoredKeys: result.restoredKeys,
      requestId
    });
  } catch (error) {
    logger.error(
      { requestId, specId, userId, versionId, error: error.message },
      '[living-ai] POST /versions/:versionId/restore - Error'
    );
    return mapLivingAiError(error, next, 'Failed to restore version');
  }
});

/**
 * POST /api/specs/:id/apply-chat-action
 * Body: { action: { id?, type, title?, summary?, payload } }
 */
router.post('/:id/apply-chat-action', auth, async (req, res, next) => {
  const requestId = req.requestId || `apply-chat-action-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const specId = req.params.id;
  const userId = req.user.uid;

  try {
    const action = req.body?.action;
    if (!action || typeof action !== 'object') {
      return next(createError('action is required', ERROR_CODES.MISSING_REQUIRED_FIELD, 400, { requestId }));
    }

    const result = await livingAi.applyChatAction({ specId, userId, action });
    logger.info(
      { requestId, specId, userId, type: action.type, versionId: result.version?.id },
      '[living-ai] POST /apply-chat-action - Success'
    );
    res.json({
      success: true,
      ...result,
      requestId
    });
  } catch (error) {
    logger.error({ requestId, specId, userId, error: error.message }, '[living-ai] POST /apply-chat-action - Error');
    return mapLivingAiError(error, next, 'Failed to apply chat action');
  }
});

  return router;
}

function createDefaultLivingAiService() {
  const { db, admin } = require('./firebase-admin');
  const OpenAIStorageService = require('./openai-storage-service');
  const openaiStorage = process.env.OPENAI_API_KEY
    ? new OpenAIStorageService(process.env.OPENAI_API_KEY)
    : null;
  return createLivingAiRefinementService({
    db,
    admin,
    openaiStorage,
    apiKey: process.env.OPENAI_API_KEY || null
  });
}

let _defaultLivingAi = null;
let _defaultRouter = null;

function getDefaultLivingAi() {
  if (!_defaultLivingAi) {
    _defaultLivingAi = createDefaultLivingAiService();
  }
  return _defaultLivingAi;
}

function getDefaultRouter() {
  if (!_defaultRouter) {
    _defaultRouter = createLivingAiRouter({ livingAi: getDefaultLivingAi() });
  }
  return _defaultRouter;
}

// Express `app.use(require(...))` needs a router-like export with handle/use/etc.
// Proxy so firebase-admin is only loaded when the router is actually used.
const routerExport = new Proxy(function livingAiRouterPlaceholder() {}, {
  get(_target, prop) {
    if (prop === 'createLivingAiRouter') return createLivingAiRouter;
    if (prop === 'mapLivingAiError') return mapLivingAiError;
    if (prop === 'livingAi') return getDefaultLivingAi();
    if (prop === 'default' || prop === '__esModule') return undefined;
    const router = getDefaultRouter();
    const value = router[prop];
    return typeof value === 'function' ? value.bind(router) : value;
  },
  apply(_target, thisArg, args) {
    return getDefaultRouter().apply(thisArg, args);
  }
});

module.exports = routerExport;
module.exports.createLivingAiRouter = createLivingAiRouter;
module.exports.mapLivingAiError = mapLivingAiError;
Object.defineProperty(module.exports, 'livingAi', {
  enumerable: true,
  get: getDefaultLivingAi
});
