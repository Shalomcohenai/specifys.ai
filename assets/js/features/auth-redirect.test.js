import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

const authHtml = fs.readFileSync(new URL('../../../pages/auth.html', import.meta.url), 'utf8');

test('signup awaits initialize and does not let the global listener redirect first', () => {
  assert.match(authHtml, /suppressAuthRedirect/);
  assert.match(authHtml, /function awaitWithTimeout\(/);
  assert.match(authHtml, /SIGNUP_INIT_TIMEOUT_MS/);
  assert.match(authHtml, /awaitWithTimeout\(\s*createUserDocument\(userCredential\.user, true\)/);
  assert.match(authHtml, /successMsg\.classList\.remove\('hidden'\)/);
  assert.match(authHtml, /successMsg\.style\.display = 'block'/);
  assert.match(authHtml, /!suppressAuthRedirect/);
});
