'use strict';

/**
 * CI entrypoint — reuses the Sprint 10 live-flow bugs suite under backend/tests/
 * so `node --test backend/server/spec-v2/*.test.js` (and `cd backend && npm test`) pick it up.
 */
require('../../tests/sprint10-live-flow-bugs.test.js');
