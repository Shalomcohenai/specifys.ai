/**
 * Specifys.AI admin journey report page controller.
 * Reuses Firebase admin email gate; data from GET /api/admin/journey/report.
 */

import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { renderReport } from './admin-journey-render.js';

const ADMIN_EMAILS = new Set(['specifysai@gmail.com']);

const firebaseConfig = {
  apiKey: 'AIzaSyB9hr0IWM4EREzkKDxBxYoYinV6LJXWXV4',
  authDomain: 'specify-ai.firebaseapp.com',
  projectId: 'specify-ai',
  storageBucket: 'specify-ai.firebasestorage.app',
  messagingSenderId: '734278787482',
  appId: '1:734278787482:web:0e312fb6f197e849695a23',
  measurementId: 'G-4YR9LK63MR'
};

const state = {
  range: '7',
  customFrom: '',
  customTo: '',
  trafficAll: false,
  fixtureMode: null,
  authReady: false
};

function qs(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function getApiBaseUrl() {
  if (typeof window.getApiBaseUrl === 'function') {
    const url = window.getApiBaseUrl();
    return url.endsWith('/') ? url.slice(0, -1) : url;
  }
  return window.API_BASE_URL || window.BACKEND_URL || window.SPECIFYS_BACKEND_URL || '';
}

function rootEl() {
  return document.getElementById('journey-report-root');
}

function showAuthGate(message) {
  const gate = document.getElementById('journey-auth-gate');
  const main = document.getElementById('journey-main');
  if (gate) {
    gate.hidden = false;
    const p = gate.querySelector('[data-testid="auth-message"]');
    if (p) p.textContent = message;
  }
  if (main) main.hidden = true;
}

function showMain() {
  const gate = document.getElementById('journey-auth-gate');
  const main = document.getElementById('journey-main');
  if (gate) gate.hidden = true;
  if (main) main.hidden = false;
}

async function fetchFixture(name) {
  const path =
    name === 'empty'
      ? '/assets/fixtures/journey-report/empty-report.json'
      : '/assets/fixtures/journey-report/sample-report.json';
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Fixture HTTP ${res.status}`);
  const data = await res.json();
  data.meta = { ...(data.meta || {}), fixture: true };
  return data;
}

async function fetchReport(token) {
  if (state.fixtureMode) {
    return fetchFixture(state.fixtureMode);
  }

  const params = new URLSearchParams();
  params.set('range', state.range);
  if (state.range === 'custom') {
    if (state.customFrom) params.set('from', state.customFrom);
    if (state.customTo) params.set('to', state.customTo);
  }
  if (state.trafficAll) params.set('traffic', 'all');

  const base = getApiBaseUrl();
  const url = `${base}/api/admin/journey/report?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    }
  });

  if (res.status === 401) {
    const err = new Error('נדרשת התחברות');
    err.code = 401;
    throw err;
  }
  if (res.status === 403) {
    const err = new Error('אין הרשאת מנהל');
    err.code = 403;
    throw err;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message || body?.message || `HTTP ${res.status}`);
  }
  return res.json();
}

function bindControls(reload) {
  document.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.range = btn.getAttribute('data-range');
      document.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('is-active', b === btn));
      const custom = document.getElementById('journey-custom-range');
      if (custom) custom.hidden = state.range !== 'custom';
      reload();
    });
  });

  const fromInput = document.getElementById('journey-from');
  const toInput = document.getElementById('journey-to');
  const applyCustom = document.getElementById('journey-apply-custom');
  if (applyCustom) {
    applyCustom.addEventListener('click', () => {
      state.customFrom = fromInput?.value || '';
      state.customTo = toInput?.value || '';
      state.range = 'custom';
      reload();
    });
  }

  document.getElementById('journey-signout')?.addEventListener('click', async () => {
    try {
      const app = getApps()[0] || initializeApp(firebaseConfig);
      await signOut(getAuth(app));
    } catch {
      /* ignore */
    }
    window.location.href = '/pages/auth.html';
  });
}

function wireTrafficToggle(reload) {
  const toggle = document.querySelector('[data-testid="traffic-toggle"]');
  if (!toggle) return;
  toggle.addEventListener('change', () => {
    state.trafficAll = Boolean(toggle.checked);
    reload();
  });
}

async function loadAndRender(getToken) {
  const root = rootEl();
  if (!root) return;
  root.replaceChildren();
  const loading = document.createElement('p');
  loading.className = 'journey-loading';
  loading.textContent = 'טוען…';
  loading.setAttribute('data-testid', 'journey-loading');
  root.appendChild(loading);

  try {
    const token = getToken ? await getToken() : null;
    const report = await fetchReport(token);
    renderReport(root, report, { fixture: Boolean(state.fixtureMode || report?.meta?.fixture) });
    wireTrafficToggle(() => loadAndRender(getToken));
  } catch (err) {
    if (err.code === 401) {
      showAuthGate('נדרשת התחברות כמנהל.');
      return;
    }
    if (err.code === 403) {
      showAuthGate('אין הרשאת מנהל לדף זה.');
      return;
    }
    renderReport(root, {
      error: true,
      errorMessage: err.message || 'שגיאה בטעינת הדוח'
    });
  }
}

function initFixtureMode() {
  const fixtures = qs('fixtures');
  if (fixtures === '1' || fixtures === 'data' || fixtures === 'sample') {
    state.fixtureMode = 'sample';
    return true;
  }
  if (fixtures === 'empty') {
    state.fixtureMode = 'empty';
    return true;
  }
  if (fixtures === 'error') {
    state.fixtureMode = 'error';
    return true;
  }
  return false;
}

/**
 * E2E / Playwright seam: set window.__JOURNEY_E2E_AUTH__ = { email, getIdToken }
 * before the module runs (addInitScript) to stub sign-in without Firebase.
 */
function readE2eAuth() {
  const hook = typeof window !== 'undefined' ? window.__JOURNEY_E2E_AUTH__ : null;
  if (!hook || typeof hook !== 'object') return null;
  const email = String(hook.email || '').toLowerCase();
  if (!email) return null;
  const getIdToken =
    typeof hook.getIdToken === 'function'
      ? () => Promise.resolve(hook.getIdToken())
      : () => Promise.resolve(String(hook.token || hook.getIdToken || ''));
  return { email, getIdToken };
}

async function boot() {
  const isFixture = initFixtureMode();
  const e2eAuth = readE2eAuth();

  bindControls(() => {
    if (isFixture) {
      if (state.fixtureMode === 'error') {
        renderReport(rootEl(), { error: true, errorMessage: 'שגיאת בדיקה מכוונת' });
        return;
      }
      loadAndRender(null);
      return;
    }
    if (e2eAuth) {
      loadAndRender(e2eAuth.getIdToken);
      return;
    }
    const app = getApps()[0] || initializeApp(firebaseConfig);
    const auth = getAuth(app);
    loadAndRender(() => auth.currentUser?.getIdToken());
  });

  if (isFixture) {
    showMain();
    if (state.fixtureMode === 'error') {
      renderReport(rootEl(), { error: true, errorMessage: 'שגיאת בדיקה מכוונת' });
      return;
    }
    await loadAndRender(null);
    return;
  }

  if (e2eAuth) {
    state.authReady = true;
    if (!ADMIN_EMAILS.has(e2eAuth.email)) {
      showAuthGate('אין הרשאת מנהל לדף זה.');
      return;
    }
    showMain();
    await loadAndRender(e2eAuth.getIdToken);
    return;
  }

  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  const auth = getAuth(app);

  onAuthStateChanged(auth, async (user) => {
    state.authReady = true;
    if (!user) {
      showAuthGate('יש להתחבר כמנהל כדי לצפות בדוח המסע של Specifys.AI.');
      return;
    }
    const email = (user.email || '').toLowerCase();
    if (!ADMIN_EMAILS.has(email)) {
      showAuthGate('אין הרשאת מנהל לדף זה.');
      return;
    }
    showMain();
    await loadAndRender(() => user.getIdToken());
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
