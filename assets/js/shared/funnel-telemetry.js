/**
 * Sprint 8 + Sprint 11 — fire-and-forget activation funnel telemetry.
 * POSTs to /api/v2/telemetry/funnel via sendBeacon or keepalive fetch.
 * Never blocks UI; swallows all errors.
 */

export const FUNNEL_EVENTS = Object.freeze([
  'wizard_started',
  'wizard_completed',
  'spec_generated',
  'quick_add_used',
  'ask_ai_used',
  'example_switched',
  'pro_upgrade_clicked',
  'pro_cta_clicked',
  'workspace_opened',
  'agents_md_copied',
  'brief_opened'
]);

const FUNNEL_EVENT_SET = new Set(FUNNEL_EVENTS);
const SESSION_KEY = 'specifys_funnel_session_id';
const RENDER_API_DEFAULT = 'https://specifys-ai-backend.onrender.com';

/**
 * @param {string|null|undefined} explicit
 * @returns {string}
 */
export function resolveFunnelApiBase(explicit) {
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
 * Stable anonymous session id for funnel attribution (sessionStorage).
 * @returns {string}
 */
export function getOrCreateFunnelSessionId() {
  try {
    const store =
      typeof sessionStorage !== 'undefined'
        ? sessionStorage
        : typeof globalThis !== 'undefined' && globalThis.sessionStorage
          ? globalThis.sessionStorage
          : null;
    if (!store) {
      return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    let id = store.getItem(SESSION_KEY);
    if (!id) {
      id = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      store.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * @param {string} event
 * @returns {boolean}
 */
export function isAllowedFunnelEvent(event) {
  return FUNNEL_EVENT_SET.has(String(event || '').trim());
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

/**
 * Events still waiting on an auth token. Resolving a token can take seconds, so a
 * click that navigates away would otherwise unload the page before anything is sent.
 * @type {Set<() => void>}
 */
const awaitingToken = new Set();
let unloadFlushBound = false;

function bindUnloadFlush() {
  if (unloadFlushBound || typeof globalThis.addEventListener !== 'function') return;
  unloadFlushBound = true;
  globalThis.addEventListener('pagehide', () => {
    for (const flush of [...awaitingToken]) flush();
  });
}

/**
 * Fire-and-forget funnel event. Returns a settled promise; never throws.
 *
 * Unauthenticated events go through navigator.sendBeacon. Authenticated events use
 * fetch with keepalive: true, because beacons cannot carry an Authorization header.
 * If the page unloads before the token resolves, the event is sent as an anonymous
 * beacon instead of being lost.
 *
 * @param {string} event
 * @param {{
 *   sessionId?: string,
 *   specId?: string|null,
 *   meta?: Record<string, unknown>,
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   sendBeaconImpl?: (url: string, data: Blob) => boolean,
 *   preferBeacon?: boolean,
 *   getAuthToken?: () => Promise<string|null>|string|null
 * }} [options]
 * @returns {Promise<{ ok: boolean, skipped?: boolean, status?: number, transport?: string }>}
 */
export async function trackFunnelEvent(event, options = {}) {
  const name = String(event || '').trim();
  if (!isAllowedFunnelEvent(name)) {
    return { ok: false, skipped: true };
  }

  const sessionId = options.sessionId || getOrCreateFunnelSessionId();
  const body = {
    event: name,
    sessionId,
    specId: options.specId ? String(options.specId).slice(0, 128) : undefined,
    meta: options.meta && typeof options.meta === 'object' ? options.meta : undefined
  };
  const payload = JSON.stringify(body);
  const baseUrl = resolveFunnelApiBase(options.baseUrl);
  const url = `${baseUrl}/api/v2/telemetry/funnel`;

  try {
    let authHeader = null;
    if (typeof options.getAuthToken === 'function') {
      let flushed = false;
      const flush = () => {
        awaitingToken.delete(flush);
        flushed = trySendBeacon(url, payload, { sendBeaconImpl: options.sendBeaconImpl });
      };
      bindUnloadFlush();
      awaitingToken.add(flush);
      try {
        const token = await options.getAuthToken();
        if (token) authHeader = `Bearer ${token}`;
      } catch {
        /* unauthenticated is fine */
      } finally {
        awaitingToken.delete(flush);
      }
      if (flushed) return { ok: true, status: 202, transport: 'beacon' };
    }

    const preferBeacon = options.preferBeacon !== false;
    // Prefer beacon for unauthenticated events so navigations don't abort them.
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
      // Last-chance beacon even if auth was present / preferBeacon false.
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
    return {
      ok: Boolean(res?.ok || res?.status === 202),
      status: res?.status,
      transport: 'fetch'
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Convenience: schedule without awaiting (non-blocking).
 * @param {string} event
 * @param {Parameters<typeof trackFunnelEvent>[1]} [options]
 */
export function trackFunnelEventAsync(event, options = {}) {
  try {
    const p = trackFunnelEvent(event, options);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* never throw */
  }
}

/**
 * Track a Pro CTA click. Fires `pro_cta_clicked` and legacy `pro_upgrade_clicked`
 * so older funnel dashboards still receive the signal.
 * @param {{
 *   surface?: string,
 *   href?: string,
 *   specId?: string|null,
 *   baseUrl?: string,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   fetchImpl?: typeof fetch,
 *   sendBeaconImpl?: (url: string, data: Blob) => boolean,
 *   preferBeacon?: boolean
 * }} [meta]
 */
export function trackProCtaClicked(meta = {}) {
  const shared = {
    baseUrl: meta.baseUrl,
    specId: meta.specId || undefined,
    meta: {
      surface: meta.surface || 'unknown',
      href: meta.href || '/pages/pricing.html',
      price: '$1.99/mo'
    },
    getAuthToken: meta.getAuthToken,
    fetchImpl: meta.fetchImpl,
    sendBeaconImpl: meta.sendBeaconImpl,
    preferBeacon: meta.preferBeacon
  };
  trackFunnelEventAsync('pro_cta_clicked', shared);
  trackFunnelEventAsync('pro_upgrade_clicked', shared);
}
