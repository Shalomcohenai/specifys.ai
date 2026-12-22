'use strict';

const { TOKEN_COLLECTION, TOKEN_PREFIX, VALID_SCOPES } = require('./constants');
const {
  nowIso,
  sha256Hex,
  timingSafeEqualHex,
  generateScopedToken,
  validateScopes,
  hasRequiredScopes
} = require('./utils');

/**
 * @param {object} deps
 * @param {FirebaseFirestore.Firestore} deps.db
 */
function createTokensService(deps) {
  if (!deps || !deps.db) {
    throw new Error('createTokensService requires deps.db');
  }
  const db = deps.db;

  function tokensCollection() {
    return db.collection(TOKEN_COLLECTION);
  }

  /**
   * Create a named scoped token. Returns raw token ONCE.
   */
  async function createToken(userId, { name, scopes, expiresInDays, expiresAt } = {}) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      const err = new Error('name is required');
      err.statusCode = 400;
      err.code = 'MISSING_REQUIRED_FIELD';
      throw err;
    }

    const scopeResult = validateScopes(scopes);
    if (!scopeResult.ok) {
      const err = new Error(scopeResult.error);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    let expiresAtIso = null;
    if (expiresAt) {
      const d = new Date(expiresAt);
      if (Number.isNaN(d.getTime())) {
        const err = new Error('expiresAt must be a valid ISO date');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      expiresAtIso = d.toISOString();
    } else if (expiresInDays != null) {
      const days = Number(expiresInDays);
      if (!Number.isFinite(days) || days <= 0 || days > 3650) {
        const err = new Error('expiresInDays must be a positive number ≤ 3650');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      expiresAtIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    const generated = generateScopedToken();
    const createdAt = nowIso();
    const record = {
      userId,
      name: name.trim().slice(0, 120),
      prefix: generated.prefix,
      tokenHash: generated.hash,
      scopes: scopeResult.scopes,
      createdAt,
      expiresAt: expiresAtIso,
      lastUsedAt: null,
      revokedAt: null
    };

    // Store hash only — never the raw token
    await tokensCollection().doc(generated.tokenId).set(record);

    return {
      id: generated.tokenId,
      token: generated.raw,
      name: record.name,
      prefix: record.prefix,
      scopes: record.scopes,
      createdAt,
      expiresAt: expiresAtIso
    };
  }

  /**
   * List tokens for a user (metadata only — never hash or raw).
   */
  async function listTokens(userId) {
    const snap = await tokensCollection().where('userId', '==', userId).get();
    return snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        name: data.name,
        prefix: data.prefix,
        scopes: data.scopes || [],
        createdAt: data.createdAt || null,
        expiresAt: data.expiresAt || null,
        lastUsedAt: data.lastUsedAt || null,
        revokedAt: data.revokedAt || null
      };
    });
  }

  /**
   * Instant revocation. Verifies caller owns the token.
   */
  async function revokeToken(userId, tokenId) {
    const ref = tokensCollection().doc(tokenId);
    const snap = await ref.get();
    if (!snap.exists) {
      const err = new Error('Token not found');
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }
    const data = snap.data() || {};
    if (data.userId !== userId) {
      const err = new Error('Unauthorized');
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }
    if (data.revokedAt) {
      return { id: tokenId, revokedAt: data.revokedAt, alreadyRevoked: true };
    }
    const revokedAt = nowIso();
    await ref.set({ ...data, revokedAt }, { merge: true });
    return { id: tokenId, revokedAt, alreadyRevoked: false };
  }

  /**
   * Verify a raw bearer token. Uses timingSafeEqual on SHA-256 digests.
   * @returns {Promise<{ tokenId: string, userId: string, scopes: string[], record: object }>}
   */
  async function verifyRawToken(rawToken, { requiredScopes } = {}) {
    if (!rawToken || typeof rawToken !== 'string' || !rawToken.startsWith(TOKEN_PREFIX)) {
      const err = new Error('Invalid control-plane token');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      throw err;
    }

    // tokenId is between prefix and next underscore: spfy_cp_<tokenId>_<secret>
    const withoutPrefix = rawToken.slice(TOKEN_PREFIX.length);
    const underscore = withoutPrefix.indexOf('_');
    const tokenId = underscore > 0 ? withoutPrefix.slice(0, underscore) : withoutPrefix;
    if (!tokenId) {
      const err = new Error('Invalid control-plane token');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      throw err;
    }

    const snap = await tokensCollection().doc(tokenId).get();
    if (!snap.exists) {
      const err = new Error('Invalid control-plane token');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      throw err;
    }
    const record = snap.data() || {};
    const presentedHash = sha256Hex(rawToken);
    if (!timingSafeEqualHex(presentedHash, record.tokenHash || '')) {
      const err = new Error('Invalid control-plane token');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      throw err;
    }
    if (record.revokedAt) {
      const err = new Error('Token has been revoked');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      throw err;
    }
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
      const err = new Error('Token has expired');
      err.statusCode = 401;
      err.code = 'TOKEN_EXPIRED';
      throw err;
    }
    if (requiredScopes && !hasRequiredScopes(record.scopes, requiredScopes)) {
      const err = new Error('Insufficient token scopes');
      err.statusCode = 403;
      err.code = 'INSUFFICIENT_PERMISSIONS';
      throw err;
    }

    // Touch lastUsedAt (best-effort)
    try {
      await tokensCollection().doc(tokenId).set(
        { ...record, lastUsedAt: nowIso() },
        { merge: true }
      );
    } catch {
      /* ignore */
    }

    return {
      tokenId,
      userId: record.userId,
      scopes: record.scopes || [],
      record
    };
  }

  return {
    createToken,
    listTokens,
    revokeToken,
    verifyRawToken,
    VALID_SCOPES,
    TOKEN_PREFIX,
    hasRequiredScopes
  };
}

module.exports = {
  createTokensService
};
