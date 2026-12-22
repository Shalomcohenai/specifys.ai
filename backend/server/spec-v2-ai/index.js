/**
 * Spec V2 AI — Wave 1 barrel exports for Wave 2 wiring.
 * Greenfield Spec 2.0 AI Generation Pipeline (S4-B).
 */

'use strict';

const {
  createStructuredResponse,
  resolveSpecV2CoreModel,
  resolveSpecV2FastModel,
  extractResponseText,
  parseJsonLoose,
  SPEC_V2_CORE_MODEL,
  SPEC_V2_FAST_MODEL
} = require('./responses-client');

const {
  generateSpecV2Core,
  generateBriefAndRequirements,
  generateScreens,
  generateArchitecture,
  generateApiContract,
  generateTasks
} = require('./core-generator');

const { generateScreenWireframe } = require('./wireframe-generator');
const { generateGoToMarketAddon } = require('./gtm-addon-generator');
const { normalizeCrossLinks, validateCrossLinks } = require('./cross-link-normalizer');

module.exports = {
  // Core pipeline
  generateSpecV2Core,
  generateBriefAndRequirements,
  generateScreens,
  generateArchitecture,
  generateApiContract,
  generateTasks,

  // On-demand add-ons
  generateScreenWireframe,
  generateGoToMarketAddon,

  // Graph healer
  normalizeCrossLinks,
  validateCrossLinks,

  // Responses helper + model constants
  createStructuredResponse,
  resolveSpecV2CoreModel,
  resolveSpecV2FastModel,
  extractResponseText,
  parseJsonLoose,
  SPEC_V2_CORE_MODEL,
  SPEC_V2_FAST_MODEL
};
