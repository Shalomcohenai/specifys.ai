/**
 * Sprint 12 Track A — client copy of the journey measurement contract.
 * Keep in sync with backend/server/journey/journey-contract.js.
 */

export const JOURNEY_STEPS = Object.freeze([
  'visit',
  'wizard_started',
  'spec_generated',
  'spec_viewed',
  'signup_completed',
  'workspace_opened',
  'agents_md_copied',
  'brief_opened',
  'ask_ai_used',
  'pro_cta_clicked',
  'checkout_started',
  'payment_completed',
  'feedback_submitted'
]);

const JOURNEY_STEP_SET = new Set(JOURNEY_STEPS);

export const SPEC_VIEW_MODES = Object.freeze(['preview', 'example', 'saved', 'share']);

export const META_ALLOWLIST = Object.freeze([
  'surface',
  'href',
  'source',
  'demoMode',
  'persisted',
  'mode',
  'preview',
  'exampleId',
  'productKey',
  'orderId',
  'kind',
  'wizardPreview',
  'price',
  'method',
  'testMode'
]);

export const FEEDBACK_TEXT_MAX = 500;

/** Confirmed specify-ai Firebase / GA4 property. */
export const GA4_MEASUREMENT_ID_PRIMARY = 'G-4YR9LK63MR';

/**
 * Second GA4 ID from Jekyll `_config.yml` google_analytics and historical gtag load.
 * Kept until ownership is confirmed or rejected in GA Admin — do not silently drop.
 */
export const GA4_MEASUREMENT_ID_SECONDARY = 'G-RWBT69JCM7';

/**
 * Journey steps mirrored once to GA4 (specify-ai) when third-party analytics are allowed.
 * payment_completed stays server-only and is intentionally omitted.
 */
export const GA4_CONVERSION_STEPS = Object.freeze([
  'wizard_started',
  'spec_generated',
  'signup_completed',
  'checkout_started'
]);

const GA4_CONVERSION_STEP_SET = new Set(GA4_CONVERSION_STEPS);

/** GA4 event params only — never idea text, names, email, uid, or visitorId. */
export const GA4_CONVERSION_PARAM_ALLOWLIST = Object.freeze([
  'mode',
  'persisted',
  'method',
  'productKey',
  'device'
]);

export function isAllowedJourneyStep(step) {
  return JOURNEY_STEP_SET.has(String(step || '').trim());
}

export function isGa4ConversionStep(step) {
  return GA4_CONVERSION_STEP_SET.has(String(step || '').trim());
}

/**
 * @param {unknown} input
 * @param {string} [step]
 * @returns {Record<string, string|boolean>}
 */
export function sanitizeJourneyMeta(input, step) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  const allow = new Set(META_ALLOWLIST);

  for (const [key, value] of Object.entries(input)) {
    if (!allow.has(key) || value === undefined || value === null) continue;
    if (typeof value === 'boolean') {
      out[key] = value;
      continue;
    }
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, 128);
    if (!trimmed) continue;
    if (/@/.test(trimmed) && /\./.test(trimmed)) continue;
    if (/^(Bearer\s+|eyJ)/i.test(trimmed)) continue;
    out[key] = trimmed;
  }

  if (step === 'spec_viewed' && out.mode && !SPEC_VIEW_MODES.includes(out.mode)) {
    delete out.mode;
  }
  return out;
}
