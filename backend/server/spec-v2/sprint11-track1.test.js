'use strict';

/**
 * CI entrypoint — reuses the Sprint 11 Track 1 suite under backend/tests/
 * so node --test backend/server/spec-v2/*.test.js (and cd backend && npm test) pick it up.
 */
require('../../tests/sprint11-track1.test.js');
