/**
 * Spec 2.0 Telemetry — standalone dual-write (Firestore analytics_events + GA4).
 *
 * Compatible with:
 * - Vite ESM browser builds (`import { ... } from '.../spec-v2-telemetry.js'`)
 * - Node unit tests (`node --test`, injectable transport)
 * - Classic consumers via `globalThis.SpecifysSpecV2Telemetry`
 *
 * Fire-and-forget: never throws, never blocks UX, never surfaces unhandled rejections.
 */

export const SPEC_V2_VIEWS = Object.freeze([
  'brief_map',
  'wireframes',
  'architecture',
  'api',
  'requirements',
  'tasks',
  'gtm'
]);

export const SPEC_V2_EVENTS = Object.freeze([
  'spec_v2_opened',
  'spec_v2_view_switched',
  'spec_v2_screen_selected',
  'spec_v2_wireframe_req_clicked',
  'spec_v2_legacy_upgrade_clicked',
  'spec_v2_legacy_upgrade_completed',
  'spec_v2_gtm_addon_requested',
  'spec_v2_sent_to_workspace'
]);

const ANON_STORAGE_KEY = 'specifys_analytics_anon_id';
const VIEW_SET = new Set(SPEC_V2_VIEWS);
const EVENT_SET = new Set(SPEC_V2_EVENTS);

const SENSITIVE_KEY_PATTERN =
  /^(password|passwd|secret|token|api[_-]?key|authorization|auth[_-]?token|access[_-]?token|refresh[_-]?token|private[_-]?key|client[_-]?secret|credential|ssn|credit[_-]?card|card[_-]?number)$/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function uuid() {
  try {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && typeof c.randomUUID === 'function') {
      return c.randomUUID();
    }
  } catch (_) {
    /* fall through */
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readAnonId(storage) {
  try {
    if (storage && typeof storage.getItem === 'function') {
      const existing = storage.getItem(ANON_STORAGE_KEY);
      if (existing && String(existing).trim()) return String(existing);
      const next = uuid();
      try {
        storage.setItem(ANON_STORAGE_KEY, next);
      } catch (_) {
        /* ignore persistence failure */
      }
      return next;
    }
  } catch (_) {
    /* ignore */
  }
  return uuid();
}

/**
 * Strip sensitive / secret fields if accidentally passed in event props.
 * @param {unknown} input
 * @returns {Record<string, unknown>}
 */
export function sanitizeTelemetryProps(input) {
  const out = {};
  if (!isPlainObject(input)) return out;

  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null || typeof value === 'function') continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;

    if (Array.isArray(value)) {
      out[key] = value.map((item) => (isPlainObject(item) ? sanitizeTelemetryProps(item) : item));
      continue;
    }
    if (isPlainObject(value)) {
      out[key] = sanitizeTelemetryProps(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

function resolveApiBase(options) {
  try {
    if (typeof options.apiBaseUrl === 'string' && options.apiBaseUrl.trim()) {
      return options.apiBaseUrl.replace(/\/$/, '');
    }
    const g = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof g.getApiBaseUrl === 'function') {
      const url = g.getApiBaseUrl();
      if (url && String(url).trim()) return String(url).replace(/\/$/, '');
    }
    const fallback = g.API_BASE_URL || g.SPECIFYS_BACKEND_URL || g.BACKEND_URL || '';
    return String(fallback || '').replace(/\/$/, '');
  } catch (_) {
    return '';
  }
}

function sendToGa4(eventName, props, options) {
  try {
    if (typeof options.ga4Dispatch === 'function') {
      options.ga4Dispatch(eventName, props);
      return;
    }
    const g = typeof globalThis !== 'undefined' ? globalThis : {};
    const win = g.window || g;
    if (win.analytics && typeof win.analytics.event === 'function') {
      win.analytics.event(eventName, props);
      return;
    }
    if (typeof win.gtag === 'function') {
      win.gtag('event', eventName, props);
    }
  } catch (_) {
    /* never break the page */
  }
}

async function defaultTransport(url, body, fetchImpl) {
  const fetchFn = fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  if (!fetchFn) return null;
  return fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true
  });
}

/**
 * Validate a Spec 2.0 telemetry event name + optional view enum.
 * @param {string} eventName
 * @param {Record<string, unknown>} [props]
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateSpecV2Event(eventName, props = {}) {
  const errors = [];
  if (!eventName || typeof eventName !== 'string' || !EVENT_SET.has(eventName)) {
    errors.push(`Unknown Spec 2.0 event: ${String(eventName)}`);
  }
  if (eventName === 'spec_v2_view_switched') {
    const view = props && props.view;
    if (!view || typeof view !== 'string' || !VIEW_SET.has(view)) {
      errors.push(
        `Invalid view for spec_v2_view_switched: ${String(view)}. Expected one of: ${SPEC_V2_VIEWS.join('|')}`
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Create a Spec 2.0 telemetry client with injectable dependencies (for tests).
 * @param {{
 *   transport?: (url: string, body: object) => Promise<unknown>,
 *   fetchImpl?: typeof fetch,
 *   storage?: Storage,
 *   apiBaseUrl?: string,
 *   ga4Dispatch?: (name: string, props: object) => void,
 *   getAnonId?: () => string
 * }} [options]
 */
export function createSpecV2Telemetry(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  function getAnonId() {
    try {
      if (typeof opts.getAnonId === 'function') return String(opts.getAnonId());
      const storage =
        opts.storage ||
        (typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null);
      return readAnonId(storage);
    } catch (_) {
      return uuid();
    }
  }

  /**
   * Dual-write a Spec 2.0 event. Always resolves; never throws.
   * @param {string} eventName
   * @param {Record<string, unknown>} [properties]
   * @param {{ entityId?: string, entityType?: string, userId?: string|null }} [trackOptions]
   * @returns {Promise<{ ok: boolean, skipped?: boolean, errors?: string[] }>}
   */
  async function trackEvent(eventName, properties = {}, trackOptions = {}) {
    try {
      const validation = validateSpecV2Event(eventName, properties);
      if (!validation.ok) {
        return { ok: false, skipped: true, errors: validation.errors };
      }

      const anonId = getAnonId();
      const uid = trackOptions.userId !== undefined ? trackOptions.userId : null;
      const props = sanitizeTelemetryProps({
        anon_id: anonId,
        ...(uid ? { uid } : {}),
        ...properties
      });

      const entityId =
        trackOptions.entityId || props.spec_id || props.specId || props.uid || eventName;
      const entityType = trackOptions.entityType || 'spec_v2';

      sendToGa4(eventName, props, opts);

      const base = resolveApiBase(opts);
      if (base) {
        const url = `${base}/api/analytics/event`;
        const payload = {
          type: eventName,
          entityId: String(entityId),
          entityType,
          userId: uid || null,
          anonId,
          metadata: props
        };

        const transport =
          typeof opts.transport === 'function'
            ? opts.transport
            : (endpoint, body) => defaultTransport(endpoint, body, opts.fetchImpl);

        try {
          const result = transport(url, payload);
          if (result && typeof result.then === 'function') {
            result.catch(function () {
              /* fire-and-forget */
            });
          }
        } catch (_) {
          /* swallow transport sync errors */
        }
      }

      return { ok: true };
    } catch (_) {
      return { ok: false, skipped: true, errors: ['telemetry_internal_error'] };
    }
  }

  function wrap(eventName, properties, trackOptions) {
    return trackEvent(eventName, properties, trackOptions).catch(function () {
      return { ok: false, skipped: true, errors: ['telemetry_rejected'] };
    });
  }

  function trackSpecV2Opened(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_opened', properties, trackOptions);
  }

  function trackSpecV2ViewSwitched(view, properties = {}, trackOptions = {}) {
    return wrap('spec_v2_view_switched', { ...properties, view }, trackOptions);
  }

  function trackSpecV2ScreenSelected(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_screen_selected', properties, trackOptions);
  }

  function trackSpecV2WireframeReqClicked(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_wireframe_req_clicked', properties, trackOptions);
  }

  function trackSpecV2LegacyUpgradeClicked(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_legacy_upgrade_clicked', properties, trackOptions);
  }

  function trackSpecV2LegacyUpgradeCompleted(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_legacy_upgrade_completed', properties, trackOptions);
  }

  function trackSpecV2GtmAddonRequested(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_gtm_addon_requested', properties, trackOptions);
  }

  function trackSpecV2SentToWorkspace(properties = {}, trackOptions = {}) {
    return wrap('spec_v2_sent_to_workspace', properties, trackOptions);
  }

  return {
    SPEC_V2_EVENTS,
    SPEC_V2_VIEWS,
    ANON_STORAGE_KEY,
    sanitizeTelemetryProps,
    validateSpecV2Event,
    trackEvent,
    trackSpecV2Opened,
    trackSpecV2ViewSwitched,
    trackSpecV2ScreenSelected,
    trackSpecV2WireframeReqClicked,
    trackSpecV2LegacyUpgradeClicked,
    trackSpecV2LegacyUpgradeCompleted,
    trackSpecV2GtmAddonRequested,
    trackSpecV2SentToWorkspace,
    getAnonId
  };
}

const defaultClient = createSpecV2Telemetry();

export const trackEvent = defaultClient.trackEvent;
export const trackSpecV2Opened = defaultClient.trackSpecV2Opened;
export const trackSpecV2ViewSwitched = defaultClient.trackSpecV2ViewSwitched;
export const trackSpecV2ScreenSelected = defaultClient.trackSpecV2ScreenSelected;
export const trackSpecV2WireframeReqClicked = defaultClient.trackSpecV2WireframeReqClicked;
export const trackSpecV2LegacyUpgradeClicked = defaultClient.trackSpecV2LegacyUpgradeClicked;
export const trackSpecV2LegacyUpgradeCompleted = defaultClient.trackSpecV2LegacyUpgradeCompleted;
export const trackSpecV2GtmAddonRequested = defaultClient.trackSpecV2GtmAddonRequested;
export const trackSpecV2SentToWorkspace = defaultClient.trackSpecV2SentToWorkspace;
export const getAnonId = defaultClient.getAnonId;

const publicApi = Object.freeze({
  SPEC_V2_EVENTS,
  SPEC_V2_VIEWS,
  ANON_STORAGE_KEY,
  createSpecV2Telemetry,
  sanitizeTelemetryProps,
  validateSpecV2Event,
  trackEvent,
  trackSpecV2Opened,
  trackSpecV2ViewSwitched,
  trackSpecV2ScreenSelected,
  trackSpecV2WireframeReqClicked,
  trackSpecV2LegacyUpgradeClicked,
  trackSpecV2LegacyUpgradeCompleted,
  trackSpecV2GtmAddonRequested,
  trackSpecV2SentToWorkspace,
  getAnonId
});

try {
  if (typeof globalThis !== 'undefined') {
    globalThis.SpecifysSpecV2Telemetry = publicApi;
  }
} catch (_) {
  /* ignore */
}

export default publicApi;
