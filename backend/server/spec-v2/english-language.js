'use strict';

/**
 * Sprint 13 Track A — English-only language detection and recursive string guards.
 * Script checks catch Hebrew and Arabic; Spanish uses lexical markers (not characters).
 */

const HEBREW_SCRIPT_RE = /[\u0590-\u05FF]/;
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/** High-signal Spanish function words / markers (Latin script — not a character check). */
const SPANISH_MARKERS = Object.freeze([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'de',
  'del',
  'al',
  'y',
  'o',
  'pero',
  'porque',
  'qué',
  'que',
  'para',
  'por',
  'con',
  'sin',
  'sobre',
  'entre',
  'como',
  'más',
  'muy',
  'también',
  'está',
  'estan',
  'están',
  'esto',
  'esta',
  'ese',
  'esa',
  'esos',
  'esas',
  'hay',
  'tiene',
  'tienen',
  'hacer',
  'quiero',
  'necesito',
  'aplicación',
  'aplicacion',
  'usuarios',
  'usuario',
  'citas',
  'recordatorios',
  'pequeñas',
  'pequenas',
  'peluquerías',
  'peluquerias',
  'clientes',
  'negocio',
  'reserva',
  'reservas'
]);

/** Common English function words used to confirm Latin text is English. */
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
  'with',
  'without',
  'from',
  'by',
  'is',
  'are',
  'was',
  'were',
  'be',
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
  'users',
  'app',
  'application',
  'booking',
  'appointments',
  'reminders',
  'customers',
  'owners',
  'small',
  'help',
  'helps'
]);

function cleanString(value) {
  return String(value == null ? '' : value).trim();
}

function tokenize(text) {
  return cleanString(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9áéíóúñü]+/i)
    .filter(Boolean);
}

function hasHebrewScript(text) {
  return HEBREW_SCRIPT_RE.test(String(text || ''));
}

function hasArabicScript(text) {
  return ARABIC_SCRIPT_RE.test(String(text || ''));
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
 * True when Latin text looks Spanish rather than English.
 * Uses marker dominance — never a character-range check alone.
 */
function looksLikeSpanish(text) {
  const s = cleanString(text);
  if (!s || hasHebrewScript(s) || hasArabicScript(s)) return false;
  const tokens = tokenize(s);
  if (tokens.length < 2) return false;
  const spanish = countMarkers(tokens, SPANISH_MARKERS);
  const english = countMarkers(tokens, ENGLISH_MARKERS);
  if (spanish === 0) return false;
  // Accented Spanish letters are a strong signal when markers also hit.
  const hasSpanishLetters = /[áéíóúñü¿¡]/i.test(s);
  if (hasSpanishLetters && spanish >= 1) return true;
  return spanish >= 2 && spanish > english;
}

function looksLikeEnglish(text) {
  const s = cleanString(text);
  if (!s) return true;
  if (hasHebrewScript(s) || hasArabicScript(s)) return false;
  if (looksLikeSpanish(s)) return false;
  const tokens = tokenize(s);
  if (!tokens.length) return true;
  // Brand-like single tokens / Latin product names are treated as English-ready.
  if (tokens.length <= 3 && !looksLikeSpanish(s)) return true;
  const english = countMarkers(tokens, ENGLISH_MARKERS);
  const spanish = countMarkers(tokens, SPANISH_MARKERS);
  return english >= spanish;
}

/**
 * True when user-facing text must be normalized before generation.
 */
function needsTranslation(text) {
  const s = cleanString(text);
  if (!s) return false;
  if (hasHebrewScript(s) || hasArabicScript(s)) return true;
  if (looksLikeSpanish(s)) return true;
  return false;
}

/**
 * Walk every string leaf in a JSON-like value.
 * @param {unknown} value
 * @param {(text: string, path: string) => void} visitor
 * @param {string} [path]
 * @param {WeakSet<object>} [seen]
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
    // Skip non-display internal keys that may hold type enums.
    if (key === 'type' && typeof child === 'string' && /^[a-z0-9-]+$/i.test(child)) {
      continue;
    }
    if (key === 'layout' || key === 'method' || key === 'auth' || key === 'authScheme') {
      continue;
    }
    if (key === 'route' || key === 'path' || key === 'basePath' || key === 'id') {
      continue;
    }
    if (key === 'createdAt' || key === 'updatedAt' || key === 'generatedAt') {
      continue;
    }
    if (key === 'schemaVersion' || key === 'source' || key === 'presetId' || key === 'status') {
      continue;
    }
    if (key === 'state' || key === 'priority' || key === 'order' || key === 'layer' || key === 'tech') {
      continue;
    }
    // Never surface preserved original-language blobs into the English guard.
    if (key === 'originalInput' || key === '_originalInput') continue;
    const nextPath = path ? `${path}.${key}` : key;
    walkStrings(child, visitor, nextPath, seen);
  }
}

/**
 * @param {unknown} value
 * @returns {{ path: string, text: string, reason: string }[]}
 */
function collectNonEnglishIssues(value) {
  const issues = [];
  walkStrings(value, (text, path) => {
    if (!cleanString(text)) return;
    if (hasHebrewScript(text)) {
      issues.push({ path, text, reason: 'hebrew_script' });
      return;
    }
    if (hasArabicScript(text)) {
      issues.push({ path, text, reason: 'arabic_script' });
      return;
    }
    if (looksLikeSpanish(text)) {
      issues.push({ path, text, reason: 'spanish_lexicon' });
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
 * Recursively map every string leaf.
 * @param {unknown} value
 * @param {(text: string, path: string) => string} mapper
 * @param {string} [path]
 * @param {WeakMap<object, unknown>} [seen]
 */
function mapStrings(value, mapper, path = '', seen = new WeakMap()) {
  if (typeof value === 'string') return mapper(value, path);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    value.forEach((item, i) => {
      out[i] = mapStrings(item, mapper, `${path}[${i}]`, seen);
    });
    return out;
  }
  const out = {};
  seen.set(value, out);
  for (const [key, child] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    out[key] = mapStrings(child, mapper, nextPath, seen);
  }
  return out;
}

module.exports = {
  HEBREW_SCRIPT_RE,
  ARABIC_SCRIPT_RE,
  SPANISH_MARKERS,
  ENGLISH_MARKERS,
  hasHebrewScript,
  hasArabicScript,
  looksLikeSpanish,
  looksLikeEnglish,
  needsTranslation,
  walkStrings,
  collectNonEnglishIssues,
  assertEnglishOnly,
  mapStrings,
  tokenize,
  cleanString
};
