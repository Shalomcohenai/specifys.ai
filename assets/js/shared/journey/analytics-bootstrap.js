/**
 * Sprint 12 Track A — site analytics bootstrap (GA4 + Vercel Web Analytics + journey visit).
 *
 * Loads the same dual GA4 IDs used across the site:
 *   - G-4YR9LK63MR (confirmed specify-ai / Firebase measurementId)
 *   - G-RWBT69JCM7 (Jekyll google_analytics / historical gtag primary — keep until verified)
 *
 * Internal traffic (opt-in flag, localhost/preview, later server-marked accounts) is
 * NOT sent to GA4 or Vercel Analytics. Journey events still record as trafficClass=internal.
 * navigator.webdriver traffic is also withheld from GA4/Vercel.
 *
 * Consent: there is no CMP today; load behaviour matches the previous unconditional
 * analytics include for non-internal visitors.
 */

import {
  GA4_MEASUREMENT_ID_PRIMARY,
  GA4_MEASUREMENT_ID_SECONDARY
} from './journey-contract.js?v=20261230a';
import {
  syncInternalFlagFromUrl,
  shouldSuppressThirdPartyAnalytics,
  getOrCaptureAttribution,
  claimDedupeOnce,
  maybeHasPersistedSession,
  isBrowserInternal
} from './journey-ids.js?v=20261230a';
import { trackJourneyStep, trackJourneyStepAsync, installJourneyWindowBridge } from './journey-telemetry.js?v=20261230a';

let bootstrapped = false;
let gtagStarted = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Best-effort ID token from Firebase compat / existing page globals.
 * @returns {Promise<string|null>}
 */
export async function defaultGetAuthToken() {
  try {
    const auth =
      (typeof window !== 'undefined' && (window.auth || window.firebase?.auth?.())) || null;
    const user = auth?.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      return (await user.getIdToken()) || null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Wait briefly for a persisted signed-in session so internal accounts can be
 * recognised before GA4 / Vercel load.
 * @param {() => Promise<string|null>|string|null} getter
 * @param {number} timeoutMs
 * @returns {Promise<string|null>}
 */
async function waitForAuthToken(getter, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const token = await getter();
      if (token) return token;
    } catch {
      /* ignore */
    }
    if (!maybeHasPersistedSession() && Date.now() - start > 40) return null;
    await sleep(50);
  }
  return null;
}

/**
 * @param {{
 *   deferGtag?: boolean,
 *   optimizeLcp?: boolean,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   baseUrl?: string,
 *   skipVisit?: boolean
 * }} [options]
 */
export async function bootstrapSiteAnalytics(options = {}) {
  if (bootstrapped) return { skipped: true, reason: 'already_bootstrapped' };
  bootstrapped = true;

  installJourneyWindowBridge();
  syncInternalFlagFromUrl();
  getOrCaptureAttribution();

  const getAuthToken = options.getAuthToken || defaultGetAuthToken;
  let suppress = shouldSuppressThirdPartyAnalytics();

  // Signed-in sessions: classify with the verified token before loading GA/Vercel.
  if (!suppress && maybeHasPersistedSession()) {
    const token = await waitForAuthToken(getAuthToken, 1200);
    if (token && !options.skipVisit) {
      const path =
        typeof window !== 'undefined'
          ? String(window.location.pathname || '/').split('?')[0]
          : '/';
      if (claimDedupeOnce(`visit:${path}`)) {
        await trackJourneyStep('visit', {
          baseUrl: options.baseUrl,
          getAuthToken: async () => token,
          meta: { surface: 'page' },
          skipDedupe: true,
          preferBeacon: false
        });
      }
      suppress = shouldSuppressThirdPartyAnalytics() || isBrowserInternal();
    }
  }

  if (!suppress) {
    loadGtag(options);
    loadVercelInsights();
  }

  if (!options.skipVisit) {
    const path =
      typeof window !== 'undefined'
        ? String(window.location.pathname || '/').split('?')[0]
        : '/';
    if (claimDedupeOnce(`visit:${path}`)) {
      trackJourneyStepAsync('visit', {
        baseUrl: options.baseUrl,
        getAuthToken,
        meta: { surface: 'page' },
        skipDedupe: true
      });
    }
  }

  return { ok: true, suppressThirdParty: suppress };
}

function ensureGtagStub() {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }
}

function configureGtag() {
  ensureGtagStub();
  window.gtag('js', new Date());
  // Load order historically used secondary as the script id; both configs are required.
  window.gtag('config', GA4_MEASUREMENT_ID_SECONDARY, { send_page_view: true });
  window.gtag('config', GA4_MEASUREMENT_ID_PRIMARY, { send_page_view: true });
}

function injectGtagScript() {
  if (gtagStarted || typeof document === 'undefined') return;
  gtagStarted = true;
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID_SECONDARY}`;
  document.head.appendChild(script);
}

/**
 * @param {{ deferGtag?: boolean, optimizeLcp?: boolean }} options
 */
function loadGtag(options = {}) {
  ensureGtagStub();
  configureGtag();

  const defer = Boolean(options.deferGtag) && !options.optimizeLcp;
  if (!defer) {
    injectGtagScript();
    return;
  }

  const start = () => injectGtagScript();
  ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach((evt) => {
    window.addEventListener(evt, start, { once: true, passive: true, capture: true });
  });
  if (window.requestIdleCallback) {
    window.requestIdleCallback(start, { timeout: 3000 });
  } else {
    setTimeout(start, 3000);
  }
}

function loadVercelInsights() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.va =
    window.va ||
    function va() {
      (window.vaq = window.vaq || []).push(arguments);
    };
  if (document.querySelector('script[data-specifys-vercel-insights]')) return;
  const script = document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  script.setAttribute('data-specifys-vercel-insights', '1');
  document.head.appendChild(script);
}

/**
 * Safe helper for pages that already inlined a stub — only starts journey visit.
 */
export function trackPageVisit(options = {}) {
  syncInternalFlagFromUrl();
  getOrCaptureAttribution();
  const path =
    typeof window !== 'undefined'
      ? String(window.location.pathname || '/').split('?')[0]
      : '/';
  if (!claimDedupeOnce(`visit:${path}`)) return;
  trackJourneyStepAsync('visit', {
    baseUrl: options.baseUrl,
    getAuthToken: options.getAuthToken,
    meta: { surface: 'page' },
    skipDedupe: true
  });
}

if (typeof window !== 'undefined') {
  window.__specifysJourneyBootstrap = bootstrapSiteAnalytics;
  window.__specifysTrackPageVisit = trackPageVisit;
}
