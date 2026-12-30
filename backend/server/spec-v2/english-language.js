'use strict';

/**
 * Sprint 13 Track A — English-only language detection and recursive string guards.
 *
 * Input: any non-Latin letter needs translation; Latin-script text skips the provider
 * only when confidently English (no growing foreign word lists).
 * Output guard: strict on non-Latin scripts only — Latin proper names (e.g. Café la Rosa)
 * must not fail an otherwise English Spec.
 */

/**
 * English function words for confidence checks.
 * Intentionally avoids Romance/Germanic cognates (application, clients, salons, …)
 * so French/German/Portuguese/Spanish prose is not mistaken for English.
 */
const ENGLISH_MARKERS = Object.freeze([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'for',
  'to',
  'of',
  'in',
  'on',
  'at',
  'with',
  'without',
  'from',
  'by',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'this',
  'that',
  'these',
  'those',
  'who',
  'which',
  'when',
  'where',
  'how',
  'what',
  'why',
  'their',
  'they',
  'them',
  'we',
  'you',
  'your',
  'our',
  'can',
  'will',
  'would',
  'should',
  'could',
  'into',
  'about',
  'across',
  'between',
  'during',
  'before',
  'after',
  'through',
  'want',
  'wants',
  'need',
  'needs',
  'help',
  'helps',
  'let',
  'lets'
]);

/** Keys that are structural / machine values — never treated as founder-facing copy. */
const STRUCTURAL_STRING_KEYS = new Set([
  'id',
  'route',
  'path',
  'basePath',
  'type',
  'layout',
  'method',
  'auth',
  'authScheme',
  'authStrategy',
  'createdAt',
  'updatedAt',
  'generatedAt',
  'renamedAt',
  'schemaVersion',
  'source',
  'presetId',
  'status',
  'state',
  'priority',
  'order',
  'layer',
  'tech',
  'protocol',
  'version',
  'from',
  'to',
  'x',
  'y'
]);

function cleanString(value) {
  return String(value == null ? '' : value).trim();
}

/**
 * True when any Unicode letter is outside the Latin script
 * (Cyrillic, Han, Hiragana, Hangul, Greek, Devanagari, Thai, Hebrew, Arabic, …).
 */
function hasNonLatinLetter(text) {
  for (const ch of String(text || '')) {
    if (/\p{L}/u.test(ch) && !/\p{Script=Latin}/u.test(ch)) return true;
  }
  return false;
}

function hasHebrewScript(text) {
  return /[\u0590-\u05FF]/.test(String(text || ''));
}

function hasArabicScript(text) {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(String(text || ''));
}

/** Tokenize for English-confidence checks. Accents stripped only for marker matching. */
function tokenize(text) {
  return cleanString(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
}

function countMarkers(tokens, markers) {
  const set = new Set(markers);
  let hits = 0;
  for (const t of tokens) {
    if (set.has(t)) hits += 1;
  }
  return hits;
}

/**
 * Short ASCII product / brand token(s) such as FlowMat — safe to leave untranslated
 * when the rest of the wizard form is English.
 */
function isTrivialAsciiBrand(text) {
  const s = cleanString(text);
  if (!s || s.length > 40) return false;
  if (!/^[A-Za-z][A-Za-z0-9]+(?:[\s-][A-Za-z0-9]+){0,2}$/.test(s)) return false;
  const tokens = tokenize(s);
  return tokens.length >= 1 && tokens.length <= 3;
}

/**
 * True when Latin-script text is clearly English (enough English function words).
 * Does not use foreign word lists. Accented Latin letters alone do not disqualify.
 */
function isConfidentlyEnglish(text) {
  const s = cleanString(text);
  if (!s) return true;
  if (hasNonLatinLetter(s)) return false;

  const tokens = tokenize(s);
  if (!tokens.length) return true;

  const english = countMarkers(tokens, ENGLISH_MARKERS);
  // Accented Latin often marks Romance/Germanic prose — require denser English evidence.
  const hasLatinExtended = /[àâäáéèêëíìîïóòôöúùûüçñßãõåæœ]/i.test(s);

  // Require real English function-word density — not a single cognate in foreign prose.
  if (english >= 3) return true;
  if (tokens.length >= 5 && english >= 2) return true;
  // Short clear English phrases: "Book an appointment"
  if (tokens.length >= 3 && tokens.length <= 6 && english >= 2) return true;
  // Unaccented Latin with at least one English function word (e.g. "… for boutique studios").
  if (!hasLatinExtended && tokens.length >= 4 && english >= 1) return true;
  return false;
}

/**
 * Legacy helper — Latin text that is not confidently English is treated as needing help.
 * Kept for callers; prefer isConfidentlyEnglish / needsTranslation.
 */
function looksLikeEnglish(text) {
  const s = cleanString(text);
  if (!s) return true;
  if (hasNonLatinLetter(s)) return false;
  if (isConfidentlyEnglish(s)) return true;
  if (isTrivialAsciiBrand(s)) return true;
  return false;
}

/**
 * True when a single user-facing string should be sent to the translation provider.
 * Non-Latin → yes. Latin → only skip when confidently English or a trivial ASCII brand.
 */
function needsTranslation(text) {
  const s = cleanString(text);
  if (!s) return false;
  if (hasNonLatinLetter(s)) return true;
  if (isConfidentlyEnglish(s)) return false;
  if (isTrivialAsciiBrand(s)) return false;
  return true;
}

/**
 * Short unaccented Latin labels (target users, launch goals, feature chips) that lack
 * function words but are safe to leave alone when the idea summary is already English.
 * Accented words like 'Peluquería' are NOT benign — they force a provider pass.
 */
function isBenignEnglishSatellite(text) {
  const s = cleanString(text);
  if (!s || hasNonLatinLetter(s)) return false;
  if (/[àâäáéèêëíìîïóòôöúùûüçñßãõåæœ]/i.test(s)) return false;
  const tokens = tokenize(s);
  return tokens.length >= 1 && tokens.length <= 8;
}

/**
 * Wizard-level decision: consider all fields together.
 * - Any non-Latin letter → translate the whole batch.
 * - When ideaSummary is confidently English, short unaccented satellites may ride along;
 *   accented Latin like 'Peluquería' still forces translation.
 * - Otherwise skip the provider only when every field is confidently English or a trivial brand.
 */
function wizardBatchNeedsTranslation(fields = {}) {
  const parts = [
    fields.appName,
    fields.ideaSummary,
    fields.targetUsers,
    fields.launchGoal,
    ...(Array.isArray(fields.mustHaveFeatures) ? fields.mustHaveFeatures : [])
  ]
    .map((v) => cleanString(v))
    .filter(Boolean);

  if (!parts.length) return false;
  if (parts.some(hasNonLatinLetter)) return true;

  const idea = cleanString(fields.ideaSummary);
  if (idea && isConfidentlyEnglish(idea)) {
    return parts.some((p) => {
      if (p === idea) return false;
      if (isConfidentlyEnglish(p) || isTrivialAsciiBrand(p) || isBenignEnglishSatellite(p)) {
        return false;
      }
      return true;
    });
  }

  return parts.some((p) => !isConfidentlyEnglish(p) && !isTrivialAsciiBrand(p));
}

function isStructuralKey(key) {
  return STRUCTURAL_STRING_KEYS.has(String(key || ''));
}

/**
 * Walk every string leaf in a JSON-like value (skips structural keys).
 */
function walkStrings(value, visitor, path = '', seen = new WeakSet()) {
  if (typeof value === 'string') {
    visitor(value, path);
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, i) => walkStrings(item, visitor, `${path}[${i}]`, seen));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (isStructuralKey(key)) continue;
    // Never surface preserved original-language blobs (should not be stored).
    if (key === 'originalInput' || key === '_originalInput') continue;
    const nextPath = path ? `${path}.${key}` : key;
    walkStrings(child, visitor, nextPath, seen);
  }
}

/**
 * Output guard issues — non-Latin scripts only.
 * Latin-script proper names must not permanently block an English Spec.
 */
function collectNonEnglishIssues(value) {
  const issues = [];
  walkStrings(value, (text, path) => {
    if (!cleanString(text)) return;
    if (hasNonLatinLetter(text)) {
      const reason = hasHebrewScript(text)
        ? 'hebrew_script'
        : hasArabicScript(text)
          ? 'arabic_script'
          : 'non_latin_script';
      issues.push({ path, text, reason });
    }
  });
  return issues;
}

function assertEnglishOnly(value, label = 'spec') {
  const issues = collectNonEnglishIssues(value);
  if (!issues.length) return;
  const err = new Error(
    `${label} contains non-English text (e.g. at ${issues[0].path}). Refusing mixed-language output.`
  );
  err.code = 'MIXED_LANGUAGE';
  err.statusCode = 503;
  err.details = { issues: issues.slice(0, 20), count: issues.length };
  throw err;
}

/**
 * Recursively map string leaves. Skips structural keys unless mapStructural is true.
 */
function mapStrings(value, mapper, path = '', seen = new WeakMap(), options = {}) {
  const mapStructural = options.mapStructural === true;
  if (typeof value === 'string') return mapper(value, path);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    value.forEach((item, i) => {
      out[i] = mapStrings(item, mapper, `${path}[${i}]`, seen, options);
    });
    return out;
  }
  const out = {};
  seen.set(value, out);
  for (const [key, child] of Object.entries(value)) {
    if (!mapStructural && isStructuralKey(key)) {
      out[key] = child;
      continue;
    }
    if (key === 'originalInput' || key === '_originalInput') {
      // Drop — must never travel with the Spec.
      continue;
    }
    const nextPath = path ? `${path}.${key}` : key;
    out[key] = mapStrings(child, mapper, nextPath, seen, options);
  }
  return out;
}

/**
 * Strip keys that must never leave the server on a Spec document.
 */
function sanitizeSpecForOutput(spec) {
  if (!spec || typeof spec !== 'object') return spec;
  const out = { ...spec };
  if (out.metadata && typeof out.metadata === 'object') {
    const metadata = { ...out.metadata };
    delete metadata.originalInput;
    delete metadata._originalInput;
    out.metadata = metadata;
  }
  delete out.originalInput;
  delete out._originalInput;
  return out;
}

module.exports = {
  ENGLISH_MARKERS,
  STRUCTURAL_STRING_KEYS,
  hasNonLatinLetter,
  hasHebrewScript,
  hasArabicScript,
  isConfidentlyEnglish,
  isTrivialAsciiBrand,
  isBenignEnglishSatellite,
  looksLikeEnglish,
  needsTranslation,
  wizardBatchNeedsTranslation,
  walkStrings,
  collectNonEnglishIssues,
  assertEnglishOnly,
  mapStrings,
  sanitizeSpecForOutput,
  isStructuralKey,
  tokenize,
  cleanString
};
