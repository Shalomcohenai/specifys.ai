'use strict';

/**
 * CI entrypoint — reuses the Sprint 13 Track A suite under backend/tests/
 * so node --test backend/server/spec-v2/*.test.js (and cd backend && npm test) pick it up.
 */
require('../../tests/sprint13-track-a.test.js');
