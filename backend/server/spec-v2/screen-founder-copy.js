'use strict';

/**
 * Sprint 13 — founder-facing screen names, plainSummary, and realistic wireframes.
 * Industry-specific copy requires the *idea* to match on whole words — never the
 * screen name alone (so "Owner overview" does not become a salon sentence).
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

function ideaHas(idea, pattern) {
  return pattern.test(cleanString(idea).toLowerCase());
}

/**
 * Turn a must-have feature label into a real screen name a founder would recognize.
 */
function founderScreenName(feature, domain = 'general', ideaSummary = '') {
  const feat = cleanString(feature);
  if (!feat) return null;
  const lower = feat.toLowerCase();
  const idea = cleanString(ideaSummary).toLowerCase();

  if (/^(home|core flow|onboarding|settings|dashboard|main|primary workflow)$/i.test(feat)) {
    return null;
  }

  if (/user accounts?|accounts?|sign.?in|login|profile|member/i.test(lower)) {
    return 'Your account';
  }

  if (/book|appoint|calendar|schedul|session|class|shift|walk|lesson|visit|reserv/i.test(lower)) {
    if (ideaHas(idea, /\b(salon|barbershops?|barber|haircut|hairstyl)/)) return 'Book an appointment';
    if (ideaHas(idea, /\b(yoga|pilates|fitness)\b/) || (ideaHas(idea, /\bstudio\b/) && ideaHas(idea, /\bclass/))) {
      return /class/i.test(lower) ? 'Pick a class & book' : 'Book a session';
    }
    if (ideaHas(idea, /\b(clinic|dental|dentist|doctor|patient)\b/)) return 'Book a visit';
    if (ideaHas(idea, /\b(tutor|tutoring|lesson|student)\b/)) return 'Book a lesson';
    if (ideaHas(idea, /\b(volunteer|shift)\b/)) return 'Pick a shift';
    if (ideaHas(idea, /\b(dog|walk|pet)\b/)) return 'Book a walk';
    if (ideaHas(idea, /\b(parking|spot|lot)\b/)) return 'Reserve a spot';
    if (ideaHas(idea, /\b(guest|wedding|rsvp)\b/)) return 'Manage guest list';
    if (ideaHas(idea, /\b(repair|job|workshop|spare)\b/)) return 'Track a repair job';
    return 'Book a time';
  }

  if (/remind|notif/i.test(lower)) {
    return 'Reminder preferences';
  }

  if (/checkout|pay|billing|pass|invoice/i.test(lower)) return 'Checkout & payment';
  if (/admin|owner|roster|manage/i.test(lower)) return 'Owner workspace';
  if (/search|discover|browse|find/i.test(lower)) return 'Find what you need';
  if (/dashboard|report|analytic|insight/i.test(lower)) return 'Progress at a glance';
  if (/pipeline|deal board|deals/i.test(lower)) return 'Deal pipeline board';
  if (/follow-?up/i.test(lower)) return 'Follow-up reminder inbox';
  if (/habit|check-?in|streak/i.test(lower)) return 'Daily check-in';
  if (/ticket|support|inbox/i.test(lower)) return 'Support inbox';
  if (/cart|order|product/i.test(lower)) return 'Cart & checkout';
  if (/ai|assistant|agent/i.test(lower)) return 'Ask the assistant';

  if (/\b(page|screen|board|inbox|calendar|checkout|console|form|hub|view)\b/i.test(feat)) {
    return clipWords(titleCase(feat), 56);
  }

  if (/^(add|create|send|track|manage|view|browse|pick|set|connect|share|reserve)\b/i.test(feat)) {
    return clipWords(titleCase(feat), 56);
  }

  return clipWords(titleCase(feat), 56);
}

function founderPurpose(screenName, feature, ideaSummary, appName) {
  const name = cleanString(screenName, 'this screen');
  const idea = cleanString(ideaSummary);
  const featureBit = cleanString(feature);

  if (/book an appointment|book a session|pick a class|book a visit|book a lesson|book a time|book a walk|pick a shift|reserve a spot|manage guest list|track a repair job/i.test(name)) {
    return 'Choose what matters next and confirm it in one step.';
  }
  if (/profile|account/i.test(name)) {
    return 'See your details and upcoming activity without hunting through menus.';
  }
  if (/reminder/i.test(name)) {
    if (ideaHas(idea, /\b(remind|notif|alert)\b/)) {
      return 'Decide when people get nudged so fewer things are missed.';
    }
    return idea
      ? clipWords(`Choose reminder timing for: ${idea}`, 120)
      : 'Choose when reminders should go out.';
  }
  if (/checkout|payment/i.test(name)) {
    return 'Review what you are buying and pay without leaving the flow.';
  }
  // Industry owner copy only when the idea itself is a salon/barber.
  if (/salon day|owner workspace|roster|owner overview|owner board/i.test(name)) {
    if (ideaHas(idea, /\b(salon|barbershops?|barber|haircut)/)) {
      return 'Owners see today’s schedule and who still needs a confirmation.';
    }
    return 'See today’s activity and what still needs a decision.';
  }
  if (/deal pipeline/i.test(name) && ideaHas(idea, /\b(deal|pipeline|crm|sales)\b/)) {
    return 'Move deals across stages and see who owns each one.';
  }
  if (/follow-up/i.test(name)) {
    return 'Act on open items and scheduled nudges before they slip.';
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
    return clipWords(`Use this screen to finish “${featureBit}”.`, 120);
  }
  if (idea) {
    return clipWords(`Help someone take the next clear step for: ${idea}`, 120);
  }
  return `Complete the main job on ${name}.`;
}

/**
 * One short everyday-English sentence: what the user does on this screen.
 * Industry sentences require whole-word matches on the idea — never name alone.
 */
function buildPlainSummary(screenName, purpose, ideaSummary = '') {
  const name = cleanString(screenName);
  const purposeText = cleanString(purpose);
  const idea = cleanString(ideaSummary);

  if (/book an appointment/i.test(name) && ideaHas(idea, /\b(salon|barbershops?|barber|haircut|hairstyl)/)) {
    return 'The customer picks a time and books a haircut or service.';
  }
  if (/book an appointment|book a time/i.test(name)) {
    return 'The user picks a time and confirms the booking.';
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
  if (/manage guest list/i.test(name)) {
    return 'The host updates guests and tracks RSVPs in one place.';
  }
  if (/track a repair job/i.test(name)) {
    return 'The workshop owner updates a repair job and spare parts used.';
  }
  if (/book a session|pick a class/i.test(name)) {
    return 'The customer chooses a session and confirms their spot.';
  }
  if (/profile|account/i.test(name)) {
    return 'The user opens their account to check details and what is coming up.';
  }
  if (/reminder/i.test(name)) {
    if (ideaHas(idea, /\b(remind|notif|alert)\b/)) {
      return 'The user sets when reminders should go out.';
    }
    // Do not invent appointment-reminder salon copy from the screen name alone.
    if (purposeText && !/^complete the main job on /i.test(purposeText)) {
      const sentence = /[.!?]$/.test(purposeText) ? purposeText : `${purposeText}.`;
      return clipWords(sentence, 140);
    }
    return idea
      ? clipWords(`The user chooses reminder timing for: ${idea}.`, 140)
      : 'The user chooses when reminders should go out.';
  }
  if (/checkout|payment/i.test(name)) {
    return 'The user reviews the purchase and pays in place.';
  }
  // "Owner" / "salon day" in the screen name alone must NOT force salon copy.
  if (/salon day/i.test(name) && ideaHas(idea, /\b(salon|barbershops?|barber|haircut)/)) {
    return 'The salon owner reviews today’s appointments and open slots.';
  }
  if (/owner/i.test(name)) {
    return 'The owner reviews today’s activity and open items.';
  }
  if (/deal pipeline/i.test(name) && ideaHas(idea, /\b(deal|pipeline|crm|sales)\b/)) {
    return 'The seller moves deals across stages on one board.';
  }
  if (/follow-up/i.test(name)) {
    return 'The user clears reminders so follow-ups do not slip.';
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
  if (ideaHas(idea, /\b(salon|barbershops?|barber|haircut|hairstyl)/) && /book|appoint/i.test(`${name} ${purposeText}`)) {
    return 'The customer books a salon appointment for a time that works.';
  }
  if (purposeText) {
    const sentence = /[.!?]$/.test(purposeText) ? purposeText : `${purposeText}.`;
    return clipWords(
      sentence
        .replace(/^Let\s+.+\s+users\s+complete\s+[“"][^”"]+[”"]\s+as part of the core journey\.?$/i, '')
        .replace(/^Let\s+/i, '')
        .replace(/^Finish\s+[“"][^”"]+[”"]\s+here as part of the everyday .+$/i, '')
        .trim() || `On this screen, someone ${purposeText.replace(/\.$/, '').toLowerCase()}.`,
      140
    );
  }
  if (idea) {
    return clipWords(`On this screen, the user takes the next step for: ${idea}.`, 140);
  }
  return clipWords(`On “${name}”, the user finishes the main step for this product.`, 140);
}

function primaryActionLabel(screenName, purpose) {
  const text = `${screenName} ${purpose}`;
  if (/book|class|session|schedule|appoint|shift|walk|visit|reserv/i.test(text)) return 'Confirm';
  if (/checkout|pay|pass|billing/i.test(text)) return 'Pay now';
  if (/pipeline|deal|lead/i.test(text)) return 'Move deal';
  if (/remind|follow-?up/i.test(text)) return 'Save reminders';
  if (/check-?in|habit|streak/i.test(text)) return 'Log today';
  if (/monitor|alert|incident|cron/i.test(text)) return 'Acknowledge alert';
  if (/ticket|support|queue/i.test(text)) return 'Claim ticket';
  if (/order|cart|product/i.test(text)) return 'Place order';
  if (/guest|rsvp/i.test(text)) return 'Save guest';
  if (/repair|job|parts/i.test(text)) return 'Update job';
  if (/notif|prefer/i.test(text)) return 'Save preferences';
  if (/account|profile|sign.?in/i.test(text)) return 'Save profile';
  if (/assistant|ask/i.test(text)) return 'Ask';
  return 'Continue';
}

function sampleTableRows(screenName, purpose, ideaSummary = '') {
  const idea = cleanString(ideaSummary).toLowerCase();
  const text = `${screenName} ${purpose}`.toLowerCase();

  // Industry rows require the idea to match — not bare "appoint" in a screen name.
  if (ideaHas(idea, /\b(salon|barbershops?|barber|haircut|hairstyl)/)) {
    return [
      ['Tue 10:00 · Fade haircut', 'Maya', 'Booked'],
      ['Tue 11:30 · Beard trim', 'Jordan', 'Open']
    ];
  }
  if (ideaHas(idea, /\b(clinic|dental|dentist|patient)\b/)) {
    return [
      ['Tue 10:00 · Checkup', 'Maya', 'Booked'],
      ['Tue 11:30 · Follow-up', 'Jordan', 'Open']
    ];
  }
  if (ideaHas(idea, /\b(volunteer|nonprofit|non-profit)\b/) || (ideaHas(idea, /\bshift\b/) && ideaHas(idea, /\bvolunteer/))) {
    return [
      ['Sat 09:00 · Intake desk', 'Maya', 'Open'],
      ['Sat 13:00 · Food packing', 'Jordan', 'Full']
    ];
  }
  if (ideaHas(idea, /\b(dog|pet)\b/) && ideaHas(idea, /\bwalk/)) {
    return [
      ['Tue 07:30 · Morning loop', 'Maya', 'Booked'],
      ['Tue 17:00 · Evening walk', 'Jordan', 'Open']
    ];
  }
  if (ideaHas(idea, /\b(tutor|lesson|student)\b/)) {
    return [
      ['Wed 16:00 · Algebra', 'Casey', 'Booked'],
      ['Thu 17:30 · Essay help', 'Riley', 'Open']
    ];
  }
  if (ideaHas(idea, /\b(wedding|guest|rsvp)\b/)) {
    return [
      ['Alex Chen', 'Yes', 'Table 4'],
      ['Sam Rivera', 'Pending', '—']
    ];
  }
  if (ideaHas(idea, /\b(parking|spot|lot)\b/)) {
    return [
      ['Lot A · Spot 12', '2h', 'Open'],
      ['Lot B · Spot 3', '4h', 'Held']
    ];
  }
  if (ideaHas(idea, /\b(repair|workshop|spare|parts?)\b/)) {
    return [
      ['Bike #402 · Brake job', 'Maya', 'In progress'],
      ['Scooter #18 · Belt', 'Jordan', 'Waiting parts']
    ];
  }
  if (ideaHas(idea, /\b(deal|pipeline|crm|sales)\b/)) {
    return [
      ['Acme renewal', 'Alex', 'Negotiation'],
      ['Beta pilot', 'Sam', 'Qualified']
    ];
  }
  if (
    ideaHas(idea, /\b(yoga|pilates|fitness)\b/) ||
    (ideaHas(idea, /\bstudio\b/) && ideaHas(idea, /\bclass/)) ||
    /\byoga\b/i.test(`${screenName} ${purpose}`)
  ) {
    return [
      ['Sunrise Yoga · 7:00', 'Maya', '3 spots'],
      ['Power Flow · 18:30', 'Jordan', 'Full']
    ];
  }
  if (ideaHas(idea, /\b(habit|streak)\b/)) {
    return [
      ['Morning run', 'You', 'Done'],
      ['Read 20 min', 'You', 'Due']
    ];
  }
  if (ideaHas(idea, /\b(monitor|alert|incident|cron|webhook)\b/)) {
    return [
      ['api.health', 'Pager', 'OK'],
      ['nightly-job', 'On-call', 'Fail']
    ];
  }
  if (ideaHas(idea, /\b(ticket|support|helpdesk)\b/)) {
    return [
      ['Billing glitch', 'Alex', 'Open'],
      ['Login help', 'Sam', 'New']
    ];
  }
  if (ideaHas(idea, /\b(order|cart|ecommerce|shop)\b/) && !ideaHas(idea, /\bworkshop\b/) && !ideaHas(idea, /\bbarbershop\b/)) {
    return [
      ['Merino Hoodie', 'Alex', 'Shipped'],
      ['Trail Bottle', 'Sam', 'Packed']
    ];
  }
  if (/remind/i.test(text) && ideaHas(idea, /\b(remind|notif|alert)\b/)) {
    return [
      ['24h before', 'SMS', 'On'],
      ['2h before', 'Email', 'On']
    ];
  }
  if (/account|profile/i.test(text)) {
    return [
      ['Next step', 'Tue 10:00', 'Confirmed'],
      ['Preferred contact', 'Maya', 'Saved']
    ];
  }
  // Neutral product-agnostic rows — never "First item".
  return [
    ['Today’s next step', 'You', 'Ready'],
    ['Waiting on reply', 'Team', 'Soon']
  ];
}

function listHeading(screenName, purpose, ideaSummary = '') {
  const idea = cleanString(ideaSummary).toLowerCase();
  const text = `${screenName} ${purpose}`.toLowerCase();
  if (ideaHas(idea, /\b(salon|barbershops?|barber|haircut)/)) return 'Upcoming appointments';
  if (ideaHas(idea, /\b(clinic|dental|patient)\b/)) return 'Upcoming visits';
  if (ideaHas(idea, /\b(volunteer|shift)\b/)) return 'Open shifts';
  if (ideaHas(idea, /\b(dog|pet)\b/) && ideaHas(idea, /\bwalk/)) return 'Scheduled walks';
  if (ideaHas(idea, /\b(wedding|guest|rsvp)\b/)) return 'Guest list';
  if (ideaHas(idea, /\b(parking|spot)\b/)) return 'Open spots';
  if (ideaHas(idea, /\b(repair|workshop|job)\b/)) return 'Open jobs';
  if (/appoint|booking|schedule|schedul/i.test(text)) return 'Upcoming bookings';
  if (/\b(class|yoga|session)\b/.test(text) && ideaHas(idea, /\b(yoga|class|studio)\b/)) {
    return 'Classes this week';
  }
  if (/deal|pipeline/.test(text)) return 'Open deals';
  if (/remind/.test(text)) return 'Reminder rules';
  if (/ticket|support/.test(text)) return 'Open requests';
  if (/habit|check-?in/.test(text)) return 'Today’s habits';
  if (/account|profile/.test(text)) return 'Your details';
  if (/order|cart/.test(text)) return 'Your cart';
  return 'What needs attention';
}

function sanitizeComponent(comp, reqIds, index, slug) {
  if (!comp || typeof comp !== 'object') return null;
  const type = cleanString(comp.type, 'text').slice(0, 40);
  const label = cleanString(comp.label, cleanString(comp.name, `Item ${index + 1}`)).slice(0, 120);
  if (!label) return null;
  const out = {
    id: cleanString(comp.id, `${slug}-c${index + 1}`),
    type,
    label,
    requirementIds: Array.isArray(comp.requirementIds) ? comp.requirementIds.slice() : reqIds.slice()
  };
  if (Array.isArray(comp.sampleRows) && comp.sampleRows.length) {
    out.sampleRows = comp.sampleRows
      .slice(0, 6)
      .map((row) =>
        Array.isArray(row)
          ? row.map((cell) => cleanString(cell).slice(0, 80)).filter(Boolean).slice(0, 4)
          : null
      )
      .filter((row) => row && row.length);
  }
  return out;
}

/**
 * Build a wireframe with realistic, product-specific labels.
 * When extras.components / sampleRows / primaryLabel are provided (AI), keep them
 * and only fill missing shell pieces.
 */
function buildFounderWireframe(screenName, purpose, reqId, extras = {}) {
  const name = cleanString(screenName, 'Screen');
  const why = cleanString(purpose, 'Complete the main step here.');
  const plainSummary =
    cleanString(extras.plainSummary) || buildPlainSummary(name, why, extras.ideaSummary);
  const slug = slugify(name);
  const reqIds = reqId ? [reqId] : [];
  const ideaSummary = cleanString(extras.ideaSummary);

  const aiComponents = Array.isArray(extras.components)
    ? extras.components
        .map((c, i) => sanitizeComponent(c, reqIds, i, slug))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const aiRows = Array.isArray(extras.sampleRows)
    ? extras.sampleRows
        .slice(0, 6)
        .map((row) =>
          Array.isArray(row)
            ? row.map((cell) => cleanString(cell).slice(0, 80)).filter(Boolean).slice(0, 4)
            : null
        )
        .filter((row) => row && row.length)
    : [];
  const cta = cleanString(extras.primaryLabel) || primaryActionLabel(name, why);
  const rows = aiRows.length ? aiRows : sampleTableRows(name, why, ideaSummary);
  const heading = cleanString(extras.listHeading) || listHeading(name, why, ideaSummary);

  let components;
  if (aiComponents.length >= 1) {
    // Preserve AI components (labels, rows, button text); only fill missing shell pieces.
    const hasBar = aiComponents.some((c) => /app-bar|header|nav/i.test(c.type));
    const hasButton = aiComponents.some((c) => /button|cta|primary/i.test(c.type));
    const hasTable = aiComponents.some((c) => /table|list/i.test(c.type));
    components = [];
    if (!hasBar) {
      components.push({
        id: `${slug}-bar`,
        type: 'app-bar',
        label: name,
        requirementIds: reqIds.slice()
      });
    }
    components.push(
      ...aiComponents.map((c) => {
        if (/button|cta|primary/i.test(c.type) && cleanString(extras.primaryLabel)) {
          return { ...c, label: cleanString(extras.primaryLabel, c.label) };
        }
        if (/table|list/i.test(c.type) && aiRows.length && !c.sampleRows?.length) {
          return { ...c, sampleRows: aiRows };
        }
        return c;
      })
    );
    if (!hasButton) {
      components.push({
        id: `${slug}-primary`,
        type: 'primary-button',
        label: cta,
        requirementIds: reqIds.slice()
      });
    }
    if (!hasTable && rows.length) {
      components.push({
        id: `${slug}-list`,
        type: 'table',
        label: heading,
        sampleRows: rows,
        requirementIds: reqIds.slice()
      });
    }
  } else {
    components = [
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
  }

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
    },
    preservedFromAi: aiComponents.length >= 1 || aiRows.length > 0
  };
}

function enrichScreenDef(def, ctx = {}) {
  const feature = cleanString(def?.feature || '');
  const domain = cleanString(ctx.domain, 'general');
  const ideaSummary = cleanString(ctx.ideaSummary);
  const appName = cleanString(ctx.appName, 'This app');

  const name =
    founderScreenName(feature, domain, ideaSummary) ||
    cleanString(def?.name) ||
    'Main step';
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

function wireframeHasAiContent(wireframe) {
  if (!wireframe || typeof wireframe !== 'object') return false;
  if (wireframe.preservedFromAi === true) return true;
  const comps = Array.isArray(wireframe.components) ? wireframe.components : [];
  if (comps.some((c) => Array.isArray(c.sampleRows) && c.sampleRows.length)) return true;
  // Custom labels beyond the generic shell defaults.
  const generic = /what needs attention|continue|today’s next step|waiting on reply/i;
  const custom = comps.filter((c) => {
    const label = cleanString(c.label);
    if (!label) return false;
    if (/app-bar|header/i.test(c.type)) return false;
    return !generic.test(label);
  });
  return custom.length >= 2;
}

/**
 * Attach plainSummary + wireframes. Preserves AI wireframe content when present;
 * only fills missing plainSummary / shell pieces.
 */
function applyFounderScreenCopy(spec, ctx = {}) {
  const ideaSummary = cleanString(ctx.ideaSummary || spec?.overview?.ideaSummary || spec?.brief?.problem);
  const appName = cleanString(ctx.appName || spec?.overview?.appName || spec?.title);
  const screens = Array.isArray(spec?.screens) ? spec.screens : [];
  const preserveAi = ctx.preserveAiWireframes !== false;

  const nextScreens = screens.map((screen) => {
    const name = cleanString(screen.name, 'Screen');
    const purpose = cleanString(screen.purpose || screen.description, '');
    const plainSummary =
      cleanString(screen.plainSummary) || buildPlainSummary(name, purpose, ideaSummary);
    const reqId =
      (Array.isArray(screen.requirementIds) && screen.requirementIds[0]) ||
      (Array.isArray(screen.linkedReqIds) && screen.linkedReqIds[0]) ||
      null;

    const existing = screen.wireframe;
    if (preserveAi && wireframeHasAiContent(existing)) {
      // Keep AI components/rows; only ensure plainSummary on the screen object.
      const comps = Array.isArray(existing.components) ? existing.components.slice() : [];
      return {
        ...screen,
        plainSummary,
        purpose: purpose || plainSummary,
        description: purpose || plainSummary,
        wireframe: {
          ...existing,
          components: comps,
          blocks: comps,
          elements: comps,
          preservedFromAi: true
        }
      };
    }

    const wireframe = buildFounderWireframe(name, purpose || plainSummary, reqId, {
      plainSummary,
      ideaSummary,
      appName,
      components: existing?.components,
      sampleRows: existing?.components?.find((c) => c.sampleRows)?.sampleRows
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
  listHeading,
  wireframeHasAiContent,
  sanitizeComponent
};
