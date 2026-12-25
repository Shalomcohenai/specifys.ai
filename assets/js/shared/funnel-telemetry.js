/**
 * Sprint 8 — fire-and-forget activation funnel telemetry.
 * POSTs to /api/v2/telemetry/funnel. Never blocks UI; swallows all errors.
 */

export const FUNNEL_EVENTS = Object.freeze([
  'wizard_started',
  'wizard_completed',
  'spec_generated',
  'quick_add_used',
  'ask_ai_used',
  'example_switched',
  'pro_upgrade_clicked'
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
 * Fire-and-forget funnel event. Returns a settled promise; never throws.
 *
 * @param {string} event
 * @param {{
 *   sessionId?: string,
 *   specId?: string|null,
 *   meta?: Record<string, unknown>,
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   getAuthToken?: () => Promise<string|null>|string|null
 * }} [options]
 * @returns {Promise<{ ok: boolean, skipped?: boolean, status?: number }>}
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

  try {
    const fetchImpl =
      options.fetchImpl ||
      (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!fetchImpl) return { ok: false, skipped: true };

    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (typeof options.getAuthToken === 'function') {
      try {
        const token = await options.getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* unauthenticated is fine */
      }
    }

    const baseUrl = resolveFunnelApiBase(options.baseUrl);
    const res = await fetchImpl(`${baseUrl}/api/v2/telemetry/funnel`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      keepalive: true
    });
    return { ok: Boolean(res?.ok || res?.status === 202), status: res?.status };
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
