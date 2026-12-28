'use strict';

/**
 * Sprint 8 Wave 1 — privacy-safe activation funnel telemetry.
 * Writes to Firestore `funnel_events` when available; no-ops offline/test.
 */

const FUNNEL_EVENT_ALLOWLIST = Object.freeze([
  'landing_cta_clicked',
  'wizard_started',
  'wizard_completed',
  'spec_generated',
  'quick_add_used',
  'ask_ai_used',
  'ide_sync_copied',
  'pro_upgrade_clicked',
  'example_switched',
  // Sprint 11 — frontend funnel-telemetry.js / spec-brief.js events
  'brief_opened',
  'workspace_opened',
  'agents_md_copied',
  'pro_cta_clicked'
]);

const FUNNEL_EVENT_SET = new Set(FUNNEL_EVENT_ALLOWLIST);

const SENSITIVE_KEY_PATTERN =
  /^(password|passwd|secret|token|api[_-]?key|authorization|auth[_-]?token|access[_-]?token|refresh[_-]?token|private[_-]?key|client[_-]?secret|credential|email|e[_-]?mail|phone|ssn|credit[_-]?card|card[_-]?number)$/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * Strip PII / secrets from meta payloads.
 * @param {unknown} input
 * @returns {Record<string, unknown>}
 */
function sanitizeMeta(input) {
  const out = {};
  if (!isPlainObject(input)) return out;

  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null || typeof value === 'function') continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;

    if (Array.isArray(value)) {
      out[key] = value.map((item) => (isPlainObject(item) ? sanitizeMeta(item) : item));
      continue;
    }
    if (isPlainObject(value)) {
      out[key] = sanitizeMeta(value);
      continue;
    }
    // Never persist email-looking strings even under odd keys.
    if (typeof value === 'string' && /@/.test(value) && /\./.test(value)) continue;
    out[key] = value;
  }
  return out;
}

function isAllowedFunnelEvent(event) {
  return FUNNEL_EVENT_SET.has(String(event || '').trim());
}

/**
 * Persist a funnel event. Never throws for offline/db failures — returns ok flags.
 *
 * @param {object} payload
 * @param {{ event: string, sessionId?: string, specId?: string, meta?: object, userId?: string|null }} payload
 * @param {{ db?: object|null }} [deps]
 * @returns {Promise<{ ok: true, stored: boolean, event: string }>}
 */
async function recordFunnelEvent(payload, deps = {}) {
  const event = String(payload?.event || '').trim();
  if (!isAllowedFunnelEvent(event)) {
    const err = new Error(
      `Unsupported funnel event. Allowed: ${FUNNEL_EVENT_ALLOWLIST.join(', ')}`
    );
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const record = {
    event,
    sessionId: payload.sessionId ? String(payload.sessionId).slice(0, 128) : null,
    specId: payload.specId ? String(payload.specId).slice(0, 128) : null,
    userId: payload.userId ? String(payload.userId).slice(0, 128) : null,
    meta: sanitizeMeta(payload.meta),
    createdAt: nowIso(),
    source: 'activation-funnel'
  };

  const db = deps.db;
  if (!db || typeof db.collection !== 'function') {
    return { ok: true, stored: false, event };
  }

  try {
    await db.collection('funnel_events').add(record);
    return { ok: true, stored: true, event };
  } catch (_err) {
    // Graceful no-op in test/offline mode or transient Firestore errors.
    return { ok: true, stored: false, event };
  }
}

module.exports = {
  FUNNEL_EVENT_ALLOWLIST,
  isAllowedFunnelEvent,
  sanitizeMeta,
  recordFunnelEvent
};
