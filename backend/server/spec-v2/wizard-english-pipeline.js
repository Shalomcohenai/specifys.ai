'use strict';

/**
 * Sprint 13 Track A — greenfield wizard pipeline:
 *   normalize (English) → suggest name → generate → founder screen copy → English guard
 *
 * Never returns a mixed-language Spec. English input skips translation (no slowdown).
 * Translation / provider failure → recoverable error; no credit charge (caller must not charge).
 */

const { generateFounderSpecV2 } = require('./founder-spec-generator');
const { normalizeWizardInput, createTranslationError, TRANSLATION_ERROR_CODE } = require(
  './english-input-normalizer'
);
const { suggestAppName } = require('./app-naming');
const { applyFounderScreenCopy, enrichScreenDef, founderScreenName, founderPurpose } = require(
  './screen-founder-copy'
);
const { assertEnglishOnly, collectNonEnglishIssues, cleanString } = require('./english-language');

function attachMetadata(spec, { nameSuggested, translated, originalInput }) {
  const metadata = {
    ...(spec.metadata && typeof spec.metadata === 'object' ? spec.metadata : {}),
    nameSuggested: Boolean(nameSuggested),
    englishNormalized: true,
    inputTranslated: Boolean(translated)
  };
  // Keep original only when needed for recovery — never displayed in Spec UI fields.
  if (originalInput) {
    metadata.originalInput = originalInput;
  }
  return { ...spec, metadata };
}

function refineDeterministicScreens(spec, input) {
  const domain = cleanString(spec?.architecture?.summary).match(/for the (\w+) workflow/)?.[1] || 'general';
  const screens = Array.isArray(spec.screens) ? spec.screens : [];
  const features = Array.isArray(input.mustHaveFeatures) ? input.mustHaveFeatures : [];

  const refined = screens.map((screen, index) => {
    const feature = features[index] || null;
    const enriched = enrichScreenDef(
      {
        name: screen.name,
        purpose: screen.purpose,
        feature
      },
      {
        domain,
        ideaSummary: input.ideaSummary,
        appName: input.appName
      }
    );
    return {
      ...screen,
      name: enriched.name,
      purpose: enriched.purpose,
      description: enriched.purpose,
      plainSummary: enriched.plainSummary
    };
  });

  return applyFounderScreenCopy(
    { ...spec, screens: refined },
    { ideaSummary: input.ideaSummary, appName: input.appName }
  );
}

/**
 * @param {object} rawInput wizard body (appName optional)
 * @param {object} [deps]
 * @returns {Promise<{
 *   specV2: object,
 *   source: string,
 *   nameSuggested: boolean,
 *   translated: boolean,
 *   preservedInput: object|null
 * }>}
 */
async function runWizardEnglishPipeline(rawInput = {}, deps = {}) {
  const ideaSummary = cleanString(rawInput.ideaSummary);
  if (!ideaSummary) {
    const err = new Error('Please describe your idea in a short summary.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = { errors: ['Please describe your idea in a short summary.'] };
    throw err;
  }

  const generateFn = deps.generateFounderSpecV2 || generateFounderSpecV2;
  const normalizeFn = deps.normalizeWizardInput || normalizeWizardInput;

  let normalized;
  try {
    normalized = await normalizeFn(
      {
        appName: cleanString(rawInput.appName),
        ideaSummary,
        targetUsers: cleanString(rawInput.targetUsers),
        mustHaveFeatures: Array.isArray(rawInput.mustHaveFeatures)
          ? rawInput.mustHaveFeatures
          : [],
        selectedIntegrations: Array.isArray(rawInput.selectedIntegrations)
          ? rawInput.selectedIntegrations
          : [],
        launchGoal: cleanString(rawInput.launchGoal),
        demoMode: Boolean(rawInput.demoMode)
      },
      deps
    );
  } catch (err) {
    if (err && err.code === TRANSLATION_ERROR_CODE) throw err;
    throw createTranslationError(
      undefined,
      {
        appName: cleanString(rawInput.appName),
        ideaSummary,
        targetUsers: cleanString(rawInput.targetUsers),
        mustHaveFeatures: Array.isArray(rawInput.mustHaveFeatures)
          ? rawInput.mustHaveFeatures
          : [],
        selectedIntegrations: Array.isArray(rawInput.selectedIntegrations)
          ? rawInput.selectedIntegrations
          : [],
        launchGoal: cleanString(rawInput.launchGoal),
        demoMode: Boolean(rawInput.demoMode)
      },
      { reason: 'normalize_threw', cause: String(err?.message || err) }
    );
  }

  const input = { ...normalized.input };
  let nameSuggested = false;
  if (!cleanString(input.appName)) {
    input.appName = suggestAppName(input.ideaSummary, input.targetUsers);
    nameSuggested = true;
  }

  // Prefer domain-aware feature → screen names inside the generator input.
  if (Array.isArray(input.mustHaveFeatures) && input.mustHaveFeatures.length) {
    input.mustHaveFeatures = input.mustHaveFeatures.map((feature) => {
      const screenish = founderScreenName(feature, 'general', input.ideaSummary);
      // Keep the feature wording for requirements; screen naming is applied later.
      return cleanString(feature) || screenish;
    });
  }

  const { specV2: generated, source } = await generateFn(input, {
    skipLlm: deps.skipLlm === true,
    enrichWithLlm: deps.enrichWithLlm,
    ...deps.generateDeps
  });

  let specV2 = refineDeterministicScreens(generated, input);
  specV2 = attachMetadata(specV2, {
    nameSuggested,
    translated: normalized.translated,
    originalInput: normalized.originalInput
  });

  // Never ship mixed language. If enrichment somehow polluted copy, fall back once.
  let issues = collectNonEnglishIssues(stripOriginalInput(specV2));
  if (issues.length) {
    const { specV2: deterministic } = await generateFn(input, { skipLlm: true });
    specV2 = refineDeterministicScreens(deterministic, input);
    specV2 = attachMetadata(specV2, {
      nameSuggested,
      translated: normalized.translated,
      originalInput: normalized.originalInput
    });
    issues = collectNonEnglishIssues(stripOriginalInput(specV2));
    if (issues.length) {
      throw createTranslationError(
        'We could not prepare an English-only Spec from your idea. Your input was kept and no credit was charged. Please try again.',
        normalized.originalInput || {
          appName: cleanString(rawInput.appName),
          ideaSummary,
          targetUsers: cleanString(rawInput.targetUsers),
          mustHaveFeatures: Array.isArray(rawInput.mustHaveFeatures)
            ? rawInput.mustHaveFeatures
            : [],
          selectedIntegrations: Array.isArray(rawInput.selectedIntegrations)
            ? rawInput.selectedIntegrations
            : [],
          launchGoal: cleanString(rawInput.launchGoal),
          demoMode: Boolean(rawInput.demoMode)
        },
        { reason: 'output_guard', issues: issues.slice(0, 20) }
      );
    }
  }

  assertEnglishOnly(stripOriginalInput(specV2), 'wizard spec');

  return {
    specV2,
    source,
    nameSuggested,
    translated: Boolean(normalized.translated),
    preservedInput: null
  };
}

function stripOriginalInput(spec) {
  if (!spec || typeof spec !== 'object') return spec;
  const metadata = spec.metadata && typeof spec.metadata === 'object' ? { ...spec.metadata } : {};
  delete metadata.originalInput;
  return { ...spec, metadata };
}

module.exports = {
  runWizardEnglishPipeline,
  refineDeterministicScreens,
  attachMetadata,
  stripOriginalInput,
  founderPurpose
};
