/**
 * Opt-in read-only share links for specs.
 *
 * POST   /api/specs/:id/share  — create/enable share (auth + ownership)
 * DELETE /api/specs/:id/share  — revoke share (auth + ownership)
 * GET    /api/shared/:token    — public sanitized read-only view
 *
 * Mount with a single line in server.js:
 *   app.use(require('./share-routes'));
 */

const express = require('express');
const crypto = require('crypto');
const { createError, ERROR_CODES } = require('./error-handler');

function defaultVerifyFirebaseToken(...args) {
  return require('./middleware/auth').verifyFirebaseToken(...args);
}

function defaultLogger() {
  return require('./logger').logger;
}

/** Fields that must never appear in a public share payload. */
const PRIVATE_SPEC_FIELDS = Object.freeze([
  'userId',
  'userEmail',
  'email',
  'ownerEmail',
  'mcpApiKey',
  'mcpApiKeyHash',
  'apiKey',
  'apiKeys',
  'openaiFileId',
  'openaiFileIds',
  'openaiStorage',
  'stripeCustomerId',
  'lemonCustomerId',
  'payment',
  'payments',
  'billing',
  'credits',
  'entitlements',
  'adminNotes',
  'internalNotes',
  'internal',
  'private',
  'secrets',
  'tokens',
  'accessToken',
  'refreshToken',
  'idToken',
  'firebaseUid',
  'createdBy',
  'updatedBy',
  'ownerId',
  'shareToken',
  'publicShare'
]);

const SHARE_LINKS_COLLECTION = 'shareLinks';

/**
 * @returns {string} unguessable URL-safe token
 */
function generateShareToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Build a public share URL for a token.
 * @param {string} token
 * @param {{origin?: string, path?: string}} [opts]
 */
function buildShareUrl(token, opts = {}) {
  const path = opts.path || `/pages/shared-spec.html?share=${encodeURIComponent(token)}`;
  if (opts.origin) {
    return `${String(opts.origin).replace(/\/$/, '')}${path}`;
  }
  return path;
}

function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Recursively strip private keys from objects (and nested maps).
 * @param {unknown} value
 * @param {Set<string>} [deny]
 * @returns {unknown}
 */
function stripPrivateKeys(value, deny = new Set(PRIVATE_SPEC_FIELDS)) {
  if (Array.isArray(value)) {
    return value.map((item) => stripPrivateKeys(item, deny));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (deny.has(key)) continue;
    // Drop obvious secret-ish key names
    if (/api[_-]?key|secret|password|token|credential|private/i.test(key) && key !== 'tokenizer') {
      continue;
    }
    out[key] = stripPrivateKeys(child, deny);
  }
  return out;
}

/**
 * Return a strictly sanitized read-only spec view for public share consumers.
 * @param {object} specData
 * @param {string} [specId]
 * @returns {object}
 */
function sanitizeSpecForPublicShare(specData, specId) {
  const raw = isPlainObject(specData) ? specData : {};
  const cleaned = stripPrivateKeys(raw);

  // Never surface share machinery or ownership on the public payload
  delete cleaned.userId;
  delete cleaned.publicShare;
  delete cleaned.share;
  delete cleaned.shareToken;
  delete cleaned.mcpApiKey;

  const title =
    (typeof cleaned.title === 'string' && cleaned.title) ||
    (cleaned.overview && typeof cleaned.overview === 'object' && cleaned.overview.shortTitle) ||
    'Shared specification';

  return {
    id: specId || cleaned.id || null,
    title,
    overview: cleaned.overview ?? null,
    technical: cleaned.technical ?? null,
    market: cleaned.market ?? null,
    design: cleaned.design ?? null,
    architecture: cleaned.architecture ?? null,
    visibility: cleaned.visibility ?? null,
    prompts: cleaned.prompts ?? null,
    status: cleaned.status ?? null,
    readOnly: true,
    shared: true
  };
}

function timestampNow(admin) {
  if (admin?.firestore?.FieldValue?.serverTimestamp) {
    return admin.firestore.FieldValue.serverTimestamp();
  }
  return new Date().toISOString();
}

/**
 * Create the share router. Dependencies are injectable for unit tests.
 * @param {object} [deps]
 */
function createShareRouter(deps = {}) {
  const router = express.Router();
  const getDb = () => deps.db || require('./firebase-admin').db;
  const getAdmin = () => deps.admin || require('./firebase-admin').admin;
  const authMiddleware = deps.verifyFirebaseToken || defaultVerifyFirebaseToken;
  const createErr = deps.createError || createError;
  const log = deps.logger || defaultLogger();
  const originFor = typeof deps.getPublicOrigin === 'function'
    ? deps.getPublicOrigin
    : (req) => {
        const configured = process.env.PUBLIC_SITE_URL || process.env.SITE_URL || '';
        if (configured) return configured.replace(/\/$/, '');
        const proto = req.get?.('x-forwarded-proto') || req.protocol || 'https';
        const host = req.get?.('x-forwarded-host') || req.get?.('host');
        return host ? `${proto}://${host}` : '';
      };

  async function loadOwnedSpec(db, specId, userId) {
    const ref = db.collection('specs').doc(specId);
    const snap = await ref.get();
    if (!snap.exists) {
      return { error: createErr('Spec not found', ERROR_CODES.NOT_FOUND, 404) };
    }
    const data = snap.data() || {};
    if (data.userId !== userId) {
      return { error: createErr('Forbidden', ERROR_CODES.FORBIDDEN, 403) };
    }
    return { ref, data, id: snap.id };
  }

  /**
   * POST /api/specs/:id/share
   */
  router.post('/api/specs/:id/share', authMiddleware, async (req, res, next) => {
    const requestId = req.requestId || `share-create-${Date.now()}`;
    try {
      const userId = req.user?.uid;
      const specId = req.params.id;
      if (!userId) {
        return next(createErr('Unauthorized', ERROR_CODES.UNAUTHORIZED, 401));
      }
      if (!specId) {
        return next(createErr('Spec id is required', ERROR_CODES.MISSING_REQUIRED_FIELD, 400));
      }

      const db = getDb();
      const admin = getAdmin();
      const owned = await loadOwnedSpec(db, specId, userId);
      if (owned.error) return next(owned.error);

      const existingToken = owned.data.publicShare?.enabled && owned.data.publicShare?.token
        ? owned.data.publicShare.token
        : null;
      const token = existingToken || generateShareToken();
      const now = timestampNow(admin);

      const shareMeta = {
        token,
        enabled: true,
        createdAt: owned.data.publicShare?.createdAt || now,
        updatedAt: now,
        revokedAt: null
      };

      await owned.ref.set({ publicShare: shareMeta }, { merge: true });
      await db.collection(SHARE_LINKS_COLLECTION).doc(token).set(
        {
          specId,
          userId,
          enabled: true,
          createdAt: shareMeta.createdAt,
          updatedAt: now,
          revokedAt: null
        },
        { merge: true }
      );

      const origin = originFor(req);
      const url = buildShareUrl(token, { origin: origin || undefined });

      log.info({ requestId, userId, specId }, '[share-routes] Share link enabled');
      res.json({
        success: true,
        token,
        url,
        share: {
          token,
          enabled: true,
          url
        }
      });
    } catch (error) {
      log.error(
        { requestId, error: { message: error.message, stack: error.stack } },
        '[share-routes] POST /api/specs/:id/share - Error'
      );
      next(createErr('Failed to create share link', ERROR_CODES.DATABASE_ERROR, 500, {
        details: error.message
      }));
    }
  });

  /**
   * DELETE /api/specs/:id/share
   */
  router.delete('/api/specs/:id/share', authMiddleware, async (req, res, next) => {
    const requestId = req.requestId || `share-revoke-${Date.now()}`;
    try {
      const userId = req.user?.uid;
      const specId = req.params.id;
      if (!userId) {
        return next(createErr('Unauthorized', ERROR_CODES.UNAUTHORIZED, 401));
      }
      if (!specId) {
        return next(createErr('Spec id is required', ERROR_CODES.MISSING_REQUIRED_FIELD, 400));
      }

      const db = getDb();
      const admin = getAdmin();
      const owned = await loadOwnedSpec(db, specId, userId);
      if (owned.error) return next(owned.error);

      const token = owned.data.publicShare?.token || null;
      const now = timestampNow(admin);

      await owned.ref.set(
        {
          publicShare: {
            token: null,
            enabled: false,
            createdAt: owned.data.publicShare?.createdAt || null,
            updatedAt: now,
            revokedAt: now
          }
        },
        { merge: true }
      );

      if (token) {
        await db.collection(SHARE_LINKS_COLLECTION).doc(token).set(
          {
            enabled: false,
            revokedAt: now,
            updatedAt: now
          },
          { merge: true }
        );
      }

      log.info({ requestId, userId, specId }, '[share-routes] Share link revoked');
      res.json({ success: true, revoked: true });
    } catch (error) {
      log.error(
        { requestId, error: { message: error.message, stack: error.stack } },
        '[share-routes] DELETE /api/specs/:id/share - Error'
      );
      next(createErr('Failed to revoke share link', ERROR_CODES.DATABASE_ERROR, 500, {
        details: error.message
      }));
    }
  });

  /**
   * GET /api/shared/:token — public read-only sanitized view
   */
  router.get('/api/shared/:token', async (req, res, next) => {
    const requestId = req.requestId || `share-get-${Date.now()}`;
    try {
      const token = req.params.token;
      if (!token || typeof token !== 'string' || token.length < 16) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }

      const db = getDb();
      const linkSnap = await db.collection(SHARE_LINKS_COLLECTION).doc(token).get();
      if (!linkSnap.exists) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }
      const link = linkSnap.data() || {};
      if (link.enabled !== true || link.revokedAt) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }
      if (!link.specId) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }

      const specSnap = await db.collection('specs').doc(link.specId).get();
      if (!specSnap.exists) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }
      const specData = specSnap.data() || {};
      // Spec-level revoke wins even if link doc is stale
      if (specData.publicShare && specData.publicShare.enabled === false) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }
      if (specData.publicShare?.token && specData.publicShare.token !== token) {
        return next(createErr('Share link not found', ERROR_CODES.NOT_FOUND, 404));
      }

      const sanitized = sanitizeSpecForPublicShare(specData, specSnap.id);
      log.info({ requestId, specId: specSnap.id }, '[share-routes] Public share served');
      res.json({
        success: true,
        spec: sanitized
      });
    } catch (error) {
      log.error(
        { requestId, error: { message: error.message, stack: error.stack } },
        '[share-routes] GET /api/shared/:token - Error'
      );
      next(createErr('Failed to load shared spec', ERROR_CODES.DATABASE_ERROR, 500, {
        details: error.message
      }));
    }
  });

  return router;
}

const defaultRouter = createShareRouter();

module.exports = defaultRouter;
module.exports.createShareRouter = createShareRouter;
module.exports.generateShareToken = generateShareToken;
module.exports.buildShareUrl = buildShareUrl;
module.exports.sanitizeSpecForPublicShare = sanitizeSpecForPublicShare;
module.exports.stripPrivateKeys = stripPrivateKeys;
module.exports.PRIVATE_SPEC_FIELDS = PRIVATE_SPEC_FIELDS;
module.exports.SHARE_LINKS_COLLECTION = SHARE_LINKS_COLLECTION;
