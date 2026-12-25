'use strict';

/**
 * CI entrypoint — reuses the Sprint 8 Wave 1 suite under backend/tests/
 * so `node --test backend/server/spec-v2/*.test.js` picks it up.
 */
require('../../tests/sprint8-wave1.test.js');
