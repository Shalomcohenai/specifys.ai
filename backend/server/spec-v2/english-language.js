'use strict';

/**
 * Sprint 13 Track A — English-only language detection and recursive string guards.
 *
 * Input: any non-Latin letter needs translation. Latin-script text skips the provider
 * only on strong, unambiguous English evidence (shared cognates like a/in/for/to do
 * not count). Uncertain Latin reaches the provider; clearly foreign Latin is still
 * recoverable via 503 + preservedInput when the provider fails.
 * Output guard: strict on non-Latin scripts only — Latin proper names (e.g. Café la Rosa)
 * must not fail an otherwise English Spec.
 */

/**
 * Unambiguous English closed-class / morphology markers.
 * Intentionally excludes words shared with other European languages
 * (a, an, in, on, for, at, of, or, to, is, was, we, be, can, will, by, …).
 */
const STRONG_ENGLISH_MARKERS = Object.freeze([
  'the',
  'and',
  'with',
  'without',
  'this',
  'that',
  'these',
  'those',
  'who',
  'which',
  'when',
  'where',
  'what',
  'why',
  'whom',
  'whose',
  'their',
  'they',
  'them',
  'your',
  'our',
  'its',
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
  'because',
  'although',
  'however',
  'while',
  'until',
  'unless',
  'whether',
  'been',
  'being',
  'are',
  'were',
  'have',
  'has',
  'had',
  'does',
  'did',
  'doing',
  'helps',
  'wants',
  'needs',
  'lets',
  'itself',
  'themselves',
  'ourselves',
  'yourself',
  'myself',
  'someone',
  'something',
  'everything',
  'anything',
  'everyone',
  'anyone',
  'already',
  'always',
  'never',
  'often',
  'usually',
  'really',
  'actually',
  'simply',
  'easily',
  'than',
  'then',
  'also',
  'only',
  'even',
  'still',
  'very',
  'more',
  'most',
  'many',
  'much',
  'some',
  'any',
  'every',
  'each',
  'both',
  'other',
  'another',
  'same',
  'own',
  'few',
  'several',
  'want',
  'need',
  'help',
  'manage',
  'manages',
  'managed'
]);

/** @deprecated Use STRONG_ENGLISH_MARKERS. Kept for callers that imported ENGLISH_MARKERS. */
const ENGLISH_MARKERS = STRONG_ENGLISH_MARKERS;

/**
 * Distinctive non-English Latin tokens used only to classify clearly-foreign text
 * (provider-failure handling + forcing a batch when an English idea has a foreign satellite).
 * Not used to skip the provider.
 */
const CLEARLY_FOREIGN_MARKERS = Object.freeze([
  // German
  'zur',
  'einer',
  'einem',
  'einen',
  'und',
  'nicht',
  'fuer',
  'fur',
  // Note: do not list "uber" — accent-stripped German "über" collides with the English brand.
  'auch',
  'sind',
  'wird',
  'werden',
  'koennen',
  'konnen',
  'kleinen',
  'kleine',
  'friseursalons',
  'terminbuchung',
  'buchen',
  'termine',
  'kunden',
  'ort',
  // French
  'une',
  'pour',
  'dans',
  'des',
  'les',
  'avec',
  'sont',
  'peut',
  'etes',
  'etre',
  'reserver',
  'coiffeur',
  'ligne',
  'nous',
  'vous',
  'cette',
  'ces',
  'aux',
  // Spanish / Portuguese
  'para',
  'los',
  'las',
  'una',
  'unas',
  'unos',
  'uma',
  'pelo',
  'pela',
  'pelos',
  'pelas',
  'peluqueria',
  'reservas',
  'escuela',
  'ninos',
  'ninas',
  'llevar',
  'levar',
  'pequena',
  'pequeno',
  'familia',
  'parques',
  'tambien',
  'mais',
  'nao',
  'não',
  // Italian
  'per',
  'delle',
  'dei',
  'degli',
  'piccoli',
  'famiglia',
  'gestire',
  'prenotare',
  'applicazione',
  'appuntamenti',
  'spese',
  'casa',
  // Dutch
  'een',
  'afspraken',
  'kapsalons',
  'klanten',
  'willen',
  'eten',
  'maken',
  'voor',
  'niet',
  'zijn',
  'worden',
  'stad',
  // Swedish
  'att',
  'boka',
  'tider',
  'salonger',
  'sma',
  'och',
  'som',
  'det',
  'den',
  'ar'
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

function hasLatinExtended(text) {
  return /[àâäáéèêëíìîïóòôöúùûüçñßãõåæœ]/i.test(String(text || ''));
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
  const set = markers instanceof Set ? markers : new Set(markers);
  let hits = 0;
  for (const t of tokens) {
    if (set.has(t)) hits += 1;
  }
  return hits;
}

/**
 * Short ASCII product / brand token(s) such as FlowMat.
 * Allowed as a shortcut for appName / rename targets only — never for ideaSummary.
 */
function isTrivialAsciiBrand(text) {
  const s = cleanString(text);
  if (!s || s.length > 40) return false;
  if (!/^[A-Za-z][A-Za-z0-9]+(?:[\s-][A-Za-z0-9]+){0,2}$/.test(s)) return false;
  const tokens = tokenize(s);
  return tokens.length >= 1 && tokens.length <= 3;
}

/**
 * True when Latin-script text has strong, unambiguous English evidence.
 * Shared cognates alone never qualify.
 */
function isConfidentlyEnglish(text) {
  const s = cleanString(text);
  if (!s) return true;
  if (hasNonLatinLetter(s)) return false;

  const tokens = tokenize(s);
  if (!tokens.length) return true;

  const strong = countMarkers(tokens, STRONG_ENGLISH_MARKERS);
  if (strong >= 2) return true;
  // One strong marker is enough only in longer prose (reduces short false skips).
  if (strong >= 1 && tokens.length >= 7) return true;
  return false;
}

/**
 * True when text is clearly not English (non-Latin script, or distinctive foreign Latin).
 * Accented Latin with zero strong English evidence counts as clearly foreign.
 */
function isClearlyForeign(text) {
  const s = cleanString(text);
  if (!s) return false;
  if (hasNonLatinLetter(s)) return true;
  if (isConfidentlyEnglish(s)) return false;

  const tokens = tokenize(s);
  const foreign = countMarkers(tokens, CLEARLY_FOREIGN_MARKERS);
  if (foreign >= 1) return true;
  if (hasLatinExtended(s) && countMarkers(tokens, STRONG_ENGLISH_MARKERS) === 0) return true;
  return false;
}

/**
 * Classify user text for provider / failure policy.
 * @returns {'english'|'foreign'|'uncertain'}
 */
function classifyText(text) {
  const s = cleanString(text);
  if (!s) return 'english';
  if (hasNonLatinLetter(s)) return 'foreign';
  if (isConfidentlyEnglish(s)) return 'english';
  if (isClearlyForeign(s)) return 'foreign';
  return 'uncertain';
}

/**
 * Legacy helper — Latin text that is not confidently English is treated as needing help.
 * Brand shortcut is NOT applied here (callers that need it pass allowBrandShortcut).
 */
function looksLikeEnglish(text) {
  const s = cleanString(text);
  if (!s) return true;
  if (hasNonLatinLetter(s)) return false;
  return isConfidentlyEnglish(s);
}

/**
 * True when a single user-facing string should be sent to the translation provider.
 * Non-Latin / clearly foreign / uncertain → yes.
 * Skip only when confidently English, or (opt-in) a trivial ASCII brand (app names).
 * ideaSummary must never pass allowBrandShortcut.
 */
function needsTranslation(text, options = {}) {
  const s = cleanString(text);
  if (!s) return false;
  const kind = classifyText(s);
  if (kind === 'english') return false;
  if (options.allowBrandShortcut && isTrivialAsciiBrand(s)) return false;
  return true;
}

/**
 * @deprecated Satellite ride-along removed — short foreign fields must reach the provider.
 * Kept as a no-op false for any leftover callers.
 */
function isBenignEnglishSatellite() {
  return false;
}

/**
 * Wizard-level decision: consider all fields together.
 * - Any non-Latin / clearly foreign field → translate the whole batch.
 * - ideaSummary never uses the brand shortcut; if it is not confidently English → provider.
 * - When ideaSummary is confidently English, only clearly-foreign / accented satellites
 *   force a provider pass (short uncertain English chips like "Book a class" ride along).
 * - Short foreign satellites such as "Peluqueria pequena" are clearly foreign → provider.
 */
function wizardBatchNeedsTranslation(fields = {}) {
  const appName = cleanString(fields.appName);
  const idea = cleanString(fields.ideaSummary);
  const parts = [
    appName,
    idea,
    cleanString(fields.targetUsers),
    cleanString(fields.launchGoal),
    ...(Array.isArray(fields.mustHaveFeatures) ? fields.mustHaveFeatures : [])
  ]
    .map((v) => cleanString(v))
    .filter(Boolean);

  if (!parts.length) return false;
  if (parts.some(hasNonLatinLetter)) return true;
  if (parts.some(isClearlyForeign)) return true;

  // ideaSummary: never brand-shortcut; uncertain/foreign ideas always reach the provider.
  if (idea && !isConfidentlyEnglish(idea)) return true;

  // Confidently English idea: only force on remaining non-English satellites that are
  // not a trivial appName brand (uncertain short English labels may ride along).
  return parts.some((p) => {
    if (p === idea) return false;
    if (isConfidentlyEnglish(p)) return false;
    if (p === appName && isTrivialAsciiBrand(p)) return false;
    // Accented Latin without English evidence is already covered by isClearlyForeign.
    // Uncertain unaccented satellites beside an English idea do not force a call.
    return false;
  });
}

/**
 * True when a wizard batch (or single string) is clearly non-English for failure policy.
 * Uncertain-only Latin batches must fail open (continue with original text).
 */
function wizardBatchIsClearlyForeign(fields = {}) {
  const parts = [
    fields.appName,
    fields.ideaSummary,
    fields.targetUsers,
    fields.launchGoal,
    ...(Array.isArray(fields.mustHaveFeatures) ? fields.mustHaveFeatures : [])
  ]
    .map((v) => cleanString(v))
    .filter(Boolean);
  return parts.some(isClearlyForeign);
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
  STRONG_ENGLISH_MARKERS,
  CLEARLY_FOREIGN_MARKERS,
  STRUCTURAL_STRING_KEYS,
  hasNonLatinLetter,
  hasHebrewScript,
  hasArabicScript,
  hasLatinExtended,
  isConfidentlyEnglish,
  isClearlyForeign,
  classifyText,
  isTrivialAsciiBrand,
  isBenignEnglishSatellite,
  looksLikeEnglish,
  needsTranslation,
  wizardBatchNeedsTranslation,
  wizardBatchIsClearlyForeign,
  walkStrings,
  collectNonEnglishIssues,
  assertEnglishOnly,
  mapStrings,
  sanitizeSpecForOutput,
  isStructuralKey,
  tokenize,
  cleanString
};
