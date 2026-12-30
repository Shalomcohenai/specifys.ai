/**
 * Sprint 12 Track A — fire-and-forget journey measurement client.
 * POSTs to /api/v2/telemetry/journey. Never blocks UI; swallows all errors.
 * Does not dual-write to legacy funnel/analytics trackers.
 */

import { isAllowedJourneyStep, sanitizeJourneyMeta } from './journey-contract.js?v=20261230a';
import {
  getOrCreateVisitorId,
  getOrCreateSessionId,
  createEventId,
  getOrCaptureAttribution,
  syncInternalFlagFromUrl,
  isBrowserInternal,
  isInternalHostClient,
  markBrowserInternal,
  detectDevice,
  collectAutomationSignals,
  claimDedupeOnce
} from './journey-ids.js?v=20261230a';
import { mirrorJourneyConversionToGa4 } from './journey-ga4.js?v=20261230a';

const RENDER_API_DEFAULT = 'https://specifys-ai-backend.onrender.com';

/**
 * @param {string|null|undefined} explicit
 * @returns {string}
 */
export function resolveJourneyApiBase(explicit) {
  if (explicit != null && String(explicit).trim() !== '') {
    return String(explicit).replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const fromConfig = window.API_CONFIG?.baseUrl;
    const fromFn =
      typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : null;
    const fromWin = window.API_BASE_URL || window.BACKEND_URL || window.SPECIFYS_BACKEND_URL;
    const resolved = fromConfig || fromFn || fromWin;
    if (resolved) return String(resolved).replace(/\/$/, '');
  }
  return RENDER_API_DEFAULT;
}

/**
 * @param {string} url
 * @param {string} payload
 * @param {{ sendBeaconImpl?: (url: string, data: Blob) => boolean }} [options]
 * @returns {boolean}
 */
export function trySendBeacon(url, payload, options = {}) {
  try {
    const sendBeacon =
      options.sendBeaconImpl ||
      (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
        ? navigator.sendBeacon.bind(navigator)
        : null);
    if (!sendBeacon) return false;
    const blob = new Blob([payload], { type: 'application/json' });
    return Boolean(sendBeacon(url, blob));
  } catch {
    return false;
  }
}

function pagePathOnly() {
  try {
    return String(window.location.pathname || '/').split('?')[0].split('#')[0] || '/';
  } catch {
    return '/';
  }
}

function pageHostOnly() {
  try {
    return String(window.location.hostname || '');
  } catch {
    return '';
  }
}

/**
 * Apply markInternal from server so internal accounts stick on the browser.
 * @param {{ markInternal?: boolean }|null|undefined} result
 */
export function applyServerInternalMark(result) {
  if (result?.markInternal) markBrowserInternal();
}

/**
 * Fire-and-forget journey step. Returns a settled promise; never throws.
 *
 * @param {string} step
 * @param {{
 *   eventId?: string,
 *   meta?: Record<string, unknown>,
 *   dedupeKey?: string|null,
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   sendBeaconImpl?: (url: string, data: Blob) => boolean,
 *   preferBeacon?: boolean,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   page?: string,
 *   device?: string,
 *   skipDedupe?: boolean,
 *   gtagImpl?: (...args: unknown[]) => void
 * }} [options]
 * @returns {Promise<{ ok: boolean, skipped?: boolean, status?: number, transport?: string, markInternal?: boolean }>}
 */
export async function trackJourneyStep(step, options = {}) {
  const name = String(step || '').trim();
  if (!isAllowedJourneyStep(name)) {
    return { ok: false, skipped: true };
  }
  // Clients must never emit payment_completed.
  if (name === 'payment_completed') {
    return { ok: false, skipped: true };
  }

  syncInternalFlagFromUrl();

  if (options.dedupeKey && !options.skipDedupe) {
    if (!claimDedupeOnce(`${name}:${options.dedupeKey}`)) {
      return { ok: false, skipped: true };
    }
  }

  const attribution = getOrCaptureAttribution();
  const eventId = options.eventId || createEventId();
  const body = {
    eventId,
    step: name,
    visitorId: getOrCreateVisitorId(),
    sessionId: getOrCreateSessionId(),
    clientAt: new Date().toISOString(),
    page: options.page || pagePathOnly(),
    device: options.device || detectDevice(),
    clientInternal: isBrowserInternal() || isInternalHostClient(),
    pageHost: pageHostOnly(),
    automationSignals: collectAutomationSignals(),
    source: attribution.source,
    medium: attribution.medium,
    campaign: attribution.campaign,
    content: attribution.content,
    referrerHost: attribution.referrerHost,
    meta: sanitizeJourneyMeta(options.meta, name)
  };

  // GA4 conversions share journey dedupe: only fire when this step actually sends.
  mirrorJourneyConversionToGa4(name, {
    meta: body.meta,
    device: body.device,
    gtagImpl: options.gtagImpl
  });

  const payload = JSON.stringify(body);
  const baseUrl = resolveJourneyApiBase(options.baseUrl);
  const url = `${baseUrl}/api/v2/telemetry/journey`;

  try {
    let authHeader = null;
    if (typeof options.getAuthToken === 'function') {
      try {
        const token = await options.getAuthToken();
        if (token) authHeader = `Bearer ${token}`;
      } catch {
        /* unauthenticated is fine */
      }
    }

    const preferBeacon = options.preferBeacon !== false;
    if (preferBeacon && !authHeader) {
      const beaconOk = trySendBeacon(url, payload, {
        sendBeaconImpl: options.sendBeaconImpl
      });
      if (beaconOk) return { ok: true, status: 202, transport: 'beacon' };
    }

    const fetchImpl =
      options.fetchImpl ||
      (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!fetchImpl) {
      const beaconOk = trySendBeacon(url, payload, {
        sendBeaconImpl: options.sendBeaconImpl
      });
      return beaconOk
        ? { ok: true, status: 202, transport: 'beacon' }
        : { ok: false, skipped: true };
    }

    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;

    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: payload,
      keepalive: true
    });

    let parsed = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    applyServerInternalMark(parsed);

    return {
      ok: Boolean(res?.ok || res?.status === 202),
      status: res?.status,
      transport: 'fetch',
      markInternal: Boolean(parsed?.markInternal)
    };
  } catch {
    return { ok: false };
  }
}

/**
 * @param {string} step
 * @param {Parameters<typeof trackJourneyStep>[1]} [options]
 */
export function trackJourneyStepAsync(step, options = {}) {
  try {
    const p = trackJourneyStep(step, options);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* never throw */
  }
}

/**
 * Pro CTA — journey layer fires pro_cta_clicked only (no legacy twin).
 * @param {{
 *   surface?: string,
 *   href?: string,
 *   baseUrl?: string,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   fetchImpl?: typeof fetch,
 *   sendBeaconImpl?: (url: string, data: Blob) => boolean
 * }} [meta]
 */
export function trackProCtaJourney(meta = {}) {
  trackJourneyStepAsync('pro_cta_clicked', {
    baseUrl: meta.baseUrl,
    meta: {
      surface: meta.surface || 'unknown',
      href: meta.href || '/pages/pricing.html',
      price: '$1.99/mo'
    },
    getAuthToken: meta.getAuthToken,
    fetchImpl: meta.fetchImpl,
    sendBeaconImpl: meta.sendBeaconImpl,
    preferBeacon: meta.preferBeacon
  });
}

/** Window bridge for classic (non-module) pages such as auth.html / pricing.js. */
export function installJourneyWindowBridge() {
  if (typeof window === 'undefined') return;
  window.specifysJourney = window.specifysJourney || {};
  window.specifysJourney.trackStep = trackJourneyStepAsync;
  window.specifysJourney.trackProCta = trackProCtaJourney;
  window.specifysJourney.submitFeedback = submitSpecFeedback;
}

/**
 * Submit spec feedback (plain text). Never throws.
 *
 * @param {{
 *   text: string,
 *   specMode?: string,
 *   feedbackId?: string,
 *   baseUrl?: string,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   fetchImpl?: typeof fetch
 * }} options
 */
export async function submitSpecFeedback(options = {}) {
  const text = String(options.text || '').trim().replace(/[<>]/g, '');
  if (!text) return { ok: false, skipped: true };

  syncInternalFlagFromUrl();
  const feedbackId = options.feedbackId || createEventId();
  const body = {
    feedbackId,
    visitorId: getOrCreateVisitorId(),
    text: text.slice(0, 500),
    specMode: options.specMode || 'saved',
    clientInternal: isBrowserInternal() || isInternalHostClient(),
    pageHost: pageHostOnly(),
    automationSignals: collectAutomationSignals()
  };

  const baseUrl = resolveJourneyApiBase(options.baseUrl);
  const url = `${baseUrl}/api/v2/telemetry/feedback`;

  try {
    let authHeader = null;
    if (typeof options.getAuthToken === 'function') {
      try {
        const token = await options.getAuthToken();
        if (token) authHeader = `Bearer ${token}`;
      } catch {
        /* ignore */
      }
    }

    const fetchImpl =
      options.fetchImpl ||
      (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!fetchImpl) return { ok: false, skipped: true };

    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;

    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      keepalive: true
    });
    let parsed = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    applyServerInternalMark(parsed);
    if (res?.ok || res?.status === 202) {
      trackJourneyStepAsync('feedback_submitted', {
        baseUrl: options.baseUrl,
        meta: { mode: options.specMode || 'saved', surface: 'spec-viewer' },
        getAuthToken: options.getAuthToken,
        fetchImpl: options.fetchImpl
      });
    }
    return {
      ok: Boolean(res?.ok || res?.status === 202),
      status: res?.status,
      markInternal: Boolean(parsed?.markInternal)
    };
  } catch {
    return { ok: false };
  }
}
