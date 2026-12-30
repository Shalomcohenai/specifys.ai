'use strict';

/**
 * CI entrypoint — reuses the Sprint 13 parts observability suite under backend/tests/
 * so `cd backend && npm test` picks it up via server/spec-v2/*.test.js.
 */
require('../../tests/sprint13-parts-observability.test.js');
