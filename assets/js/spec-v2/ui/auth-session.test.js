/**
 * Run: node --test assets/js/spec-v2/ui/auth-session.test.js
 * Covers shared auth-ready helpers re-exported via auth-session.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTH_READY_TIMEOUT_MS,
  getFreshIdToken,
  waitForAuthUser
} from '../../shared/auth-ready.js';

function mockAuth({ user = null, delayMs = 0 } = {}) {
  const auth = {
    currentUser: null,
    onAuthStateChanged(cb) {
      const timer = setTimeout(() => {
        auth.currentUser = user;
        cb(user);
      }, delayMs);
      return () => clearTimeout(timer);
    }
  };
  return auth;
}

test('auth-ready timeout is 4000ms', () => {
  assert.equal(AUTH_READY_TIMEOUT_MS, 4000);
});

test('waitForAuthUser resolves null when signed out (no hang)', async () => {
  const auth = mockAuth({ user: null, delayMs: 5 });
  assert.equal(await waitForAuthUser(auth, 400), null);
});

test('getFreshIdToken returns token after auth readiness and supports forceRefresh', async () => {
  const fakeUser = {
    uid: 'u-auth',
    getIdToken: async (force) => (force ? 'forced' : 'normal')
  };
  const auth = mockAuth({ user: fakeUser, delayMs: 8 });
  assert.equal(await getFreshIdToken(false, { auth, timeoutMs: 400 }), 'normal');
  assert.equal(await getFreshIdToken(true, { auth, timeoutMs: 400 }), 'forced');
});
