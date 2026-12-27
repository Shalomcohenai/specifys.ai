'use strict';

/**
 * CI entrypoint — reuses the Sprint 10 Track 1 suite under backend/tests/
 * so `node --test backend/server/spec-v2/*.test.js` (and `cd backend && npm test`) pick it up.
 */
require('../../tests/sprint10-track1.test.js');
