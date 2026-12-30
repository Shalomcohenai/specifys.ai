'use strict';

/**
 * Sprint 12 Track A — shared journey measurement contract.
 * Track B builds the admin report on this shape; keep fields exact.
 */

const JOURNEY_STEPS = Object.freeze([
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

const TRAFFIC_CLASSES = Object.freeze(['human', 'suspected_bot', 'internal']);

const DEVICES = Object.freeze(['mobile', 'desktop', 'tablet']);

/** Meta keys allowed on journey_events.meta (no free text). */
const META_ALLOWLIST = Object.freeze({
  // shared
  surface: 'string',
  href: 'string',
  source: 'string',
  demoMode: 'boolean',
  persisted: 'boolean',
  mode: 'string',
  preview: 'boolean',
  exampleId: 'string',
  productKey: 'string',
  orderId: 'string',
  kind: 'string',
  wizardPreview: 'boolean',
  price: 'string',
  method: 'string',
  testMode: 'boolean'
});

const SPEC_VIEW_MODES = Object.freeze(['preview', 'example', 'saved', 'share']);

const FEEDBACK_TEXT_MAX = 500;
const FEEDBACK_TEXT_MIN = 1;

const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

function isAllowedJourneyStep(step) {
  return JOURNEY_STEP_SET.has(String(step || '').trim());
}

/**
 * Keep only allowlisted meta keys with primitive boolean/string values.
 * Never accept free-text content fields (idea, spec, feedback, email, tokens).
 * @param {unknown} input
 * @param {string} [step]
 * @returns {Record<string, string|boolean>}
 */
function sanitizeJourneyMeta(input, step) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;

  for (const [key, expected] of Object.entries(META_ALLOWLIST)) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) continue;
    const value = input[key];
    if (value === undefined || value === null) continue;

    if (expected === 'boolean') {
      if (typeof value === 'boolean') out[key] = value;
      continue;
    }

    if (typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, 128);
    if (!trimmed) continue;
    // Never persist email-looking or token-like strings.
    if (/@/.test(trimmed) && /\./.test(trimmed)) continue;
    if (/^(Bearer\s+|eyJ)/i.test(trimmed)) continue;
    out[key] = trimmed;
  }

  if (step === 'spec_viewed' && out.mode && !SPEC_VIEW_MODES.includes(out.mode)) {
    delete out.mode;
  }

  return out;
}

module.exports = {
  JOURNEY_STEPS,
  JOURNEY_STEP_SET,
  TRAFFIC_CLASSES,
  DEVICES,
  META_ALLOWLIST,
  SPEC_VIEW_MODES,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_TEXT_MIN,
  EVENT_ID_PATTERN,
  VISITOR_ID_PATTERN,
  SESSION_ID_PATTERN,
  isAllowedJourneyStep,
  sanitizeJourneyMeta
};
