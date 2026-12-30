/**
 * Sprint 12 follow-up — mirror selected journey steps to GA4 conversions.
 * Fire-and-forget; never throws; never blocks the product.
 */

import {
  GA4_MEASUREMENT_ID_PRIMARY,
  GA4_CONVERSION_PARAM_ALLOWLIST,
  isGa4ConversionStep
} from './journey-contract.js?v=20261230a';
import { shouldSuppressThirdPartyAnalytics } from './journey-ids.js?v=20261230a';

const GA4_PARAM_SET = new Set(GA4_CONVERSION_PARAM_ALLOWLIST);

/**
 * Ensure the same dataLayer + gtag queue bootstrap uses, so events are not
 * lost if the gtag.js script has not finished loading yet.
 */
export function ensureGtagQueue() {
  if (typeof window === 'undefined') return null;
  try {
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
      window.gtag = function gtag() {
        window.dataLayer.push(arguments);
      };
    }
    return window.gtag;
  } catch {
    return null;
  }
}

/**
 * Build GA4 params from already-sanitised journey meta + device.
 * @param {Record<string, unknown>|null|undefined} meta
 * @param {string|null|undefined} device
 * @returns {Record<string, string|boolean>}
 */
export function buildGa4ConversionParams(meta, device) {
  const out = {};
  if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
    for (const key of GA4_CONVERSION_PARAM_ALLOWLIST) {
      if (key === 'device') continue;
      if (!Object.prototype.hasOwnProperty.call(meta, key)) continue;
      const value = meta[key];
      if (value === undefined || value === null) continue;
      if (typeof value === 'boolean') {
        out[key] = value;
        continue;
      }
      if (typeof value === 'string' && value.trim()) {
        out[key] = value.trim().slice(0, 128);
      }
    }
  }
  if (device != null && String(device).trim() && GA4_PARAM_SET.has('device')) {
    out.device = String(device).trim().slice(0, 32);
  }
  return out;
}

/**
 * Mirror a journey conversion step to GA4 (G-4YR9LK63MR) once per journey fire.
 * Skipped when third-party analytics are suppressed (internal / preview / webdriver).
 *
 * @param {string} step
 * @param {{
 *   meta?: Record<string, unknown>|null,
 *   device?: string|null,
 *   gtagImpl?: (...args: unknown[]) => void
 * }} [options]
 * @returns {{ ok: boolean, skipped?: boolean, reason?: string }}
 */
export function mirrorJourneyConversionToGa4(step, options = {}) {
  try {
    const name = String(step || '').trim();
    if (!isGa4ConversionStep(name)) {
      return { ok: false, skipped: true, reason: 'not_conversion' };
    }
    if (shouldSuppressThirdPartyAnalytics()) {
      return { ok: false, skipped: true, reason: 'suppressed' };
    }

    const params = buildGa4ConversionParams(options.meta, options.device);
    params.send_to = GA4_MEASUREMENT_ID_PRIMARY;

    const gtag =
      typeof options.gtagImpl === 'function' ? options.gtagImpl : ensureGtagQueue();
    if (typeof gtag !== 'function') {
      return { ok: false, skipped: true, reason: 'no_gtag' };
    }

    gtag('event', name, params);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
