'use strict';

/**
 * AI Development Control Plane Backend (Sprint 3 Wave 1 — Workstream B
 * + Sprint 5 Wave 1 AI wiring for drift-scan / compile-prompt / impactAnalysis).
 *
 * Mount once in server.js:
 *   app.use('/api/v2', require('./control-plane'));
 *
 * Legacy /api/mcp is intentionally untouched.
 */

const express = require('express');
const { createError, ERROR_CODES } = require('../error-handler');
const { VALID_SCOPES } = require('./constants');
const { createWorkspaceService } = require('./workspace-service');
const { createTokensService } = require('./tokens-service');
const { createMcpToolRunner } = require('./mcp-tools');
const { createMcpV2Router } = require('./mcp-v2-routes');
const { buildGithubActionTemplate } = require('./github-action-template');

function defaultVerifyFirebaseToken(req, res, next) {
  const { verifyFirebaseToken } = require('../middleware/auth');
  return verifyFirebaseToken(req, res, next);
}

function defaultDb() {
  return require('../firebase-admin').db;
}

function defaultDetectDrift(...args) {
  return require('../control-plane-ai').detectDrift(...args);
}

function defaultCompileAgentPrompt(...args) {
  return require('../control-plane-ai').compileAgentPrompt(...args);
}

const CODING_TOOLS = Object.freeze(['cursor', 'claude-code', 'codex']);

function mapServiceError(err, next, fallbackMessage) {
  const status = err.statusCode || err.status || 500;
  if (status === 404 || err.code === 'RESOURCE_NOT_FOUND') {
    return next(createError(err.message || 'Not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
  }
  if (status === 403 || err.code === 'FORBIDDEN' || err.code === 'INSUFFICIENT_PERMISSIONS') {
    const code =
      err.code === 'INSUFFICIENT_PERMISSIONS'
        ? ERROR_CODES.INSUFFICIENT_PERMISSIONS
        : ERROR_CODES.FORBIDDEN;
    return next(createError(err.message || 'Forbidden', code, 403));
  }
  if (status === 401 || err.code === 'INVALID_TOKEN' || err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHORIZED') {
    const code =
      err.code === 'TOKEN_EXPIRED'
        ? ERROR_CODES.TOKEN_EXPIRED
        : err.code === 'INVALID_TOKEN'
          ? ERROR_CODES.INVALID_TOKEN
          : ERROR_CODES.UNAUTHORIZED;
    return next(createError(err.message || 'Unauthorized', code, 401));
  }
  if (status === 409 || err.code === 'CONFLICT') {
    return next(createError(err.message || 'Conflict', ERROR_CODES.CONFLICT, 409));
  }
  if (status === 400 || err.code === 'VALIDATION_ERROR' || err.code === 'MISSING_REQUIRED_FIELD') {
    const code =
      err.code === 'MISSING_REQUIRED_FIELD'
        ? ERROR_CODES.MISSING_REQUIRED_FIELD
        : ERROR_CODES.VALIDATION_ERROR;
    return next(createError(err.message || 'Invalid request', code, 400));
  }
  return next(
    createError(fallbackMessage || 'Internal error', ERROR_CODES.INTERNAL_ERROR, 500, {
      details: err.message
    })
  );
}

/**
 * @param {object} [deps]
 * @param {object} [deps.db]
 * @param {Function} [deps.authMiddleware]
 * @param {object} [deps.workspace]
 * @param {object} [deps.tokens]
 * @param {object} [deps.logger]
 * @param {Function} [deps.detectDrift]
 * @param {Function} [deps.compileAgentPrompt]
 * @param {Function} [deps.evaluateProposalImpact]
 * @param {Function} [deps.getSpecV2] optional (specId) => Promise<object|null>
 */
function createControlPlaneRouter(deps = {}) {
  const db = deps.db || defaultDb();
  const auth = deps.authMiddleware || defaultVerifyFirebaseToken;
  const workspace =
    deps.workspace ||
    createWorkspaceService({
      db,
      admin: deps.admin,
      evaluateProposalImpact: deps.evaluateProposalImpact,
      evaluateProposalImpactHeuristic: deps.evaluateProposalImpactHeuristic
    });
  const tokens = deps.tokens || createTokensService({ db });
  const tools = deps.tools || createMcpToolRunner({ workspace });
  const logger = deps.logger || null;
  const detectDriftFn = deps.detectDrift || defaultDetectDrift;
  const compileAgentPromptFn = deps.compileAgentPrompt || defaultCompileAgentPrompt;

  async function loadSpecV2(specId) {
    if (typeof deps.getSpecV2 === 'function') {
      return deps.getSpecV2(specId);
    }
    try {
      const snap = await db
        .collection('specs')
        .doc(specId)
        .collection('specV2')
        .doc('current')
        .get();
      if (!snap.exists) return null;
      return typeof snap.data === 'function' ? snap.data() : snap.data;
    } catch {
      return null;
    }
  }

  const router = express.Router();

  /**
   * Middleware factory: Authorization Bearer scoped token with required scopes.
   * Sets req.cpToken = { tokenId, userId, scopes }.
   */
  function requireScopedToken(requiredScopes) {
    return async (req, res, next) => {
      try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          return next(createError('Bearer scoped token required', ERROR_CODES.UNAUTHORIZED, 401));
        }
        const raw = authHeader.slice(7).trim();
        const opts = requiredScopes ? { requiredScopes } : {};
        const verified = await tokens.verifyRawToken(raw, opts);
        req.cpToken = verified;
        req.user = { uid: verified.userId };
        next();
      } catch (err) {
        return mapServiceError(err, next, 'Token verification failed');
      }
    };
  }

  // ─── Scoped tokens (Firebase auth) ───────────────────────────────────────

  router.post('/tokens', auth, async (req, res, next) => {
    try {
      const userId = req.user.uid;
      const created = await tokens.createToken(userId, {
        name: req.body?.name,
        scopes: req.body?.scopes,
        expiresInDays: req.body?.expiresInDays,
        expiresAt: req.body?.expiresAt
      });
      res.status(201).json({ success: true, token: created });
    } catch (err) {
      mapServiceError(err, next, 'Failed to create token');
    }
  });

  router.get('/tokens', auth, async (req, res, next) => {
    try {
      const list = await tokens.listTokens(req.user.uid);
      res.json({ success: true, tokens: list });
    } catch (err) {
      mapServiceError(err, next, 'Failed to list tokens');
    }
  });

  router.delete('/tokens/:tokenId', auth, async (req, res, next) => {
    try {
      const result = await tokens.revokeToken(req.user.uid, req.params.tokenId);
      res.json({ success: true, ...result });
    } catch (err) {
      mapServiceError(err, next, 'Failed to revoke token');
    }
  });

  // ─── Workspace sync (Firebase auth + ownership) ──────────────────────────

  router.get('/workspace/:specId', auth, async (req, res, next) => {
    try {
      const { workspace: state, migrated } = await workspace.getWorkspace(
        req.params.specId,
        req.user.uid
      );
      res.json({ success: true, specId: req.params.specId, migrated, workspace: state });
    } catch (err) {
      mapServiceError(err, next, 'Failed to load workspace');
    }
  });

  router.put('/workspace/:specId', auth, async (req, res, next) => {
    try {
      const result = await workspace.putWorkspace(req.params.specId, req.user.uid, req.body || {});
      res.json({
        success: true,
        specId: req.params.specId,
        workspace: result.workspace,
        snapshot: { id: result.snapshot.id, version: result.snapshot.version }
      });
    } catch (err) {
      mapServiceError(err, next, 'Failed to update workspace');
    }
  });

  router.patch('/workspace/:specId/tasks/:taskId', auth, async (req, res, next) => {
    try {
      const result = await workspace.patchTask(
        req.params.specId,
        req.user.uid,
        req.params.taskId,
        req.body || {}
      );
      res.json({
        success: true,
        specId: req.params.specId,
        task: result.task,
        workspace: result.workspace,
        snapshot: { id: result.snapshot.id, version: result.snapshot.version }
      });
    } catch (err) {
      mapServiceError(err, next, 'Failed to patch task');
    }
  });

  router.post('/workspace/:specId/proposals/:proposalId/decision', auth, async (req, res, next) => {
    try {
      const result = await workspace.decideProposal(
        req.params.specId,
        req.user.uid,
        req.params.proposalId,
        req.body || {}
      );
      res.json({
        success: true,
        specId: req.params.specId,
        proposal: result.proposal,
        workspace: result.workspace,
        snapshot: { id: result.snapshot.id, version: result.snapshot.version }
      });
    } catch (err) {
      mapServiceError(err, next, 'Failed to decide proposal');
    }
  });

  // ─── GitHub sync (scoped token with github:sync) ─────────────────────────

  router.post(
    '/workspace/:specId/github-sync',
    requireScopedToken(['github:sync']),
    async (req, res, next) => {
      try {
        const userId = req.cpToken.userId;
        const specId = req.params.specId;
        await workspace.verifySpecOwnership(specId, userId);
        const result = await workspace.githubSync(specId, userId, req.body || {});
        res.json({
          success: true,
          specId,
          linked: result.linked,
          pr: result.pr,
          workspace: result.workspace,
          snapshot: { id: result.snapshot.id, version: result.snapshot.version }
        });
      } catch (err) {
        mapServiceError(err, next, 'Failed to sync GitHub PR');
      }
    }
  );

  router.get('/workspace/:specId/github-action-template', auth, async (req, res, next) => {
    try {
      await workspace.verifySpecOwnership(req.params.specId, req.user.uid);
      const yaml = buildGithubActionTemplate({
        specId: req.params.specId,
        apiBaseUrl: deps.apiBaseUrl
      });
      res.status(200).type('text/yaml').send(yaml);
    } catch (err) {
      mapServiceError(err, next, 'Failed to build GitHub Action template');
    }
  });

  // ─── AI: drift scan + agent prompt compile (Firebase auth + ownership) ───

  router.post('/workspace/:specId/drift-scan', auth, async (req, res, next) => {
    try {
      const specId = req.params.specId;
      const userId = req.user.uid;
      const { workspace: state } = await workspace.getWorkspace(specId, userId);
      const specV2 = await loadSpecV2(specId);

      const architectureSummary =
        (req.body && req.body.architectureSummary) ||
        (specV2 && specV2.architecture && specV2.architecture.summary) ||
        state.architectureSummary ||
        '';

      const requirements =
        (Array.isArray(req.body?.requirements) && req.body.requirements.length
          ? req.body.requirements
          : null) ||
        (specV2 && Array.isArray(specV2.requirements) ? specV2.requirements : null) ||
        state.requirements ||
        [];

      const tasks =
        (Array.isArray(req.body?.tasks) && req.body.tasks.length ? req.body.tasks : null) ||
        (specV2 && Array.isArray(specV2.tasks) ? specV2.tasks : null) ||
        state.tasks ||
        [];

      const driftResult = await detectDriftFn({
        requirements,
        tasks,
        evidence: req.body?.evidence,
        architectureSummary,
        offline: req.body?.offline === true,
        preferHeuristic: req.body?.preferHeuristic === true,
        client: req.body?.client,
        apiKey: req.body?.apiKey,
        disableOpenAI: req.body?.disableOpenAI,
        model: req.body?.model
      });

      const alerts = Array.isArray(driftResult?.alerts) ? driftResult.alerts : [];
      const applied = await workspace.applyDriftScan(specId, userId, alerts, {
        summary: driftResult?.summary || null,
        replace: req.body?.replace === true
      });

      res.json({
        success: true,
        specId,
        driftAlerts: applied.driftAlerts,
        summary: driftResult?.summary || null,
        workspace: applied.workspace,
        snapshot: { id: applied.snapshot.id, version: applied.snapshot.version }
      });
    } catch (err) {
      mapServiceError(err, next, 'Failed to run drift scan');
    }
  });

  router.post('/workspace/:specId/tasks/:taskId/compile-prompt', auth, async (req, res, next) => {
    try {
      const specId = req.params.specId;
      const taskId = req.params.taskId;
      const userId = req.user.uid;
      const { workspace: state } = await workspace.getWorkspace(specId, userId);

      const task =
        (state.tasks || []).find((t) => t.id === taskId) ||
        (req.body && req.body.task) ||
        null;
      if (!task) {
        return next(createError(`Task not found: ${taskId}`, ERROR_CODES.RESOURCE_NOT_FOUND, 404));
      }

      const codingToolRaw = String(req.body?.codingTool || req.body?.tool || 'cursor')
        .toLowerCase()
        .replace(/_/g, '-');
      const codingTool = CODING_TOOLS.includes(codingToolRaw) ? codingToolRaw : null;
      if (!codingTool) {
        return next(
          createError(
            `codingTool must be one of: ${CODING_TOOLS.join(', ')}`,
            ERROR_CODES.VALIDATION_ERROR,
            400
          )
        );
      }

      const specV2 = await loadSpecV2(specId);
      const architectureSummary =
        (req.body && req.body.architectureSummary) ||
        (specV2 && specV2.architecture && specV2.architecture.summary) ||
        state.architectureSummary ||
        '';

      const requirements =
        (Array.isArray(req.body?.requirements) && req.body.requirements.length
          ? req.body.requirements
          : null) ||
        (specV2 && Array.isArray(specV2.requirements) ? specV2.requirements : null) ||
        state.requirements ||
        [];

      const compiled = await compileAgentPromptFn({
        task: { ...task, id: task.id || taskId },
        requirements,
        architectureSummary,
        codingTool,
        tokenBudget: req.body?.tokenBudget,
        globs: req.body?.globs,
        alwaysApply: req.body?.alwaysApply === true,
        enhanceWithAI: req.body?.enhanceWithAI === true,
        offline: req.body?.offline === true,
        client: req.body?.client,
        apiKey: req.body?.apiKey,
        disableOpenAI: req.body?.disableOpenAI,
        model: req.body?.model
      });

      res.json({
        success: true,
        specId,
        taskId,
        codingTool,
        prompt: compiled.executionBrief,
        cursorRulesMdc: compiled.rulesFile?.mdcContent || compiled.rulesFile?.content || '',
        tokenEstimate: compiled.meta?.tokenEstimate ?? null,
        meta: compiled.meta || null,
        rulesFile: compiled.rulesFile
          ? {
              path: compiled.rulesFile.path,
              format: compiled.rulesFile.format,
              cursorRulesPath: compiled.rulesFile.cursorRulesPath
            }
          : null
      });
    } catch (err) {
      mapServiceError(err, next, 'Failed to compile agent prompt');
    }
  });

  // ─── MCP v2 Streamable HTTP ──────────────────────────────────────────────

  router.use('/mcp', createMcpV2Router({ tools, requireScopedToken }));

  // Expose for tests / introspection
  router._controlPlane = {
    workspace,
    tokens,
    tools,
    requireScopedToken,
    VALID_SCOPES,
    logger,
    detectDrift: detectDriftFn,
    compileAgentPrompt: compileAgentPromptFn,
    CODING_TOOLS
  };

  return router;
}

// Lazy default router so unit tests can import factories without Firebase Admin.
let _defaultRouter = null;
function getDefaultRouter() {
  if (!_defaultRouter) {
    _defaultRouter = createControlPlaneRouter();
  }
  return _defaultRouter;
}

const routerExport = new Proxy(function controlPlaneRouter() {}, {
  get(_target, prop) {
    if (prop === 'createControlPlaneRouter') return createControlPlaneRouter;
    if (prop === 'createWorkspaceService') return createWorkspaceService;
    if (prop === 'createTokensService') return createTokensService;
    if (prop === 'VALID_SCOPES') return VALID_SCOPES;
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
module.exports.createControlPlaneRouter = createControlPlaneRouter;
module.exports.createWorkspaceService = createWorkspaceService;
module.exports.createTokensService = createTokensService;
module.exports.VALID_SCOPES = VALID_SCOPES;
