'use strict';

const crypto = require('crypto');
const { TOKEN_PREFIX, VALID_SCOPES } = require('./constants');

function nowIso(date = new Date()) {
  return date.toISOString();
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

/**
 * Timing-safe compare of two SHA-256 hex digests (or raw strings hashed first).
 * @param {string} aHex
 * @param {string} bHex
 * @returns {boolean}
 */
function timingSafeEqualHex(aHex, bHex) {
  if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
  try {
    const a = Buffer.from(aHex, 'hex');
    const b = Buffer.from(bHex, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Content hash for a requirement (title + description + acceptanceCriteria).
 * @param {{ title?: string, description?: string, acceptanceCriteria?: string[] }} req
 */
function requirementContentHash(req) {
  const payload = JSON.stringify({
    title: req?.title ?? '',
    description: req?.description ?? '',
    acceptanceCriteria: Array.isArray(req?.acceptanceCriteria) ? req.acceptanceCriteria : []
  });
  return sha256Hex(payload);
}

/**
 * Generate a raw control-plane token. Format: spfy_cp_<32 bytes hex>
 * @returns {{ raw: string, tokenId: string, prefix: string, hash: string }}
 */
function generateScopedToken() {
  const tokenId = crypto.randomBytes(12).toString('hex');
  const secret = crypto.randomBytes(24).toString('hex');
  const raw = `${TOKEN_PREFIX}${tokenId}_${secret}`;
  const prefix = raw.slice(0, TOKEN_PREFIX.length + 8);
  return {
    raw,
    tokenId,
    prefix,
    hash: sha256Hex(raw)
  };
}

/**
 * @param {unknown} scopes
 * @returns {{ ok: true, scopes: string[] } | { ok: false, error: string }}
 */
function validateScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return { ok: false, error: 'scopes must be a non-empty array' };
  }
  const unique = [...new Set(scopes.map(String))];
  for (const s of unique) {
    if (!VALID_SCOPES.includes(s)) {
      return { ok: false, error: `Invalid scope "${s}". Allowed: ${VALID_SCOPES.join(', ')}` };
    }
  }
  return { ok: true, scopes: unique };
}

/**
 * Check whether token scopes satisfy a required scope list.
 * - Flat array: all scopes required
 * - Nested array (OR groups): at least one scope from the group
 * @param {string[]} tokenScopes
 * @param {string[]|string[][]} required
 */
function hasRequiredScopes(tokenScopes, required) {
  const have = new Set(Array.isArray(tokenScopes) ? tokenScopes : []);
  if (!Array.isArray(required) || required.length === 0) return true;

  // OR group: [['a','b']] means a OR b
  if (Array.isArray(required[0])) {
    return required[0].some((s) => have.has(s));
  }
  return required.every((s) => have.has(s));
}

/**
 * Extract REQ-### and TASK-### references from free text.
 * @param {...string} texts
 * @returns {{ reqIds: string[], taskIds: string[] }}
 */
function extractRefs(...texts) {
  const reqIds = new Set();
  const taskIds = new Set();
  const joined = texts.filter((t) => typeof t === 'string').join('\n');
  for (const m of joined.matchAll(/\bREQ-(\d{1,6})\b/gi)) {
    reqIds.add(`REQ-${String(m[1]).padStart(3, '0')}`);
  }
  for (const m of joined.matchAll(/\bTASK-(\d{1,6})\b/gi)) {
    taskIds.add(`TASK-${String(m[1]).padStart(3, '0')}`);
  }
  return { reqIds: [...reqIds], taskIds: [...taskIds] };
}

/**
 * Normalize requirement id to REQ-NNN form when possible.
 * @param {string|number} id
 * @param {number} index
 */
function normalizeReqId(id, index = 0) {
  const raw = String(id || '').trim();
  const m = raw.match(/REQ-?(\d+)/i);
  if (m) return `REQ-${String(m[1]).padStart(3, '0')}`;
  if (/^\d+$/.test(raw)) return `REQ-${raw.padStart(3, '0')}`;
  return raw || `REQ-${String(index + 1).padStart(3, '0')}`;
}

/**
 * Normalize task id to TASK-NNN form when possible.
 * @param {string|number} id
 * @param {number} index
 */
function normalizeTaskId(id, index = 0) {
  const raw = String(id || '').trim();
  const m = raw.match(/TASK-?(\d+)/i);
  if (m) return `TASK-${String(m[1]).padStart(3, '0')}`;
  if (/^\d+$/.test(raw)) return `TASK-${raw.padStart(3, '0')}`;
  return raw || `TASK-${String(index + 1).padStart(3, '0')}`;
}

function newEntityId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function deepClone(value) {
  return structuredClone(value);
}

module.exports = {
  nowIso,
  sha256Hex,
  sha256Buffer,
  timingSafeEqualHex,
  requirementContentHash,
  generateScopedToken,
  validateScopes,
  hasRequiredScopes,
  extractRefs,
  normalizeReqId,
  normalizeTaskId,
  newEntityId,
  deepClone
};
