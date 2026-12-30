/**
 * Sprint 12 Track B — Journey report constants.
 * Data contract aligns with Track A journey_events / spec_feedback.
 */

const TIMEZONE = 'Asia/Jerusalem';

const TRAFFIC_CLASSES = Object.freeze(['human', 'suspected_bot', 'internal']);

const MAIN_PATH_STEPS = Object.freeze([
  'visit',
  'wizard_started',
  'spec_generated',
  'signup_completed',
  'payment_completed'
]);

/** Optional product usage — not ordered on the main path. */
const PRODUCT_USAGE_STEPS = Object.freeze([
  'workspace_opened',
  'brief_opened',
  'agents_md_copied',
  'ask_ai_used',
  'pro_cta_clicked'
]);

const ALL_KNOWN_STEPS = Object.freeze([
  ...MAIN_PATH_STEPS,
  'spec_viewed',
  ...PRODUCT_USAGE_STEPS,
  'checkout_started',
  'feedback_submitted'
]);

/** Initial 14-day goals, counted from the first day of measurement data. */
const INITIAL_GOALS = Object.freeze({
  windowDays: 14,
  label: 'initial',
  targets: Object.freeze({
    visitors: 100,
    wizard_starts: 20,
    generated_specs: 10,
    signups: 3
  })
});

const SMALL_SAMPLE_THRESHOLD = 20;

const MAX_EVENTS = 15000;
const MAX_FEEDBACK = 100;

const COLLECTIONS = Object.freeze({
  journeyEvents: 'journey_events',
  specFeedback: 'spec_feedback'
});

/**
 * Out-of-order policy (main path):
 * - Step counts are unique visitors (visitorId) who recorded that step at least once
 *   in the selected range. Order is not required — a visitor who records
 *   wizard_started without a visit still counts toward wizard_started.
 * - Conversion rate from step N-1 → N is min(100%, count(N) / count(N-1)).
 * - Drop-off count is max(0, count(N-1) - count(N)); rates never exceed 100%.
 */
const METHODOLOGY = Object.freeze({
  uniqueness: 'visitorId',
  outOfOrder:
    'Step counts are independent unique visitor sets. Later steps may exceed earlier ones when events arrive out of order; conversion rates are capped at 100% and drop-off never goes negative.',
  mainPath: MAIN_PATH_STEPS.slice(),
  productUsage: PRODUCT_USAGE_STEPS.slice(),
  defaultTrafficClass: 'human',
  timezone: TIMEZONE
});

module.exports = {
  TIMEZONE,
  TRAFFIC_CLASSES,
  MAIN_PATH_STEPS,
  PRODUCT_USAGE_STEPS,
  ALL_KNOWN_STEPS,
  INITIAL_GOALS,
  SMALL_SAMPLE_THRESHOLD,
  MAX_EVENTS,
  MAX_FEEDBACK,
  COLLECTIONS,
  METHODOLOGY
};
