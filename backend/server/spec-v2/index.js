'use strict';

/**
 * Sprint 4 Wave 1 — Workstream S4-A + Sprint 5 Wave 1 AI route wiring.
 * Sprint 8 Wave 1 — wizard-generate, quick-add, read-only ask-ai, funnel telemetry.
 * Greenfield specV2 canonical schema, Firestore storage, legacy upgrade, and routers.
 *
 * Mount (server.js):
 *   const { createSpecV2Router, createSprint8SpecRouter, createSprint8TelemetryRouter } = require('./spec-v2');
 *   app.use('/api/v2/specs', createSpecV2Router({ db, authMiddleware }));
 *   app.use('/api/v2/spec', createSprint8SpecRouter({ db, authMiddleware }));
 *   app.use('/api/v2/telemetry', createSprint8TelemetryRouter({ db }));
 */

const schema = require('./schema');
const { createSpecV2StorageService, CURRENT_DOC_ID } = require('./storage-service');
const { upgradeLegacySpecToV2, parseSection } = require('./legacy-upgrader');
const {
  createSpecV2Router,
  createDefaultVerifySpecOwnership,
  hasLegacyContent
} = require('./routes');
const {
  canonicalizeGeneratedSpecV2,
  canonicalizeWireframeForScreen,
  shapeGoToMarketAddon
} = require('./canonicalize-generated');
const {
  createSprint8SpecRouter,
  createSprint8TelemetryRouter
} = require('./sprint8-routes');
const {
  buildDeterministicSpecV2,
  generateFounderSpecV2
} = require('./founder-spec-generator');
const { answerAskAi, answerFromSpec } = require('./ask-ai-responder');
const { applyQuickAdd } = require('./quick-add-mutator');
const {
  FUNNEL_EVENT_ALLOWLIST,
  recordFunnelEvent,
  sanitizeMeta
} = require('./funnel-telemetry');
const englishLanguage = require('./english-language');
const {
  normalizeWizardInput,
  normalizeUserText,
  TRANSLATION_ERROR_CODE,
  wrapUserData
} = require('./english-input-normalizer');
const { suggestAppName, suggestAppNameAsync, renameAppInSpec } = require('./app-naming');
const {
  buildPlainSummary,
  buildFounderWireframe,
  applyFounderScreenCopy
} = require('./screen-founder-copy');
const { runWizardEnglishPipeline } = require('./wizard-english-pipeline');

module.exports = {
  // Schema
  SCHEMA_VERSION: schema.SCHEMA_VERSION,
  DEFAULT_VIEW: schema.DEFAULT_VIEW,
  REQUIREMENT_STATUSES: schema.REQUIREMENT_STATUSES,
  TASK_STATUSES: schema.TASK_STATUSES,
  PATCHABLE_ENTITY_TYPES: schema.PATCHABLE_ENTITY_TYPES,
  validateSpecV2: schema.validateSpecV2,
  createEmptySpecV2: schema.createEmptySpecV2,
  padId: schema.padId,

  // Storage
  createSpecV2StorageService,
  CURRENT_DOC_ID,

  // Legacy upgrade
  upgradeLegacySpecToV2,
  parseSection,

  // AI → canonical adapters
  canonicalizeGeneratedSpecV2,
  canonicalizeWireframeForScreen,
  shapeGoToMarketAddon,

  // Routes (Sprint 4/5)
  createSpecV2Router,
  createDefaultVerifySpecOwnership,
  hasLegacyContent,

  // Sprint 8 Wave 1
  createSprint8SpecRouter,
  createSprint8TelemetryRouter,
  buildDeterministicSpecV2,
  generateFounderSpecV2,
  answerAskAi,
  answerFromSpec,
  applyQuickAdd,
  FUNNEL_EVENT_ALLOWLIST,
  recordFunnelEvent,
  sanitizeMeta,

  // Sprint 13 Track A — English-only pipeline
  normalizeWizardInput,
  normalizeUserText,
  TRANSLATION_ERROR_CODE,
  wrapUserData,
  suggestAppName,
  suggestAppNameAsync,
  renameAppInSpec,
  buildPlainSummary,
  buildFounderWireframe,
  applyFounderScreenCopy,
  runWizardEnglishPipeline,
  assertEnglishOnly: englishLanguage.assertEnglishOnly,
  collectNonEnglishIssues: englishLanguage.collectNonEnglishIssues,
  needsTranslation: englishLanguage.needsTranslation,
  hasNonLatinLetter: englishLanguage.hasNonLatinLetter,
  isConfidentlyEnglish: englishLanguage.isConfidentlyEnglish,
  wizardBatchNeedsTranslation: englishLanguage.wizardBatchNeedsTranslation,
  sanitizeSpecForOutput: englishLanguage.sanitizeSpecForOutput,
  hasHebrewScript: englishLanguage.hasHebrewScript,
  hasArabicScript: englishLanguage.hasArabicScript,

  // Sprint 13 content generation
  buildSafeIdeaSpec: require('./idea-content-generator').buildSafeIdeaSpec,
  generateIdeaContentSpec: require('./idea-content-generator').generateIdeaContentSpec
};
