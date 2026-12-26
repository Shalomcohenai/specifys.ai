/**
 * Deterministic Firebase Auth readiness for Spec Viewer / Workspace / Auth flows.
 * Waits for the first `onAuthStateChanged` resolution (user OR null) so signed-out
 * visitors never hang, then issues fresh ID tokens for Bearer auth.
 */

/** Default wait for Firebase IndexedDB session restore after a hard navigation. */
export const AUTH_READY_TIMEOUT_MS = 4000;

/**
 * @param {object|null|undefined} auth Firebase Auth instance (compat or modular-like)
 * @param {number} [timeoutMs]
 * @returns {Promise<object|null>} Resolves with the user, or null when signed out / timed out
 */
export function waitForAuthUser(auth, timeoutMs = AUTH_READY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    if (!auth || typeof auth.onAuthStateChanged !== 'function') {
      resolve(null);
      return;
    }

    let settled = false;
    /** @type {(() => void)|null|undefined} */
    let unsubscribe = null;

    const finish = (user) => {
      if (settled) return;
      settled = true;
      if (typeof unsubscribe === 'function') {
        try {
          unsubscribe();
        } catch {
          /* ignore */
        }
      }
      resolve(user || null);
    };

    try {
      // First callback = auth has resolved its initial state (signed-in user OR null).
      unsubscribe = auth.onAuthStateChanged((user) => {
        finish(user || null);
      });
    } catch {
      resolve(auth.currentUser || null);
      return;
    }

    const ms = Number.isFinite(timeoutMs) ? Math.max(0, timeoutMs) : AUTH_READY_TIMEOUT_MS;
    setTimeout(() => finish(auth.currentUser || null), ms);
  });
}

/**
 * Resolve the active Firebase Auth instance from window / injectables.
 * @param {object} [options]
 * @param {object|null} [options.auth]
 * @param {typeof globalThis} [options.globalObj]
 * @returns {object|null}
 */
export function resolveAuthInstance(options = {}) {
  if (options.auth) return options.auth;
  const g = options.globalObj || (typeof globalThis !== 'undefined' ? globalThis : null);
  if (!g) return null;
  try {
    if (g.auth?.onAuthStateChanged) return g.auth;
    if (typeof g.firebase?.auth === 'function') return g.firebase.auth();
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Wait for auth readiness (if needed) and return a Firebase ID token.
 * @param {boolean} [forceRefresh]
 * @param {{
 *   auth?: object|null,
 *   timeoutMs?: number,
 *   globalObj?: typeof globalThis,
 *   waitForAuthUserFn?: typeof waitForAuthUser
 * }} [options]
 * @returns {Promise<string|null>}
 */
export async function getFreshIdToken(forceRefresh = false, options = {}) {
  const auth = resolveAuthInstance(options);
  if (!auth) return null;

  const timeoutMs =
    options.timeoutMs != null ? options.timeoutMs : AUTH_READY_TIMEOUT_MS;
  const waitFn = options.waitForAuthUserFn || waitForAuthUser;

  let user = auth.currentUser || null;
  if (!user) {
    user = await waitFn(auth, timeoutMs);
  }
  if (!user?.getIdToken) return null;

  try {
    return await user.getIdToken(Boolean(forceRefresh));
  } catch {
    return null;
  }
}

/**
 * True when a user is currently signed in (after optional readiness wait).
 * @param {{ auth?: object|null, timeoutMs?: number, globalObj?: typeof globalThis }} [options]
 * @returns {Promise<object|null>}
 */
export async function resolveSignedInUser(options = {}) {
  const auth = resolveAuthInstance(options);
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser;
  return waitForAuthUser(
    auth,
    options.timeoutMs != null ? options.timeoutMs : AUTH_READY_TIMEOUT_MS
  );
}
