'use strict';

/**
 * CI entrypoint — reuses the Sprint 13 mockup-row suite under backend/tests/
 * so `node --test backend/server/spec-v2/*.test.js` picks it up.
 */
require('../../tests/sprint13-mockup-rows.test.js');
