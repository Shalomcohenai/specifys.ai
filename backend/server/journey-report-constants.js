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
 * Person resolution + main-path cohort policy:
 * - Join visitorIds that share a verified uid (signup / signed-in events carry both).
 * - payment_completed from webhooks uses visitorId srv_<orderId>; it joins via uid
 *   and inherits that person's first-touch source, device and traffic class.
 * - If a uid is known as internal, its payment is internal.
 * - A payment that cannot be linked is "unlinked" — never counted as a new visitor.
 * - Main path cohort: a person counts at step N only if they also did every earlier
 *   main-path step in the range (arrival order does not matter). Rates are ≤100%
 *   by construction. "total" beside each step counts everyone who reached that step
 *   any way (including direct signup).
 */
const METHODOLOGY = Object.freeze({
  uniqueness: 'person',
  personResolution:
    'VisitorIds that share a verified uid are one person. Webhook payments (srv_* visitorId) join via uid and inherit first-touch source/device/trafficClass; unlinkable payments are unlinked, not new visitors. Internal uid ⇒ internal payment.',
  cohort:
    'Main-path cohort requires all earlier steps in-range (order irrelevant). total is anyone who reached the step any way. Rates = cohort(N)/cohort(N-1) with no cap.',
  mainPath: MAIN_PATH_STEPS.slice(),
  productUsage: PRODUCT_USAGE_STEPS.slice(),
  defaultTrafficClass: 'human',
  timezone: TIMEZONE
});

/** One plain Hebrew sentence for the report UI (cohort vs total + person link). */
const METHODOLOGY_HE =
  'במסלול הראשי מוצג מספר האנשים שעברו את כל השלבים עד כאן (קבוצה), ולצידו סך כל מי שהגיעו לשלב הזה בכל דרך; אנשים מחוברים לפי חשבון מחובר (uid), ותשלום שלא ניתן לשייך מסומן כלא-מקושר ולא כמבקר חדש.';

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
  METHODOLOGY,
  METHODOLOGY_HE
};
