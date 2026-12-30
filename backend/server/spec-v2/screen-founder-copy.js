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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const COLUMN_NAME =
  /^(date|time|day|name|patient name|patient|setting|settings|current value|change|status|email|phone|id|type|amount|action|actions|value|title|detail|details|owner|user|column)$/i;
/** Status values that are clearly buttons, not record states. */
const BUTTON_STATUS_CELL = /^(pay now|edit|submit|view map|delete)$/i;
/** Title/detail cells that look like actions or empty fillers, including Open. */
const TITLE_DETAIL_ACTION_CELL =
  /^(pay now|edit|submit|view map|save|continue|delete|view|open|confirm|cancel|send)$/i;
const PLACEHOLDER_CELL =
  /^(dog|cat|bird|yes|no|image\d+|photo\d+(?:\.\w+)?|item\s*\d+|details)$/i;
const GENERIC_HEADINGS =
  /^(what needs attention|today'?s next step|waiting on reply|upcoming appointments|scheduled walks|upcoming visits|upcoming bookings)$/i;

/** Fallback lists stay empty. Invented filler rows are worse than no list. */
function sampleTableRows() {
  return [];
}

function listHeading() {
  return '';
}

function relativeDayName(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return isoDate;
  const today = new Date();
  const utcToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const diffDays = Math.round((date.getTime() - utcToday) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  return WEEKDAYS[date.getUTCDay()];
}

function rewriteFullDates(cell) {
  return cleanString(cell).replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => relativeDayName(iso));
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function looksLikeCardNumber(value) {
  const digits = digitsOnly(value);
  return digits.length >= 13 && digits.length <= 19 && /^[\d\s-]+$/.test(cleanString(value));
}

function looksLikeSecretCode(value) {
  return /^(?:\d{3,4}|cvv|cvc|security code|password)$/i.test(cleanString(value));
}

function looksLikeFileName(value) {
  const cell = cleanString(value);
  return (
    /\.(jpe?g|png|gif|webp|svg|pdf|csv|docx?|txt)$/i.test(cell) ||
    /^(image|photo|img|file|screenshot)\s*\d+/i.test(cell)
  );
}

function looksLikeEmail(value) {
  return /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(cleanString(value));
}

function looksLikePhone(value) {
  const cell = cleanString(value);
  if (/\d{1,2}:\d{2}/.test(cell)) return false;
  const digits = digitsOnly(cell);
  return digits.length >= 8 && digits.length <= 15 && /^[+()\d\s.-]+$/.test(cell);
}

function isColumnNameCell(value) {
  const cell = cleanString(value);
  if (!cell) return false;
  if (COLUMN_NAME.test(cell)) return true;
  return /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}$/.test(cell) && !/\d/.test(cell) && cell.split(/\s+/).length <= 3 && COLUMN_NAME.test(cell);
}

function rowLooksLikeHeader(cells) {
  if (!cells.length) return false;
  return cells.every((cell) => COLUMN_NAME.test(cleanString(cell)) || isColumnNameCell(cell));
}

function rowIsMeaningless(cells) {
  if (!cells.length) return true;
  if (cells.every((cell) => PLACEHOLDER_CELL.test(cleanString(cell)))) return true;
  if (cells.length === 1 && /^(yes|no)$/i.test(cells[0])) return true;
  if (/^(yes|no)$/i.test(cells[0]) && cells.length <= 3) return true;
  return false;
}

function normalizeRowCells(row) {
  if (Array.isArray(row)) {
    return row.map((cell) => rewriteFullDates(cleanString(cell)).slice(0, 80)).filter(Boolean).slice(0, 4);
  }
  if (row && typeof row === 'object') {
    const title = rewriteFullDates(cleanString(row.title || row.name || row.label)).slice(0, 80);
    const detail = rewriteFullDates(cleanString(row.detail || row.subtitle || row.description)).slice(0, 80);
    let status = rewriteFullDates(cleanString(row.status)).slice(0, 40);
    // Open / New / Confirmed stay as status. Only clear clear button words.
    if (BUTTON_STATUS_CELL.test(status)) status = '';
    let nextTitle = title;
    let nextDetail = detail;
    if (TITLE_DETAIL_ACTION_CELL.test(nextTitle)) nextTitle = '';
    if (TITLE_DETAIL_ACTION_CELL.test(nextDetail)) nextDetail = '';
    return [nextTitle, nextDetail, status].filter((cell, index) => cell || index === 0);
  }
  return [];
}

/**
 * Keep only example records the mockup can show.
 * Drops column headers, card numbers, bare numbers, yes/no, file names, emails, and phones.
 * Status may be Open / New / Confirmed. Button words are dropped only from status when
 * they are clearly buttons (Pay now, Edit, Submit, View map, Delete). Open is still
 * dropped from title and detail.
 */
function sanitizeSampleRows(rows) {
  if (!Array.isArray(rows)) return [];
  const kept = [];
  for (const raw of rows) {
    let cells = normalizeRowCells(raw);
    if (!cells.length || !cells[0]) continue;
    if (rowLooksLikeHeader(cells)) continue;
    if (cells.some((cell) => looksLikeCardNumber(cell) || looksLikeFileName(cell) || looksLikeEmail(cell) || looksLikePhone(cell))) {
      continue;
    }
    if (cells.some((cell) => /password|passwd/i.test(cell))) continue;
    if (cells.every((cell) => /^[\d\s.,:%-]+$/.test(cell))) continue;
    if (rowIsMeaningless(cells)) continue;
    if (
      cells.every((cell) => BUTTON_STATUS_CELL.test(cell) || TITLE_DETAIL_ACTION_CELL.test(cell)) &&
      cells.some((cell) => BUTTON_STATUS_CELL.test(cell) || TITLE_DETAIL_ACTION_CELL.test(cell))
    ) {
      const nonButton = cells.filter(
        (cell) => !BUTTON_STATUS_CELL.test(cell) && !TITLE_DETAIL_ACTION_CELL.test(cell)
      );
      if (!nonButton.length) continue;
    }
    if (looksLikeSecretCode(cells[cells.length - 1]) && cells.some((cell) => looksLikeCardNumber(cell) || /^\d{1,2}\/\d{2}$/.test(cell))) {
      continue;
    }
    // Title / detail: drop Open and other action words. Status: drop only clear buttons.
    const title = TITLE_DETAIL_ACTION_CELL.test(cells[0]) ? '' : cells[0];
    const detail = cells[1] && TITLE_DETAIL_ACTION_CELL.test(cells[1]) ? '' : cells[1] || '';
    const status = cells[2] && BUTTON_STATUS_CELL.test(cells[2]) ? '' : cells[2] || '';
    if (!title) continue;
    const shaped = [title, detail, status];
    kept.push(shaped);
    if (kept.length >= 2) break;
  }
  return kept;
}

function usableListTitle(listTitle, screenName, purpose) {
  const title = cleanString(listTitle).replace(/[.?!]+$/, '');
  if (!title) return '';
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return '';
  const screen = `${screenName} ${purpose}`.toLowerCase();
  if (GENERIC_HEADINGS.test(title)) {
    if (/upcoming appointments/i.test(title) && /appoint/.test(screen) && /upcoming|book|schedule/.test(screen)) {
      return title;
    }
    if (/scheduled walks/i.test(title) && /walk/.test(screen)) return title;
    if (/upcoming (visits|bookings)/i.test(title) && /visit|book|appoint/.test(screen)) return title;
    return '';
  }
  return title;
}

function isAccountOrSettingsScreen(screenName, purpose) {
  return /account|setting|preference|profile|password|sign.?in/i.test(`${screenName} ${purpose}`);
}

function fieldLooksLikePassword(field) {
  const blob = `${field?.label || ''} ${field?.example || ''} ${field?.type || ''}`;
  return /password|passwd|passcode/i.test(blob);
}

function messageTone(label) {
  const text = cleanString(label);
  if (/success|saved|updated|welcome back|all set/i.test(text)) return 'success';
  if (/error|invalid|failed|wrong|could not|try again|unable/i.test(text)) return 'error';
  return '';
}

/**
 * Account and settings screens never show a password together with success and error messages.
 */
function sanitizeAccountScreenComponents(screenName, purpose, components) {
  const list = Array.isArray(components) ? components : [];
  if (!isAccountOrSettingsScreen(screenName, purpose)) {
    return list.filter((comp) => !fieldLooksLikePassword(comp));
  }
  const hasPassword = list.some((comp) => fieldLooksLikePassword(comp) || /password/i.test(comp.label || ''));
  const hasSuccess = list.some((comp) => messageTone(comp.label) === 'success');
  const hasError = list.some((comp) => messageTone(comp.label) === 'error');
  return list
    .filter((comp) => {
      if (fieldLooksLikePassword(comp) || /password/i.test(`${comp.label || ''} ${comp.example || ''}`)) {
        return false;
      }
      if (hasPassword && hasSuccess && hasError && messageTone(comp.label)) return false;
      return true;
    })
    .map((comp) => {
      if (!comp.sampleRows) return comp;
      return {
        ...comp,
        sampleRows: sanitizeSampleRows(comp.sampleRows).filter(
          (row) => !row.some((cell) => /password/i.test(cell))
        )
      };
    });
}

function sanitizeFields(fields) {
  if (!Array.isArray(fields)) return [];
  const out = [];
  for (const field of fields) {
    if (!field || typeof field !== 'object') continue;
    const label = cleanString(field.label || field.name).slice(0, 60);
    const example = cleanString(field.example || field.value).slice(0, 80);
    if (!label) continue;
    if (fieldLooksLikePassword({ label, example })) continue;
    if (looksLikeCardNumber(example) || looksLikeEmail(example) || looksLikePhone(example) || looksLikeFileName(example)) {
      continue;
    }
    if (/password|passwd/i.test(example)) continue;
    out.push({ label, example });
    if (out.length >= 4) break;
  }
  return out;
}

function sanitizeComponent(comp, reqIds, index, slug, screenName = '', purpose = '') {
  if (!comp || typeof comp !== 'object') return null;
  const type = cleanString(comp.type, 'text').slice(0, 40);
  let label = cleanString(comp.label, cleanString(comp.name, '')).slice(0, 120);
  if (/table|list/i.test(type)) {
    label = usableListTitle(label, screenName, purpose) || label;
    if (GENERIC_HEADINGS.test(label) && !usableListTitle(label, screenName, purpose)) label = '';
  }
  if (!label && !/table|list|input|form|field/i.test(type)) return null;
  const out = {
    id: cleanString(comp.id, `${slug}-c${index + 1}`),
    type,
    label,
    requirementIds: Array.isArray(comp.requirementIds) ? comp.requirementIds.slice() : reqIds.slice()
  };
  const example = cleanString(comp.example).slice(0, 80);
  if (example && !fieldLooksLikePassword({ label, example })) out.example = example;
  const rows = sanitizeSampleRows(comp.sampleRows || comp.rows);
  if (rows.length) out.sampleRows = rows;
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

  const fields = sanitizeFields(extras.fields);
  const aiComponents = Array.isArray(extras.components)
    ? extras.components
        .map((c, i) => sanitizeComponent(c, reqIds, i, slug, name, why))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const structuredRows = sanitizeSampleRows(extras.rows);
  const legacyRows = sanitizeSampleRows(extras.sampleRows);
  const componentRows = aiComponents.flatMap((c) => (Array.isArray(c.sampleRows) ? c.sampleRows : []));
  const rows = structuredRows.length
    ? structuredRows
    : legacyRows.length
      ? legacyRows
      : sanitizeSampleRows(componentRows);
  const destructiveCta = /^(cancel|delete|remove|discard|close)(\s|$)/i;
  const primaryAction = cleanString(extras.primaryAction || extras.primaryLabel);
  let cta =
    primaryAction && primaryAction.split(/\s+/).length >= 2
      ? primaryAction
      : primaryAction || primaryActionLabel(name, why);
  if (destructiveCta.test(cta)) {
    cta = primaryActionLabel(name, why);
  }
  const heading = usableListTitle(extras.listTitle || extras.listHeading, name, why);
  const formScreen = fields.length > 0 || (isAccountOrSettingsScreen(name, why) && fields.length > 0);

  let components;
  if (aiComponents.length >= 1) {
    const hasBar = aiComponents.some((c) => /app-bar|header|nav/i.test(c.type));
    const hasButton = aiComponents.some((c) => /button|cta|primary/i.test(c.type));
    const hasTable = aiComponents.some((c) => /table|list/i.test(c.type));
    const hasFields = aiComponents.some((c) => /input|form|field/i.test(c.type));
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
      ...aiComponents
        .map((c) => {
          if (/button|cta|primary/i.test(c.type)) {
            const nextLabel = destructiveCta.test(c.label) ? cta : primaryAction || c.label || cta;
            return { ...c, label: destructiveCta.test(nextLabel) ? cta : nextLabel };
          }
          if (/table|list/i.test(c.type)) {
            const ownRows = sanitizeSampleRows(c.sampleRows);
            const nextRows = ownRows.length ? ownRows : rows;
            if (!nextRows.length) return null;
            const nextLabel = usableListTitle(c.label, name, why) || heading;
            return { ...c, label: nextLabel, sampleRows: nextRows };
          }
          return c;
        })
        .filter(Boolean)
    );
    if (fields.length && !hasFields) {
      fields.forEach((field, index) => {
        components.push({
          id: `${slug}-field-${index + 1}`,
          type: 'input',
          label: field.label,
          example: field.example,
          requirementIds: reqIds.slice()
        });
      });
    }
    if (!hasButton) {
      components.push({
        id: `${slug}-primary`,
        type: 'primary-button',
        label: cta,
        requirementIds: reqIds.slice()
      });
    }
    if (!hasTable && rows.length && !fields.length) {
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
      }
    ];
    if (fields.length || formScreen) {
      fields.forEach((field, index) => {
        components.push({
          id: `${slug}-field-${index + 1}`,
          type: 'input',
          label: field.label,
          example: field.example,
          requirementIds: reqIds.slice()
        });
      });
    } else {
      components.push({
        id: `${slug}-body`,
        type: 'card',
        label: clipWords(why, 72),
        requirementIds: reqIds.slice()
      });
    }
    components.push({
      id: `${slug}-primary`,
      type: 'primary-button',
      label: cta,
      requirementIds: reqIds.slice()
    });
    if (rows.length && !fields.length) {
      components.push({
        id: `${slug}-list`,
        type: 'table',
        label: heading,
        sampleRows: rows,
        requirementIds: reqIds.slice()
      });
    }
  }

  components = sanitizeAccountScreenComponents(name, why, components);
  const shownRows = components.flatMap((c) => (Array.isArray(c.sampleRows) ? c.sampleRows : []));

  return {
    layout: 'app-shell',
    components,
    blocks: components,
    elements: components,
    states: {
      default: { banner: null, rows: shownRows.length, cta },
      loading: { banner: `Loading ${name}…`, rows: 0, cta: null },
      empty: { banner: `Nothing here yet — ${cta.toLowerCase()} to begin.`, rows: 0, cta },
      error: { banner: `Could not load this screen. Try again.`, rows: 0, cta: 'Try again' }
    },
    preservedFromAi: aiComponents.length >= 1 || rows.length > 0 || fields.length > 0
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
      // Keep AI components, then drop unsafe or empty list rows.
      const rebuilt = buildFounderWireframe(name, purpose || plainSummary, reqId, {
        plainSummary,
        ideaSummary,
        appName,
        components: existing?.components,
        sampleRows: existing?.components?.find((c) => c.sampleRows)?.sampleRows,
        listTitle: existing?.components?.find((c) => /table|list/i.test(c.type || ''))?.label,
        fields: (existing?.components || [])
          .filter((c) => /input|form|field/i.test(c?.type || ''))
          .map((c) => ({ label: c.label, example: c.example })),
        primaryAction: existing?.components?.find((c) => /button|cta|primary/i.test(c?.type || ''))?.label
      });
      const comps = rebuilt.components;
      return {
        ...screen,
        plainSummary,
        purpose: purpose || plainSummary,
        description: purpose || plainSummary,
        wireframe: {
          ...existing,
          ...rebuilt,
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
  sanitizeComponent,
  sanitizeSampleRows,
  sanitizeFields,
  sanitizeAccountScreenComponents,
  usableListTitle
};
