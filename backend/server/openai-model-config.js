/**
 * Central OpenAI model resolution for Specifys.ai.
 *
 * Defaults (Sprint 1 WP2):
 * - Spec generation stays on gpt-5.6-luna (OPENAI_SPEC_GENERATION_MODEL).
 * - Auxiliary / chat / Living Brief default to gpt-5-mini (replaces retiring gpt-4o-mini).
 *
 * Operators can override without code changes via env vars.
 */

/** Retires 2027-01-14 — kept only for inventory / migration notes. */
const LEGACY_AUX_MODEL = 'gpt-4o-mini';

/** Default lightweight / auxiliary model (Living Brief, mockups, explain, etc.). */
const DEFAULT_AUX_MODEL = 'gpt-5-mini';

/** Default model for spec chat + Brain Dump (Responses API + file_search). */
const DEFAULT_CHAT_MODEL = 'gpt-5-mini';

/** Default model for Spec Engine v2 structured stages. */
const DEFAULT_SPEC_MODEL = 'gpt-5.6-luna';

/**
 * Resolve auxiliary Chat Completions model.
 * @param {string} [override]
 * @returns {string}
 */
function resolveAuxModel(override) {
  const fromEnv = process.env.OPENAI_AUX_MODEL && String(process.env.OPENAI_AUX_MODEL).trim();
  const value = (override && String(override).trim()) || fromEnv || DEFAULT_AUX_MODEL;
  return value;
}

/**
 * Resolve chat / Brain Dump Responses model.
 * Prefer OPENAI_CHAT_MODEL, then OPENAI_AUX_MODEL, then DEFAULT_CHAT_MODEL.
 * @param {string} [override]
 * @returns {string}
 */
function resolveChatModel(override) {
  const fromChat = process.env.OPENAI_CHAT_MODEL && String(process.env.OPENAI_CHAT_MODEL).trim();
  const fromAux = process.env.OPENAI_AUX_MODEL && String(process.env.OPENAI_AUX_MODEL).trim();
  const value = (override && String(override).trim()) || fromChat || fromAux || DEFAULT_CHAT_MODEL;
  return value;
}

/**
 * Resolve Spec Engine generation model.
 * @param {string} [override]
 * @returns {string}
 */
function resolveSpecModel(override) {
  const fromEnv = process.env.OPENAI_SPEC_GENERATION_MODEL && String(process.env.OPENAI_SPEC_GENERATION_MODEL).trim();
  const value = (override && String(override).trim()) || fromEnv || DEFAULT_SPEC_MODEL;
  return value;
}

/**
 * Resolve email draft model (admin).
 * @param {string} [override]
 * @returns {string}
 */
function resolveEmailDraftModel(override) {
  const fromEnv = process.env.OPENAI_EMAIL_DRAFT_MODEL && String(process.env.OPENAI_EMAIL_DRAFT_MODEL).trim();
  const value = (override && String(override).trim()) || fromEnv || resolveAuxModel();
  return value;
}

module.exports = {
  LEGACY_AUX_MODEL,
  DEFAULT_AUX_MODEL,
  DEFAULT_CHAT_MODEL,
  DEFAULT_SPEC_MODEL,
  resolveAuxModel,
  resolveChatModel,
  resolveSpecModel,
  resolveEmailDraftModel
};
