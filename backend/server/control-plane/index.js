'use strict';

/**
 * AI Development Control Plane Backend (Sprint 3 Wave 1 — Workstream B)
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
 */
function createControlPlaneRouter(deps = {}) {
  const db = deps.db || defaultDb();
  const auth = deps.authMiddleware || defaultVerifyFirebaseToken;
  const workspace = deps.workspace || createWorkspaceService({ db, admin: deps.admin });
  const tokens = deps.tokens || createTokensService({ db });
  const tools = deps.tools || createMcpToolRunner({ workspace });
  const logger = deps.logger || null;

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

  // ─── MCP v2 Streamable HTTP ──────────────────────────────────────────────

  router.use('/mcp', createMcpV2Router({ tools, requireScopedToken }));

  // Expose for tests / introspection
  router._controlPlane = {
    workspace,
    tokens,
    tools,
    requireScopedToken,
    VALID_SCOPES,
    logger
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
