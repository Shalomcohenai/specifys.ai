'use strict';

/**
 * Sprint 13 Track A — founder-facing screen names, plainSummary, and realistic wireframes.
 * Screen names describe the real screen (“Book an appointment”), not a feature label.
 * Wireframe labels carry product-specific sample content — never internal type names.
 */

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function slugify(value) {
  return (
    cleanString(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'screen'
  );
}

function clipWords(value, maxLen) {
  const s = cleanString(value);
  if (s.length <= maxLen) return s;
  const head = s.slice(0, maxLen + 1);
  const lastSpace = head.lastIndexOf(' ');
  return lastSpace > 0 ? head.slice(0, lastSpace).replace(/[,:;.-]+$/g, '') : s.slice(0, maxLen);
}

function titleCase(value) {
  return cleanString(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) =>
      i > 0 && /^(a|an|and|the|of|for|to|in|on|with|or|by)$/i.test(w)
        ? w.toLowerCase()
        : w.charAt(0).toUpperCase() + w.slice(1)
    )
    .join(' ');
}

/**
 * Turn a must-have feature label into a real screen name a founder would recognize.
 */
function founderScreenName(feature, domain = 'general', ideaSummary = '') {
  const feat = cleanString(feature);
  if (!feat) return null;
  const lower = feat.toLowerCase();
  const idea = cleanString(ideaSummary).toLowerCase();

  if (/^(home|core flow|onboarding|settings|dashboard|main)$/i.test(feat)) return null;

  if (/user accounts?|accounts?|sign.?in|login|profile|member/i.test(lower)) {
    if (/book|appoint|salon|barber|class|studio/i.test(`${idea} ${domain}`)) {
      return 'Your profile & upcoming bookings';
    }
    return 'Your account';
  }

  if (/book|appoint|calendar|schedul|session|class|shift|walk|lesson|visit/i.test(lower)) {
    if (/salon|barber|hair/i.test(idea)) return 'Book an appointment';
    if (/\b(yoga|pilates|fitness)\b/i.test(idea) || (/\bstudio\b/i.test(idea) && /\bclass/i.test(idea))) {
      return /class/i.test(lower) ? 'Pick a class & book' : 'Book a session';
    }
    if (/clinic|dental|dentist|doctor|patient/i.test(idea)) return 'Book a visit';
    if (/tutor|tutoring|lesson|student/i.test(idea)) return 'Book a lesson';
    if (/volunteer|shift/i.test(idea)) return 'Pick a shift';
    if (/dog|walk|pet/i.test(idea)) return 'Book a walk';
    if (/parking/i.test(idea)) return 'Reserve a spot';
    // Neutral — never force haircut / studio wording onto unrelated ideas.
    return 'Book a time';
  }

  if (/remind|notif/i.test(lower)) {
    if (/client|customer|salon|barber|appoint/i.test(idea)) return 'Client reminder settings';
    return 'Reminder preferences';
  }

  if (/checkout|pay|billing|pass|invoice/i.test(lower)) return 'Checkout & payment';
  if (/admin|owner|roster|manage/i.test(lower)) {
    if (/salon|barber/i.test(idea)) return 'Salon day board';
    if (/dashboard/i.test(lower)) return 'Owner Dashboard';
    return 'Owner workspace';
  }
  if (/search|discover|browse|find/i.test(lower)) return 'Find what you need';
  if (/dashboard|report|analytic|insight/i.test(lower)) return 'Progress at a glance';
  if (/pipeline|deal board|deals/i.test(lower)) return 'Deal pipeline board';
  if (/follow-?up/i.test(lower)) return 'Follow-up reminder inbox';
  if (/habit|check-?in|streak/i.test(lower)) return 'Daily check-in';
  if (/ticket|support|inbox/i.test(lower)) return 'Support inbox';
  if (/cart|order|product/i.test(lower)) return 'Cart & checkout';
  if (/ai|assistant|agent/i.test(lower)) return 'Ask the assistant';

  // Already a concrete screen-like phrase — keep it.
  if (/\b(page|screen|board|inbox|calendar|checkout|console|form|hub|view)\b/i.test(feat)) {
    return clipWords(titleCase(feat), 56);
  }

  // Verb-led feature → imperative screen name.
  if (/^(add|create|send|track|manage|view|browse|pick|set|connect)\b/i.test(feat)) {
    return clipWords(titleCase(feat), 56);
  }

  return clipWords(titleCase(feat), 56);
}

function founderPurpose(screenName, feature, ideaSummary, appName) {
  const name = cleanString(screenName, 'this screen');
  const idea = cleanString(ideaSummary);
  const featureBit = cleanString(feature);

  if (/book an appointment|book a session|pick a class|book a visit|book a lesson|book a time|book a walk|pick a shift|reserve a spot/i.test(name)) {
    return 'Choose a time that works and confirm the booking in one step.';
  }
  if (/profile|account/i.test(name)) {
    return 'See your details and upcoming activity without hunting through menus.';
  }
  if (/reminder/i.test(name)) {
    return 'Decide when clients get nudged so fewer appointments are missed.';
  }
  if (/checkout|payment/i.test(name)) {
    return 'Review what you are buying and pay without leaving the flow.';
  }
  if (/salon day|owner workspace|roster/i.test(name)) {
    return 'Owners see today’s schedule and who still needs a confirmation.';
  }
  if (/deal pipeline/i.test(name)) {
    return 'Move deals across stages and see who owns each one.';
  }
  if (/follow-up/i.test(name)) {
    return 'Act on stale deals and scheduled nudges before they slip.';
  }
  if (/daily check-in/i.test(name)) {
    return 'Log today’s progress in under 30 seconds.';
  }
  if (/support inbox/i.test(name)) {
    return 'Triage open requests and reply with the right context.';
  }
  if (/progress at a glance|dashboard/i.test(name)) {
    return 'See what matters this week without opening a spreadsheet.';
  }
  if (/ask the assistant/i.test(name)) {
    return 'Ask a plain-language question and get a grounded answer.';
  }
  if (featureBit) {
    return clipWords(
      `Finish “${featureBit}” here as part of the everyday ${cleanString(appName, 'product')} journey.`,
      120
    );
  }
  if (idea) {
    return clipWords(`Help someone take the next clear step for: ${idea}`, 120);
  }
  return `Complete the main job on ${name}.`;
}

/**
 * One short everyday-English sentence: what the user does on this screen.
 */
function buildPlainSummary(screenName, purpose, ideaSummary = '') {
  const name = cleanString(screenName);
  const purposeText = cleanString(purpose);
  const idea = cleanString(ideaSummary).toLowerCase();

  if (/book an appointment/i.test(name)) {
    if (/salon|barber|hair/i.test(idea)) {
      return 'The customer picks a time and books a haircut or service.';
    }
    return 'The customer picks a time and confirms the appointment.';
  }
  if (/book a visit/i.test(name)) {
    return 'The patient picks a time and books a clinic visit.';
  }
  if (/book a lesson/i.test(name)) {
    return 'The student picks a time and books a lesson.';
  }
  if (/pick a shift/i.test(name)) {
    return 'The volunteer chooses an open shift and signs up.';
  }
  if (/book a walk/i.test(name)) {
    return 'The pet owner picks a walker and books a walk.';
  }
  if (/reserve a spot/i.test(name)) {
    return 'The driver reserves an open parking spot for a time window.';
  }
  if (/book a time/i.test(name)) {
    return 'The user picks a time and confirms the booking.';
  }
  if (/book a session|pick a class/i.test(name)) {
    return 'The customer chooses a session and confirms their spot.';
  }
  if (/profile|account/i.test(name)) {
    return 'The user opens their account to check details and what is coming up.';
  }
  if (/reminder/i.test(name)) {
    return 'The owner sets when clients get appointment reminders.';
  }
  if (/checkout|payment/i.test(name)) {
    return 'The user reviews the purchase and pays in place.';
  }
  if (/salon day|owner/i.test(name)) {
    return 'The salon owner reviews today’s appointments and open slots.';
  }
  if (/deal pipeline/i.test(name)) {
    return 'The seller moves deals across stages on one board.';
  }
  if (/follow-up/i.test(name)) {
    return 'The seller clears reminders so follow-ups do not slip.';
  }
  if (/daily check-in/i.test(name)) {
    return 'The user logs today’s habit in a few taps.';
  }
  if (/support inbox/i.test(name)) {
    return 'The agent claims a ticket and replies to the customer.';
  }
  if (/assistant/i.test(name)) {
    return 'The user asks a question and gets a plain-language answer.';
  }
  if (/salon|barber|hair/i.test(idea) && /book|appoint/i.test(`${name} ${purposeText}`)) {
    return 'The customer books a salon appointment for a time that works.';
  }
  if (purposeText) {
    const sentence = /[.!?]$/.test(purposeText) ? purposeText : `${purposeText}.`;
    // Prefer "you/they" everyday tone over "Let X users…".
    return clipWords(
      sentence
        .replace(/^Let\s+.+\s+users\s+complete\s+[“"][^”"]+[”"]\s+as part of the core journey\.?$/i, '')
        .replace(/^Let\s+/i, '')
        .trim() || `On this screen, someone ${purposeText.replace(/\.$/, '').toLowerCase()}.`,
      140
    );
  }
  return clipWords(`On “${name}”, the user finishes the main step for this product.`, 140);
}

function primaryActionLabel(screenName, purpose) {
  const text = `${screenName} ${purpose}`;
  if (/book|class|session|schedule|appoint/i.test(text)) return 'Confirm booking';
  if (/checkout|pay|pass|billing/i.test(text)) return 'Pay now';
  if (/pipeline|deal|lead/i.test(text)) return 'Move deal';
  if (/remind|follow-?up/i.test(text)) return 'Save reminders';
  if (/check-?in|habit|streak/i.test(text)) return 'Log today';
  if (/monitor|alert|incident|cron/i.test(text)) return 'Acknowledge alert';
  if (/ticket|support|queue/i.test(text)) return 'Claim ticket';
  if (/order|cart|product/i.test(text)) return 'Place order';
  if (/notif|prefer/i.test(text)) return 'Save preferences';
  if (/account|profile|sign.?in/i.test(text)) return 'Save profile';
  if (/assistant|ask/i.test(text)) return 'Ask';
  return 'Continue';
}

function sampleTableRows(screenName, purpose, ideaSummary = '') {
  const text = `${screenName} ${purpose} ${ideaSummary}`.toLowerCase();
  // Haircut rows only for salon/barber ideas — never for every "appointment".
  if (/salon|barber|haircut|hairstyl/.test(text)) {
    return [
      ['Tue 10:00 · Fade haircut', 'Maya', 'Booked'],
      ['Tue 11:30 · Beard trim', 'Jordan', 'Open']
    ];
  }
  if (/clinic|dental|dentist|patient|visit/.test(text)) {
    return [
      ['Tue 10:00 · Checkup', 'Maya', 'Booked'],
      ['Tue 11:30 · Follow-up', 'Jordan', 'Open']
    ];
  }
  if (/volunteer|shift|nonprofit|non-profit/.test(text)) {
    return [
      ['Sat 09:00 · Intake desk', 'Maya', 'Open'],
      ['Sat 13:00 · Food packing', 'Jordan', 'Full']
    ];
  }
  if (/dog|walk|pet sit/.test(text)) {
    return [
      ['Tue 07:30 · Morning loop', 'Maya', 'Booked'],
      ['Tue 17:00 · Evening walk', 'Jordan', 'Open']
    ];
  }
  if (/tutor|lesson|student/.test(text)) {
    return [
      ['Wed 16:00 · Algebra', 'Casey', 'Booked'],
      ['Thu 17:30 · Essay help', 'Riley', 'Open']
    ];
  }
  if (/appoint|booking|schedule|schedul/.test(text)) {
    return [
      ['Tue 10:00 · Visit', 'Maya', 'Booked'],
      ['Tue 11:30 · Open slot', 'Jordan', 'Open']
    ];
  }
  if (/deal|pipeline|crm|lead|sales/.test(text)) {
    return [
      ['Acme renewal', 'Alex', 'Negotiation'],
      ['Beta pilot', 'Sam', 'Qualified']
    ];
  }
  if (/class|studio|yoga|pass|fitness|session/.test(text)) {
    return [
      ['Sunrise Yoga · 7:00', 'Maya', '3 spots'],
      ['Power Flow · 18:30', 'Jordan', 'Full']
    ];
  }
  if (/habit|streak|check/.test(text)) {
    return [
      ['Morning run', 'You', 'Done'],
      ['Read 20 min', 'You', 'Due']
    ];
  }
  if (/monitor|alert|incident|cron|webhook/.test(text)) {
    return [
      ['api.health', 'Pager', 'OK'],
      ['nightly-job', 'On-call', 'Fail']
    ];
  }
  if (/ticket|support|queue|inbox/.test(text)) {
    return [
      ['Billing glitch', 'Alex', 'Open'],
      ['Login help', 'Sam', 'New']
    ];
  }
  if (/order|cart|product|commerce|shop/.test(text)) {
    return [
      ['Merino Hoodie', 'Alex', 'Shipped'],
      ['Trail Bottle', 'Sam', 'Packed']
    ];
  }
  if (/course|lesson|student|tutor/.test(text)) {
    return [
      ['Intro Algebra', 'Casey', 'Live'],
      ['Essay Clinic', 'Riley', 'Draft']
    ];
  }
  if (/remind/.test(text)) {
    return [
      ['24h before visit', 'SMS', 'On'],
      ['2h before visit', 'WhatsApp', 'On']
    ];
  }
  if (/account|profile/.test(text)) {
    if (/salon|barber|hair/.test(text)) {
      return [
        ['Next visit', 'Tue 10:00', 'Confirmed'],
        ['Preferred stylist', 'Maya', 'Saved']
      ];
    }
    return [
      ['Next step', 'Tue 10:00', 'Confirmed'],
      ['Preferred contact', 'Maya', 'Saved']
    ];
  }
  // Product-specific fallback — never "First item / Alex / Open".
  return [
    ['Today’s next step', 'You', 'Ready'],
    ['Waiting on reply', 'Team', 'Soon']
  ];
}

function listHeading(screenName, purpose, ideaSummary = '') {
  const text = `${screenName} ${purpose} ${ideaSummary}`.toLowerCase();
  if (/salon|barber|haircut/.test(text)) return 'Upcoming appointments';
  if (/clinic|dental|patient/.test(text)) return 'Upcoming visits';
  if (/volunteer|shift/.test(text)) return 'Open shifts';
  if (/dog|walk/.test(text)) return 'Scheduled walks';
  if (/appoint|booking|schedule|schedul/.test(text)) return 'Upcoming bookings';
  if (/\b(class|yoga|session)\b/.test(text)) return 'Classes this week';
  if (/deal|pipeline/.test(text)) return 'Open deals';
  if (/remind/.test(text)) return 'Reminder rules';
  if (/ticket|support/.test(text)) return 'Open requests';
  if (/habit|check-?in/.test(text)) return 'Today’s habits';
  if (/account|profile/.test(text)) return 'Your details';
  if (/order|cart/.test(text)) return 'Your cart';
  return 'What needs attention';
}

/**
 * Build a wireframe with realistic, product-specific labels.
 * Component `type` stays machine-readable; user-visible `label` never echoes type names.
 */
function buildFounderWireframe(screenName, purpose, reqId, extras = {}) {
  const name = cleanString(screenName, 'Screen');
  const why = cleanString(purpose, 'Complete the main step here.');
  const plainSummary = cleanString(extras.plainSummary) || buildPlainSummary(name, why, extras.ideaSummary);
  const slug = slugify(name);
  const cta = primaryActionLabel(name, why);
  const rows = sampleTableRows(name, why, extras.ideaSummary);
  const heading = listHeading(name, why, extras.ideaSummary);
  const reqIds = reqId ? [reqId] : [];

  const components = [
    {
      id: `${slug}-bar`,
      type: 'app-bar',
      label: name,
      requirementIds: reqIds.slice()
    },
    {
      id: `${slug}-summary`,
      type: 'text',
      label: plainSummary,
      requirementIds: reqIds.slice()
    },
    {
      id: `${slug}-body`,
      type: 'card',
      label: clipWords(why, 72),
      requirementIds: reqIds.slice()
    },
    {
      id: `${slug}-primary`,
      type: 'primary-button',
      label: cta,
      requirementIds: reqIds.slice()
    },
    {
      id: `${slug}-list`,
      type: 'table',
      label: heading,
      sampleRows: rows,
      requirementIds: reqIds.slice()
    }
  ];

  return {
    layout: 'app-shell',
    components,
    blocks: components,
    elements: components,
    states: {
      default: { banner: null, rows: rows.length, cta },
      loading: { banner: `Loading ${name}…`, rows: 0, cta: null },
      empty: { banner: `Nothing here yet — ${cta.toLowerCase()} to begin.`, rows: 0, cta },
      error: { banner: `Could not load this screen. Try again.`, rows: 0, cta: 'Try again' }
    }
  };
}

/**
 * Enrich a screen def with founder name, purpose, and plainSummary.
 */
function enrichScreenDef(def, ctx = {}) {
  const feature = cleanString(def?.feature || '');
  const domain = cleanString(ctx.domain, 'general');
  const ideaSummary = cleanString(ctx.ideaSummary);
  const appName = cleanString(ctx.appName, 'This app');

  const name =
    founderScreenName(feature, domain, ideaSummary) ||
    cleanString(def?.name) ||
    'Core journey step';
  const purpose =
    cleanString(def?.purpose) && !/^Let .+ users complete/i.test(def.purpose)
      ? def.purpose
      : founderPurpose(name, feature, ideaSummary, appName);
  const plainSummary = buildPlainSummary(name, purpose, ideaSummary);

  return {
    ...def,
    name: clipWords(name, 56),
    purpose,
    plainSummary,
    feature: feature || def?.feature || null
  };
}

/**
 * Attach plainSummary + refreshed founder wireframes onto generated screens.
 */
function applyFounderScreenCopy(spec, ctx = {}) {
  const ideaSummary = cleanString(ctx.ideaSummary || spec?.overview?.ideaSummary || spec?.brief?.problem);
  const appName = cleanString(ctx.appName || spec?.overview?.appName || spec?.title);
  const screens = Array.isArray(spec?.screens) ? spec.screens : [];

  const nextScreens = screens.map((screen) => {
    const name = cleanString(screen.name, 'Screen');
    const purpose = cleanString(screen.purpose || screen.description, '');
    const plainSummary =
      cleanString(screen.plainSummary) || buildPlainSummary(name, purpose, ideaSummary);
    const reqId =
      (Array.isArray(screen.requirementIds) && screen.requirementIds[0]) ||
      (Array.isArray(screen.linkedReqIds) && screen.linkedReqIds[0]) ||
      null;
    const wireframe = buildFounderWireframe(name, purpose || plainSummary, reqId, {
      plainSummary,
      ideaSummary,
      appName
    });
    return {
      ...screen,
      plainSummary,
      purpose: purpose || plainSummary,
      description: purpose || plainSummary,
      wireframe
    };
  });

  return { ...spec, screens: nextScreens };
}

module.exports = {
  founderScreenName,
  founderPurpose,
  buildPlainSummary,
  buildFounderWireframe,
  enrichScreenDef,
  applyFounderScreenCopy,
  primaryActionLabel,
  sampleTableRows,
  listHeading
};
