'use strict';

/**
 * Sprint 13 Track A — greenfield wizard pipeline:
 *   normalize (English) → suggest name → generate → founder screen copy → English guard
 *
 * Never returns a mixed-language Spec. English input skips translation (no slowdown).
 * Translation / provider failure → recoverable error; no credit charge (caller must not charge).
 * Never stores original-language input inside the Spec document.
 */

const { generateFounderSpecV2 } = require('./founder-spec-generator');
const { normalizeWizardInput, createTranslationError, TRANSLATION_ERROR_CODE } = require(
  './english-input-normalizer'
);
const { suggestAppNameAsync } = require('./app-naming');
const { applyFounderScreenCopy, enrichScreenDef, founderScreenName, founderPurpose } = require(
  './screen-founder-copy'
);
const {
  assertEnglishOnly,
  collectNonEnglishIssues,
  cleanString,
  sanitizeSpecForOutput
} = require('./english-language');

function attachMetadata(spec, { nameSuggested, translated }) {
  const metadata = {
    ...(spec.metadata && typeof spec.metadata === 'object' ? spec.metadata : {}),
    nameSuggested: Boolean(nameSuggested),
    englishNormalized: true,
    inputTranslated: Boolean(translated)
  };
  delete metadata.originalInput;
  delete metadata._originalInput;
  return sanitizeSpecForOutput({ ...spec, metadata });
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

function preservedFromRaw(rawInput, ideaSummary) {
  return {
    appName: cleanString(rawInput.appName),
    ideaSummary,
    targetUsers: cleanString(rawInput.targetUsers),
    mustHaveFeatures: Array.isArray(rawInput.mustHaveFeatures) ? rawInput.mustHaveFeatures : [],
    selectedIntegrations: Array.isArray(rawInput.selectedIntegrations)
      ? rawInput.selectedIntegrations
      : [],
    launchGoal: cleanString(rawInput.launchGoal),
    demoMode: Boolean(rawInput.demoMode)
  };
}

/**
 * @param {object} rawInput wizard body (appName optional)
 * @param {object} [deps]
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
  const suggestFn = deps.suggestAppNameAsync || suggestAppNameAsync;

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
    throw createTranslationError(undefined, preservedFromRaw(rawInput, ideaSummary), {
      reason: 'normalize_threw',
      cause: String(err?.message || err)
    });
  }

  const input = { ...normalized.input };
  let nameSuggested = false;
  if (!cleanString(input.appName)) {
    const suggested = await suggestFn(input.ideaSummary, input.targetUsers, deps);
    input.appName = suggested.appName;
    nameSuggested = true;
  }

  if (Array.isArray(input.mustHaveFeatures) && input.mustHaveFeatures.length) {
    input.mustHaveFeatures = input.mustHaveFeatures.map((feature) => {
      const screenish = founderScreenName(feature, 'general', input.ideaSummary);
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
    translated: normalized.translated
  });

  let issues = collectNonEnglishIssues(specV2);
  if (issues.length) {
    const { specV2: deterministic } = await generateFn(input, { skipLlm: true });
    specV2 = refineDeterministicScreens(deterministic, input);
    specV2 = attachMetadata(specV2, {
      nameSuggested,
      translated: normalized.translated
    });
    issues = collectNonEnglishIssues(specV2);
    if (issues.length) {
      throw createTranslationError(
        'We could not prepare an English-only Spec from your idea. Your input was kept and no credit was charged. Please try again.',
        preservedFromRaw(rawInput, ideaSummary),
        { reason: 'output_guard', issues: issues.slice(0, 20) }
      );
    }
  }

  assertEnglishOnly(specV2, 'wizard spec');
  specV2 = sanitizeSpecForOutput(specV2);

  return {
    specV2,
    source,
    nameSuggested,
    translated: Boolean(normalized.translated),
    preservedInput: null
  };
}

module.exports = {
  runWizardEnglishPipeline,
  refineDeterministicScreens,
  attachMetadata,
  sanitizeSpecForOutput,
  founderPurpose
};
