/**
 * Sprint 12 Track A — first-party visitor/session ids + first-touch attribution + internal flag.
 */

const VISITOR_KEY = 'specifys_journey_visitor_id';
const SESSION_KEY = 'specifys_journey_session_id';
const ATTR_KEY = 'specifys_journey_attribution';
const INTERNAL_KEY = 'specifys_journey_internal';
const DEDUPE_PREFIX = 'specifys_journey_dedupe:';

function randomId(prefix) {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}${rand}`.slice(0, 64);
}

function storageGet(store, key) {
  try {
    return store?.getItem?.(key) || null;
  } catch {
    return null;
  }
}

function storageSet(store, key, value) {
  try {
    store?.setItem?.(key, value);
  } catch {
    /* ignore quota / private mode */
  }
}

function storageRemove(store, key) {
  try {
    store?.removeItem?.(key);
  } catch {
    /* ignore */
  }
}

/**
 * Persistent random first-party visitor id (localStorage).
 * @returns {string}
 */
export function getOrCreateVisitorId() {
  const store = typeof localStorage !== 'undefined' ? localStorage : null;
  let id = storageGet(store, VISITOR_KEY);
  if (!id || !/^[A-Za-z0-9_-]{8,128}$/.test(id)) {
    id = randomId('v_');
    storageSet(store, VISITOR_KEY, id);
  }
  return id;
}

/**
 * Per-tab session id (sessionStorage).
 * @returns {string}
 */
export function getOrCreateSessionId() {
  const store = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  let id = storageGet(store, SESSION_KEY);
  if (!id || !/^[A-Za-z0-9_-]{8,128}$/.test(id)) {
    id = randomId('s_');
    storageSet(store, SESSION_KEY, id);
  }
  return id;
}

/**
 * Client-generated unique event id for idempotent ingest.
 * @returns {string}
 */
export function createEventId() {
  return randomId('e_');
}

/**
 * Capture first-touch UTM + referrer host; carry across the session (and beyond via localStorage).
 * @param {{ search?: string, referrer?: string, locationHref?: string }} [opts]
 * @returns {{ source: string|null, medium: string|null, campaign: string|null, content: string|null, referrerHost: string|null }}
 */
export function getOrCaptureAttribution(opts = {}) {
  const store = typeof localStorage !== 'undefined' ? localStorage : null;
  const existingRaw = storageGet(store, ATTR_KEY);
  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw);
      if (parsed && typeof parsed === 'object') {
        return {
          source: parsed.source || null,
          medium: parsed.medium || null,
          campaign: parsed.campaign || null,
          content: parsed.content || null,
          referrerHost: parsed.referrerHost || null
        };
      }
    } catch {
      /* fall through and recapture */
    }
  }

  let params;
  try {
    const search =
      opts.search != null
        ? opts.search
        : typeof window !== 'undefined'
          ? window.location.search
          : '';
    params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  } catch {
    params = new URLSearchParams();
  }

  const referrer =
    opts.referrer != null
      ? opts.referrer
      : typeof document !== 'undefined'
        ? document.referrer
        : '';

  let referrerHost = null;
  try {
    if (referrer) referrerHost = new URL(referrer).hostname || null;
  } catch {
    referrerHost = null;
  }

  // Don't treat same-site navigation as external referrer for first touch.
  try {
    const locHost =
      typeof window !== 'undefined' ? window.location.hostname : null;
    if (referrerHost && locHost && referrerHost === locHost) {
      referrerHost = null;
    }
  } catch {
    /* ignore */
  }

  const attribution = {
    source: params.get('utm_source') || null,
    medium: params.get('utm_medium') || null,
    campaign: params.get('utm_campaign') || null,
    content: params.get('utm_content') || null,
    referrerHost
  };

  storageSet(store, ATTR_KEY, JSON.stringify(attribution));
  return attribution;
}

/**
 * Opt-in internal browser flag. ?internal=1 sets, ?internal=0 clears.
 * @param {{ search?: string }} [opts]
 * @returns {boolean}
 */
export function syncInternalFlagFromUrl(opts = {}) {
  try {
    const search =
      opts.search != null
        ? opts.search
        : typeof window !== 'undefined'
          ? window.location.search
          : '';
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const raw = params.get('internal');
    if (raw === '1' || raw === 'true') {
      markBrowserInternal();
      return true;
    }
    if (raw === '0' || raw === 'false' || raw === 'clear') {
      clearBrowserInternal();
      return false;
    }
  } catch {
    /* ignore */
  }
  return isBrowserInternal();
}

export function markBrowserInternal() {
  storageSet(typeof localStorage !== 'undefined' ? localStorage : null, INTERNAL_KEY, '1');
}

export function clearBrowserInternal() {
  storageRemove(typeof localStorage !== 'undefined' ? localStorage : null, INTERNAL_KEY);
}

export function isBrowserInternal() {
  return storageGet(typeof localStorage !== 'undefined' ? localStorage : null, INTERNAL_KEY) === '1';
}

/**
 * Session-scoped dedupe for steps that must not re-fire on reload.
 * @param {string} key
 * @returns {boolean} true if this is the first time (should fire)
 */
export function claimDedupeOnce(key) {
  const store = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  const full = `${DEDUPE_PREFIX}${key}`;
  if (storageGet(store, full)) return false;
  storageSet(store, full, '1');
  return true;
}

/**
 * @returns {'mobile'|'desktop'|'tablet'}
 */
export function detectDevice() {
  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return 'tablet';
    if (/Mobi|Android|iPhone|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return 'mobile';
    }
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    if (w > 0 && w < 768) return 'mobile';
    if (w >= 768 && w < 1024) return 'tablet';
  } catch {
    /* ignore */
  }
  return 'desktop';
}

/**
 * Conservative client automation signals (server makes the final call).
 * @returns {{ webdriver: boolean, headlessHint: boolean, missingLanguage: boolean, zeroScreen: boolean }}
 */
export function collectAutomationSignals() {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const ua = String(nav.userAgent || '');
    return {
      webdriver: isAutomationWebdriver(),
      headlessHint: /HeadlessChrome|PhantomJS/i.test(ua),
      missingLanguage: !nav.language,
      zeroScreen:
        typeof screen !== 'undefined' &&
        Number(screen.width) === 0 &&
        Number(screen.height) === 0
    };
  } catch {
    return {
      webdriver: false,
      headlessHint: false,
      missingLanguage: false,
      zeroScreen: false
    };
  }
}

/**
 * Test-only overrides. Production pages never set this object.
 * Human-path Playwright tests use it to clear webdriver / localhost suppression.
 * @returns {{ webdriver?: boolean, publicHost?: boolean }}
 */
export function journeyTestOverrides() {
  try {
    const raw =
      typeof window !== 'undefined' ? window.__SPECIFYS_JOURNEY_TEST__ : null;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/**
 * True when this browser looks like localhost / preview (client-side internal).
 * @returns {boolean}
 */
export function isInternalHostClient() {
  if (journeyTestOverrides().publicHost === true) return false;
  try {
    const h = String(
      typeof window !== 'undefined' ? window.location.hostname || '' : ''
    ).toLowerCase();
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.test')) return true;
    if (h.endsWith('.vercel.app') || h.endsWith('.now.sh')) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * navigator.webdriver is set by Playwright/Selenium and not by real visitors.
 * @returns {boolean}
 */
export function isAutomationWebdriver() {
  const override = journeyTestOverrides().webdriver;
  if (override === false) return false;
  if (override === true) return true;
  try {
    return Boolean(typeof navigator !== 'undefined' && navigator.webdriver);
  } catch {
    return false;
  }
}

export function shouldSuppressThirdPartyAnalytics() {
  return isBrowserInternal() || isInternalHostClient() || isAutomationWebdriver();
}

/**
 * Firebase persists a signed-in user under keys that start with firebase:authUser.
 * @returns {boolean}
 */
export function maybeHasPersistedSession() {
  try {
    const store = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!store) return false;
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && key.startsWith('firebase:authUser')) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}
