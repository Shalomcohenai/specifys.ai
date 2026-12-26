/**
 * Run: node --test assets/js/shared/auth-ready.test.js
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTH_READY_TIMEOUT_MS,
  getFreshIdToken,
  waitForAuthUser
} from './auth-ready.js';

function mockAuth({ user = null, delayMs = 0, emitNull = true } = {}) {
  const listeners = [];
  const auth = {
    currentUser: null,
    onAuthStateChanged(cb) {
      listeners.push(cb);
      const timer = setTimeout(() => {
        auth.currentUser = user;
        cb(user);
        if (!user && !emitNull) {
          /* keep hanging until timeout */
        }
      }, delayMs);
      return () => {
        clearTimeout(timer);
        const idx = listeners.indexOf(cb);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    }
  };
  return auth;
}

test('AUTH_READY_TIMEOUT_MS defaults to 4000', () => {
  assert.equal(AUTH_READY_TIMEOUT_MS, 4000);
});

test('waitForAuthUser resolves null promptly when signed out', async () => {
  const auth = mockAuth({ user: null, delayMs: 5 });
  const user = await waitForAuthUser(auth, 500);
  assert.equal(user, null);
});

test('waitForAuthUser resolves the signed-in user after onAuthStateChanged', async () => {
  const fakeUser = {
    uid: 'u1',
    getIdToken: async () => 'tok-ready'
  };
  const auth = mockAuth({ user: fakeUser, delayMs: 10 });
  const user = await waitForAuthUser(auth, 500);
  assert.equal(user, fakeUser);
});

test('waitForAuthUser returns null when auth is missing', async () => {
  assert.equal(await waitForAuthUser(null, 100), null);
  assert.equal(await waitForAuthUser({}, 100), null);
});

test('getFreshIdToken waits for auth and returns Bearer-ready token', async () => {
  const fakeUser = {
    uid: 'u2',
    getIdToken: async (force) => (force ? 'tok-forced' : 'tok-normal')
  };
  const auth = mockAuth({ user: fakeUser, delayMs: 15 });
  const token = await getFreshIdToken(false, { auth, timeoutMs: 500 });
  assert.equal(token, 'tok-normal');
  const refreshed = await getFreshIdToken(true, { auth, timeoutMs: 500 });
  assert.equal(refreshed, 'tok-forced');
});

test('getFreshIdToken returns null for anonymous visitors after auth resolves', async () => {
  const auth = mockAuth({ user: null, delayMs: 5 });
  const token = await getFreshIdToken(false, { auth, timeoutMs: 500 });
  assert.equal(token, null);
});
