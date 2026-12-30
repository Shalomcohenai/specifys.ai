/**
 * Lightweight Firebase Auth session for Spec 2.0 + Workspace v2 pages.
 * Uses the same Firebase project as the rest of Specifys.AI.
 */

import {
  AUTH_READY_TIMEOUT_MS,
  getFreshIdToken,
  waitForAuthUser
} from '../../shared/auth-ready.js?v=20261228c';

const FIREBASE_CONFIG = Object.freeze({
  apiKey: 'AIzaSyB9hr0IWM4EREzkKDxBxYoYinV6LJXWXV4',
  authDomain: 'specify-ai.firebaseapp.com',
  projectId: 'specify-ai',
  storageBucket: 'specify-ai.firebasestorage.app',
  messagingSenderId: '734278787482',
  appId: '1:734278787482:web:0e312fb6f197e849695a23',
  measurementId: 'G-4YR9LK63MR'
});

const AUTH_CDN = Object.freeze({
  app: 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  auth: 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js'
});

/** @type {Promise<object|null>|null} */
let initPromise = null;

/**
 * @param {string} src
 * @param {number} [timeoutMs]
 * @returns {Promise<void>}
 */
function loadScript(src, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('document unavailable'));
      return;
    }
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => done(reject, new Error(`Timed out loading ${src}`)), timeoutMs);

    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (
        existing.dataset.loaded === '1' ||
        existing.getAttribute('data-loaded') === '1' ||
        window.firebase
      ) {
        done(resolve);
        return;
      }
      existing.addEventListener('load', () => done(resolve), { once: true });
      existing.addEventListener(
        'error',
        () => done(reject, new Error(`Failed to load ${src}`)),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = '1';
      done(resolve);
    };
    script.onerror = () => done(reject, new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

/**
 * Ensure Firebase Auth is initialized and exposed on window.auth.
 * Never blocks the page for long — returns null on timeout/offline CDN.
 * @returns {Promise<{auth: object, user: object|null}|null>}
 */
export async function ensureAuthSession() {
  if (typeof window === 'undefined') return null;
  if (window.auth?.onAuthStateChanged) {
    return { auth: window.auth, user: window.auth.currentUser || null };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (!window.firebase?.apps?.length) {
        await loadScript(AUTH_CDN.app);
        await loadScript(AUTH_CDN.auth);
        if (!window.firebase?.initializeApp) return null;
        window.firebase.initializeApp(FIREBASE_CONFIG);
      } else if (!window.firebase?.auth) {
        await loadScript(AUTH_CDN.auth);
      }
      const auth = window.firebase.auth();
      window.auth = auth;
      return { auth, user: auth.currentUser || null };
    } catch {
      return null;
    }
  })();

  return initPromise;
}

/**
 * Wait for Firebase Auth's initial state, then return a Bearer ID token.
 * @param {boolean} [forceRefresh] When true, force-refresh the ID token (401 retry).
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<string|null>}
 */
export async function getAuthToken(forceRefresh = false, options = {}) {
  try {
    const session = await ensureAuthSession();
    const auth = session?.auth || window.auth || null;
    if (!auth) return null;
    return getFreshIdToken(Boolean(forceRefresh), {
      auth,
      timeoutMs: options.timeoutMs != null ? options.timeoutMs : AUTH_READY_TIMEOUT_MS
    });
  } catch {
    return null;
  }
}

/**
 * Wait for the first onAuthStateChanged resolution (user or null).
 * @param {number} [timeoutMs]
 * @returns {Promise<object|null>}
 */
export async function waitForAuthReady(timeoutMs = AUTH_READY_TIMEOUT_MS) {
  try {
    const session = await ensureAuthSession();
    const auth = session?.auth || window.auth || null;
    if (!auth) return null;
    if (auth.currentUser) return auth.currentUser;
    return waitForAuthUser(auth, timeoutMs);
  } catch {
    return null;
  }
}

export { AUTH_READY_TIMEOUT_MS, waitForAuthUser, getFreshIdToken };

/**
 * @returns {object|null}
 */
export function getCurrentUser() {
  try {
    return window.auth?.currentUser || window.firebase?.auth?.()?.currentUser || null;
  } catch {
    return null;
  }
}

/**
 * @param {(user: object|null) => void} callback
 * @returns {Promise<(() => void)|null>}
 */
export async function onAuthChange(callback) {
  const session = await ensureAuthSession();
  if (!session?.auth?.onAuthStateChanged) {
    callback(null);
    return null;
  }
  return session.auth.onAuthStateChanged((user) => {
    callback(user || null);
  });
}

/**
 * COOP-safe popup.closed probe — never throws / never becomes an unhandled rejection.
 * Cross-Origin-Opener-Policy can block reading `.closed`; treat that as "still open".
 * @param {Window|null|undefined} popup
 * @returns {boolean}
 */
export function safePopupClosed(popup) {
  if (!popup) return true;
  try {
    return Boolean(popup.closed);
  } catch {
    return false;
  }
}

/**
 * Poll until a popup closes (or times out) without throwing COOP errors.
 * @param {Window|null|undefined} popup
 * @param {{ intervalMs?: number, timeoutMs?: number, onClosed?: () => void }} [opts]
 * @returns {() => void} cancel
 */
export function watchPopupClosed(popup, opts = {}) {
  const intervalMs = opts.intervalMs || 500;
  const timeoutMs = opts.timeoutMs || 5 * 60 * 1000;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    clearTimeout(timeout);
  };
  const timer = setInterval(() => {
    if (safePopupClosed(popup)) {
      finish();
      try {
        opts.onClosed?.();
      } catch {
        /* ignore consumer errors */
      }
    }
  }, intervalMs);
  const timeout = setTimeout(finish, timeoutMs);
  return finish;
}

/**
 * Navigate to the site auth page, returning here after sign-in.
 * Uses full-page redirect (not a popup) so Spec/Workspace never poll window.closed under COOP.
 */
export function startSignIn() {
  if (typeof window === 'undefined') return;
  const returnTo = encodeURIComponent(
    `${window.location.pathname}${window.location.search}${window.location.hash}`
  );
  window.location.href = `/pages/auth.html?return=${returnTo}`;
}

/**
 * @returns {Promise<void>}
 */
export async function signOut() {
  const session = await ensureAuthSession();
  if (session?.auth?.signOut) {
    await session.auth.signOut();
  }
}

/**
 * Compact auth control HTML for Spec 2.0 / Workspace top bars.
 * Exactly one sign-in control when signed out.
 * @param {object|null} user
 * @param {{
 *   signInTestId?: string,
 *   signOutTestId?: string,
 *   badgeTestId?: string,
 *   signInLabel?: string
 * }} [opts]
 */
export function renderAuthControlsHtml(user, opts = {}) {
  const signInTestId = opts.signInTestId || 'auth-sign-in';
  const signOutTestId = opts.signOutTestId || 'auth-sign-out';
  const badgeTestId = opts.badgeTestId || 'auth-user-badge';
  const signInLabel = opts.signInLabel || 'Sign In';
  const signInClass = opts.signInPrimary ? 's2-btn s2-btn-primary ws-btn' : 's2-btn s2-btn-ghost ws-btn';

  if (!user) {
    return `<button type="button" class="${signInClass}" data-action="sign-in" data-testid="${signInTestId}">${escapeAttr(signInLabel)}</button>`;
  }

  const label = escapeAttr(user.displayName || user.email || 'Signed in');
  const initial = escapeAttr(String(label).trim().charAt(0).toUpperCase() || 'U');
  return `
    <span class="s2-auth-badge ws-auth-badge" data-testid="${badgeTestId}" title="${label}">
      <span class="s2-auth-avatar" aria-hidden="true">${initial}</span>
      <span class="s2-auth-name">${label}</span>
    </span>
    <button type="button" class="s2-btn s2-btn-ghost ws-btn" data-action="sign-out" data-testid="${signOutTestId}">Sign Out</button>
  `;
}

/**
 * @param {string} value
 */
function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
