'use strict';

/**
 * CI entrypoint — reuses the Sprint 9 Wave 2 suite under backend/tests/
 * so `node --test backend/server/spec-v2/*.test.js` (and `cd backend && npm test`) pick it up.
 */
require('../../tests/sprint9-wave2.test.js');
