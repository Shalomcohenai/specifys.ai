'use strict';

/**
 * CI entrypoint — reuses the Sprint 13 content-generation suite under backend/tests/
 * so `cd backend && npm test` picks it up via server/spec-v2/*.test.js.
 */
require('../../tests/sprint13-content-generation.test.js');
