'use strict';

/**
 * Sprint 12 Track A — journey_events + spec_feedback persistence.
 * Admin SDK writes only. Never throws for offline/db failures on optional paths.
 */

const {
  isAllowedJourneyStep,
  sanitizeJourneyMeta,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_TEXT_MIN,
  EVENT_ID_PATTERN,
  VISITOR_ID_PATTERN,
  SESSION_ID_PATTERN,
  DEVICES
} = require('./journey-contract');
const { classifyTraffic, isInternalEmail } = require('./traffic-classify');

const JOURNEY_COLLECTION = 'journey_events';
const FEEDBACK_COLLECTION = 'spec_feedback';
const DEVICE_SET = new Set(DEVICES);

function createValidationError(message, details) {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = 'VALIDATION_ERROR';
  if (details !== undefined) err.details = details;
  return err;
}

/**
 * @param {unknown} value
 * @param {RegExp} pattern
 * @param {string} label
 * @returns {string}
 */
function requireId(value, pattern, label) {
  const id = String(value || '').trim();
  if (!pattern.test(id)) {
    throw createValidationError(`Invalid ${label}`);
  }
  return id;
}

/**
 * Path only — strip origin/query/hash.
 * @param {unknown} page
 * @returns {string}
 */
function sanitizePage(page) {
  let raw = String(page || '/').trim() || '/';
  try {
    if (/^https?:\/\//i.test(raw)) {
      raw = new URL(raw).pathname || '/';
    }
  } catch {
    raw = '/';
  }
  raw = raw.split('?')[0].split('#')[0] || '/';
  if (!raw.startsWith('/')) raw = `/${raw}`;
  return raw.slice(0, 256);
}

/**
 * @param {unknown} device
 * @returns {'mobile'|'desktop'|'tablet'}
 */
function sanitizeDevice(device) {
  const d = String(device || '').trim().toLowerCase();
  return DEVICE_SET.has(d) ? d : 'desktop';
}

/**
 * First-touch attribution fields — strings only, capped.
 * @param {Record<string, unknown>} input
 * @returns {Record<string, string|null>}
 */
function sanitizeAttribution(input = {}) {
  const pick = (key) => {
    const v = input[key];
    if (v == null) return null;
    const s = String(v).trim().slice(0, 128);
    if (!s) return null;
    if (/@/.test(s) && /\./.test(s)) return null;
    return s;
  };
  return {
    source: pick('source'),
    medium: pick('medium'),
    campaign: pick('campaign'),
    content: pick('content'),
    referrerHost: pick('referrerHost')
  };
}

/**
 * Country from trusted edge headers only — never store raw IP.
 * @param {import('express').Request|null|undefined} req
 * @returns {string|null}
 */
function countryFromHeaders(req) {
  if (!req || typeof req.get !== 'function') return null;
  const raw =
    req.get('x-vercel-ip-country') ||
    req.get('cf-ipcountry') ||
    req.get('x-country-code') ||
    '';
  const code = String(raw).trim().toUpperCase();
  if (!code || code === 'XX' || code === 'T1') return null;
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return code;
}

/**
 * Persist one journey event. Idempotent on eventId (doc id).
 *
 * @param {object} payload
 * @param {{
 *   db?: object|null,
 *   req?: object|null,
 *   serverTimestamp?: () => unknown,
 *   now?: () => Date
 * }} [deps]
 */
async function recordJourneyEvent(payload, deps = {}) {
  const step = String(payload?.step || '').trim();
  if (!isAllowedJourneyStep(step)) {
    throw createValidationError(
      `Unsupported journey step. Allowed steps only.`,
      { step }
    );
  }

  // payment_completed is server-only — clients must not emit it.
  if (step === 'payment_completed' && !payload?.__serverPayment) {
    throw createValidationError('payment_completed is server-only');
  }

  const eventId = requireId(payload.eventId, EVENT_ID_PATTERN, 'eventId');
  const visitorId = requireId(payload.visitorId, VISITOR_ID_PATTERN, 'visitorId');
  const sessionId = requireId(payload.sessionId, SESSION_ID_PATTERN, 'sessionId');

  const uid =
    payload.uid && typeof payload.uid === 'string' && payload.uid.trim()
      ? String(payload.uid).trim().slice(0, 128)
      : null;

  const email =
    payload.email && typeof payload.email === 'string' ? payload.email : null;

  const classification = classifyTraffic({
    clientInternal: Boolean(payload.clientInternal),
    email,
    host: payload.host || deps.req?.headers?.host,
    pageHost: payload.pageHost,
    userAgent: payload.userAgent || deps.req?.get?.('user-agent'),
    automationSignals: payload.automationSignals,
    lemonTestMode: Boolean(payload.lemonTestMode)
  });

  const attribution = sanitizeAttribution(payload);
  const meta = sanitizeJourneyMeta(payload.meta, step);

  const nowFn = deps.now || (() => new Date());
  const clientAtRaw = payload.clientAt ? new Date(payload.clientAt) : null;
  const clientAt =
    clientAtRaw && !Number.isNaN(clientAtRaw.getTime())
      ? clientAtRaw.toISOString()
      : nowFn().toISOString();

  const record = {
    eventId,
    step,
    occurredAt: deps.serverTimestamp
      ? deps.serverTimestamp()
      : nowFn().toISOString(),
    clientAt,
    visitorId,
    sessionId,
    uid,
    trafficClass: classification.trafficClass,
    classReason: classification.classReason,
    page: sanitizePage(payload.page),
    device: sanitizeDevice(payload.device),
    country: payload.country !== undefined ? payload.country : countryFromHeaders(deps.req),
    source: attribution.source,
    medium: attribution.medium,
    campaign: attribution.campaign,
    content: attribution.content,
    referrerHost: attribution.referrerHost,
    meta
  };

  // Never persist raw IP or email on the event document.
  const markInternalBrowser =
    classification.trafficClass === 'internal' && isInternalEmail(email);

  const db = deps.db;
  if (!db || typeof db.collection !== 'function') {
    return {
      ok: true,
      stored: false,
      duplicate: false,
      eventId,
      trafficClass: classification.trafficClass,
      markInternal: markInternalBrowser
    };
  }

  try {
    const ref = db.collection(JOURNEY_COLLECTION).doc(eventId);
    if (typeof ref.create === 'function') {
      try {
        await ref.create(record);
        return {
          ok: true,
          stored: true,
          duplicate: false,
          eventId,
          trafficClass: classification.trafficClass,
          markInternal: markInternalBrowser
        };
      } catch (err) {
        // Already exists — idempotent success.
        const code = err?.code;
        const msg = String(err?.message || '');
        if (code === 6 || code === 'already-exists' || /already exists/i.test(msg)) {
          return {
            ok: true,
            stored: false,
            duplicate: true,
            eventId,
            trafficClass: classification.trafficClass,
            markInternal: markInternalBrowser
          };
        }
        return {
          ok: true,
          stored: false,
          duplicate: false,
          eventId,
          trafficClass: classification.trafficClass,
          markInternal: markInternalBrowser
        };
      }
    }

    const existing = await ref.get();
    if (existing.exists) {
      return {
        ok: true,
        stored: false,
        duplicate: true,
        eventId,
        trafficClass: classification.trafficClass,
        markInternal: markInternalBrowser
      };
    }
    await ref.set(record);
    return {
      ok: true,
      stored: true,
      duplicate: false,
      eventId,
      trafficClass: classification.trafficClass,
      markInternal: markInternalBrowser
    };
  } catch {
    return {
      ok: true,
      stored: false,
      duplicate: false,
      eventId,
      trafficClass: classification.trafficClass,
      markInternal: markInternalBrowser
    };
  }
}

/**
 * Store spec feedback. Text is stored as plain string — never rendered as HTML by this layer.
 *
 * @param {object} payload
 * @param {{ db?: object|null, serverTimestamp?: () => unknown, now?: () => Date, req?: object }} [deps]
 */
async function recordSpecFeedback(payload, deps = {}) {
  const feedbackId = requireId(payload.feedbackId, EVENT_ID_PATTERN, 'feedbackId');
  const visitorId = requireId(payload.visitorId, VISITOR_ID_PATTERN, 'visitorId');

  let text = String(payload.text || '').trim();
  if (text.length < FEEDBACK_TEXT_MIN) {
    throw createValidationError('Feedback text is required');
  }
  if (text.length > FEEDBACK_TEXT_MAX) {
    text = text.slice(0, FEEDBACK_TEXT_MAX);
  }
  // Strip angle brackets so stored text is never usable as HTML injection if mishandled.
  text = text.replace(/[<>]/g, '');

  const uid =
    payload.uid && typeof payload.uid === 'string' && payload.uid.trim()
      ? String(payload.uid).trim().slice(0, 128)
      : null;
  const email =
    payload.email && typeof payload.email === 'string' ? payload.email : null;

  const classification = classifyTraffic({
    clientInternal: Boolean(payload.clientInternal),
    email,
    host: payload.host || deps.req?.headers?.host,
    pageHost: payload.pageHost,
    userAgent: payload.userAgent || deps.req?.get?.('user-agent'),
    automationSignals: payload.automationSignals
  });

  const specModeRaw = String(payload.specMode || '').trim().toLowerCase();
  const specMode = ['preview', 'example', 'saved', 'share'].includes(specModeRaw)
    ? specModeRaw
    : 'saved';

  const nowFn = deps.now || (() => new Date());
  const record = {
    feedbackId,
    occurredAt: deps.serverTimestamp
      ? deps.serverTimestamp()
      : nowFn().toISOString(),
    visitorId,
    uid,
    trafficClass: classification.trafficClass,
    text,
    specMode
  };

  const markInternal = classification.trafficClass === 'internal' && isInternalEmail(email);

  const db = deps.db;
  if (!db || typeof db.collection !== 'function') {
    return {
      ok: true,
      stored: false,
      duplicate: false,
      feedbackId,
      trafficClass: classification.trafficClass,
      markInternal
    };
  }

  try {
    const ref = db.collection(FEEDBACK_COLLECTION).doc(feedbackId);
    if (typeof ref.create === 'function') {
      try {
        await ref.create(record);
        return {
          ok: true,
          stored: true,
          duplicate: false,
          feedbackId,
          trafficClass: classification.trafficClass,
          markInternal
        };
      } catch (err) {
        const code = err?.code;
        const msg = String(err?.message || '');
        if (code === 6 || code === 'already-exists' || /already exists/i.test(msg)) {
          return {
            ok: true,
            stored: false,
            duplicate: true,
            feedbackId,
            trafficClass: classification.trafficClass,
            markInternal
          };
        }
        return {
          ok: true,
          stored: false,
          duplicate: false,
          feedbackId,
          trafficClass: classification.trafficClass,
          markInternal
        };
      }
    }
    const existing = await ref.get();
    if (existing.exists) {
      return {
        ok: true,
        stored: false,
        duplicate: true,
        feedbackId,
        trafficClass: classification.trafficClass,
        markInternal
      };
    }
    await ref.set(record);
    return {
      ok: true,
      stored: true,
      duplicate: false,
      feedbackId,
      trafficClass: classification.trafficClass,
      markInternal
    };
  } catch {
    return {
      ok: true,
      stored: false,
      duplicate: false,
      feedbackId,
      trafficClass: classification.trafficClass,
      markInternal
    };
  }
}

/**
 * Server-only payment_completed from a verified Lemon Squeezy webhook.
 * Idempotent on order id. Test mode → trafficClass internal.
 *
 * @param {{
 *   orderId: string,
 *   uid?: string|null,
 *   visitorId?: string|null,
 *   sessionId?: string|null,
 *   testMode?: boolean,
 *   productKey?: string|null,
 *   device?: string,
 *   page?: string
 * }} payload
 * @param {{ db?: object|null, serverTimestamp?: () => unknown, now?: () => Date }} [deps]
 */
async function recordPaymentCompleted(payload, deps = {}) {
  const orderId = String(payload?.orderId || '').trim();
  if (!orderId) {
    throw createValidationError('orderId is required');
  }

  const safeOrder = orderId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'unknown';
  const eventId = `pay_${safeOrder}`;
  const visitorId =
    payload.visitorId && VISITOR_ID_PATTERN.test(payload.visitorId)
      ? payload.visitorId
      : `srv_${safeOrder}`.slice(0, 128);
  const sessionId =
    payload.sessionId && SESSION_ID_PATTERN.test(payload.sessionId)
      ? payload.sessionId
      : `srv_${safeOrder}`.slice(0, 128);

  return recordJourneyEvent(
    {
      eventId,
      step: 'payment_completed',
      visitorId,
      sessionId,
      uid: payload.uid || null,
      clientAt: (deps.now || (() => new Date()))().toISOString(),
      page: payload.page || '/pages/pricing.html',
      device: payload.device || 'desktop',
      lemonTestMode: Boolean(payload.testMode),
      meta: {
        orderId: orderId.slice(0, 128),
        productKey: payload.productKey ? String(payload.productKey).slice(0, 128) : undefined,
        testMode: Boolean(payload.testMode)
      },
      __serverPayment: true
    },
    deps
  );
}

module.exports = {
  JOURNEY_COLLECTION,
  FEEDBACK_COLLECTION,
  recordJourneyEvent,
  recordSpecFeedback,
  recordPaymentCompleted,
  countryFromHeaders,
  sanitizePage,
  sanitizeDevice,
  sanitizeAttribution
};
