'use strict';

/**
 * Sprint 4 Wave 1 — Workstream S4-A
 * Greenfield specV2 canonical schema, Firestore storage, legacy upgrade, and router.
 *
 * Wave 2 mount (do not do here — keeps this PR conflict-free with Sprint 3):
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

  // Routes
  createSpecV2Router,
  createDefaultVerifySpecOwnership,
  hasLegacyContent
};
