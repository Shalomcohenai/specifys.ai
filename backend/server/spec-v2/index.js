'use strict';

/**
 * Sprint 4 Wave 1 — Workstream S4-A + Sprint 5 Wave 1 AI route wiring.
 * Greenfield specV2 canonical schema, Firestore storage, legacy upgrade, and router.
 *
 * Mount (server.js):
 *   const { createSpecV2Router } = require('./spec-v2');
 *   app.use('/api/v2/specs', createSpecV2Router({ db, authMiddleware }));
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

  // Routes
  createSpecV2Router,
  createDefaultVerifySpecOwnership,
  hasLegacyContent
};
