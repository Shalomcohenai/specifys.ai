/**
 * 60-Second Idea Wizard — Idea → Living Spec (Sprint 8 Wave 2).
 * Calls POST /api/v2/spec/wizard-generate; demoMode when signed out.
 */

import { brandLockupHtml } from '../brand/brand-lockup.js?v=20261228a';
import { resolveSpecV2BaseUrl } from '../spec-v2/ui/spec-v2-api.js?v=20261228a';
import { getAuthToken, getCurrentUser, ensureAuthSession } from '../spec-v2/ui/auth-session.js?v=20261228a';
import {
  trackJourneyStepAsync,
  trackProCtaJourney
} from '../shared/journey/journey-telemetry.js?v=20261230a';
import { clearSaveLimit } from '../spec-v2/ui/save-preview.js?v=20261230i';

export const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

export const FEATURE_STARTERS = Object.freeze([
  'User Accounts',
  'Dashboard',
  'Bookings/Calendar',
  'Notifications',
  'AI Assistant',
  'Admin Panel'
]);

export const INTEGRATION_STARTERS = Object.freeze([
  { id: 'stripe', label: 'Stripe Payments' },
  { id: 'google-signin', label: 'Google Sign-In' },
  { id: 'openai', label: 'OpenAI / AI' },
  { id: 'sendgrid', label: 'SendGrid Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'slack', label: 'Slack Alerts' },
  { id: 'ga', label: 'Google Analytics' }
]);

export const SAMPLE_IDEAS = Object.freeze([
  {
    id: 'habit',
    label: 'Habit coach',
    appName: 'Pulse Habit',
    ideaSummary: 'Help remote teams build healthy habits with gentle daily check-ins and streak accountability.',
    targetUsers: 'Remote team leads and distributed knowledge workers',
    features: ['User Accounts', 'Dashboard', 'Notifications', 'AI Assistant'],
    integrations: ['google-signin', 'sendgrid', 'slack'],
    launchGoal: 'Get 25 teams to complete a 7-day habit streak'
  },
  {
    id: 'booking',
    label: 'Local bookings',
    appName: 'Neighborhood Book',
    ideaSummary: 'Let neighborhood service pros take bookings online without a complicated website.',
    targetUsers: 'Independent local service providers',
    features: ['User Accounts', 'Bookings/Calendar', 'Notifications', 'Admin Panel'],
    integrations: ['stripe', 'google-signin', 'whatsapp'],
    launchGoal: 'Book 50 paid appointments in the first month'
  },
  {
    id: 'feedback',
    label: 'Feedback inbox',
    appName: 'Signal Box',
    ideaSummary: 'Collect product feedback from beta users in one place and turn it into clear next steps.',
    targetUsers: 'Early-stage founders and product builders',
    features: ['User Accounts', 'Dashboard', 'AI Assistant', 'Admin Panel'],
    integrations: ['google-signin', 'openai', 'slack', 'ga'],
    launchGoal: 'Ship a living feedback board for 10 beta customers'
  }
]);

/**
 * @param {unknown} value
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {HTMLElement} root
 * @param {object} [options]
 */
export function createIdeaWizard(root, options = {}) {
  if (!root) throw new Error('Wizard root required');

  const fetchImpl = options.fetchImpl || globalThis.fetch?.bind(globalThis);
  const baseUrl = resolveSpecV2BaseUrl(options.baseUrl);
  const getToken = options.getAuthToken || getAuthToken;
  const navigate =
    options.navigate ||
    ((href) => {
      if (typeof globalThis.location !== 'undefined') {
        globalThis.location.assign(href);
      }
    });
  const storage =
    options.sessionStorage ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const getUser = options.getCurrentUser || getCurrentUser;
  const fetchCredits =
    options.fetchCredits ||
    (async () => {
      const token = await getToken();
      if (!token || !fetchImpl) return null;
      try {
        const res = await fetchImpl(`${baseUrl}/api/v3/credits`, {
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
          keepalive: true
        });
        if (!res?.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    });

  let step = 1;
  let busy = false;
  let errorMsg = '';
  /** When true, show a friendly Pro upgrade banner (402 INSUFFICIENT_CREDITS). */
  let upgradeCredits = false;
  let appName = '';
  let ideaSummary = '';
  let targetUsers = '';
  let launchGoal = '';
  /** @type {string[]} */
  let features = [];
  /** @type {string[]} */
  let integrations = [];
  let customFeatureDraft = '';
  let startedTracked = false;
  /** When true, show translation-failed retry UI (503 TRANSLATION_FAILED). */
  let translationFailed = false;

  function upgradeCardHtml() {
    if (!upgradeCredits) return '';
    return `
        <div class="wizard-upgrade" data-testid="wizard-insufficient-credits" role="status">
          <p class="wizard-upgrade__title">Unlimited Specs &amp; Workspace Updates — $1.99/mo</p>
          <p class="wizard-upgrade__copy">${escapeHtml(
            errorMsg ||
              'You’ve used your free Spec credits. Upgrade to Specifys Pro for unlimited living specs, AI Q&A, and ongoing Workspace updates. 30-day money-back guarantee.'
          )}</p>
          <div class="wizard-upgrade__actions">
            <a class="wizard-btn wizard-btn-primary" href="/pages/pricing.html" data-testid="wizard-upgrade-pro" data-pro-cta="1" data-pro-surface="wizard">Upgrade to Pro — $1.99/mo</a>
            <a class="wizard-btn wizard-btn-ghost" href="/pages/profile.html" data-testid="wizard-view-specs">View my existing Specs</a>
          </div>
        </div>`;
  }

  function translationFailedHtml() {
    if (!translationFailed) return '';
    return `
        <div class="wizard-retry" data-testid="wizard-translation-failed" role="alert">
          <p class="wizard-retry__copy">${escapeHtml(
            errorMsg ||
              'We could not prepare an English Spec from your idea. Your input was kept and no credit was charged. Please try again.'
          )}</p>
          <button type="button" class="wizard-btn wizard-btn-primary" data-action="retry-generate" data-testid="wizard-retry-generate">
            Try again
          </button>
        </div>`;
  }

  function errorBannerHtml() {
    if (upgradeCredits) return upgradeCardHtml();
    if (translationFailed) return translationFailedHtml();
    if (!errorMsg) return '';
    return `<p class="wizard-error" data-testid="wizard-error">${escapeHtml(errorMsg)}</p>`;
  }

  /**
   * Restore fields from a 503 preservedInput payload without wiping what the user typed
   * when the server omitted a key.
   * @param {object|null|undefined} preserved
   */
  function applyPreservedInput(preserved) {
    if (!preserved || typeof preserved !== 'object') return;
    if (preserved.appName != null) appName = String(preserved.appName);
    if (preserved.ideaSummary != null) ideaSummary = String(preserved.ideaSummary);
    if (preserved.targetUsers != null) targetUsers = String(preserved.targetUsers);
    if (preserved.launchGoal != null) launchGoal = String(preserved.launchGoal);
    if (Array.isArray(preserved.mustHaveFeatures)) features = preserved.mustHaveFeatures.map(String);
    if (Array.isArray(preserved.selectedIntegrations)) {
      integrations = preserved.selectedIntegrations.map(String);
    }
  }

  function trackStartedOnce() {
    if (startedTracked) return;
    startedTracked = true;
    trackJourneyStepAsync('wizard_started', {
      baseUrl,
      dedupeKey: 'wizard',
      meta: { surface: 'new-spec' },
      getAuthToken: getToken
    });
  }

  function setProgress() {
    const current = Number(step) || 1;
    const indicators = globalThis.document?.querySelectorAll?.('[data-step-indicator]');
    indicators?.forEach((node) => {
      const n = Number(node.getAttribute('data-step-indicator'));
      const active = n === current;
      const done = n < current;
      node.classList.toggle('is-active', active);
      node.classList.toggle('is-done', done);
      node.setAttribute('aria-current', active ? 'step' : 'false');
      const num = node.querySelector?.('.wizard-progress__num');
      if (num) {
        // Keep the step number; done state is visual via CSS (check mark overlay).
        num.textContent = done ? '✓' : String(n);
      }
    });
  }

  function toggleFeature(name) {
    const value = String(name || '').trim();
    if (!value) return;
    if (features.includes(value)) {
      features = features.filter((f) => f !== value);
    } else {
      features = [...features, value];
    }
    paint();
  }

  function toggleIntegration(id) {
    const value = String(id || '').trim();
    if (!value) return;
    if (integrations.includes(value)) {
      integrations = integrations.filter((i) => i !== value);
    } else {
      integrations = [...integrations, value];
    }
    paint();
  }

  function applySample(sampleId) {
    const sample = SAMPLE_IDEAS.find((s) => s.id === sampleId);
    if (!sample) return;
    appName = sample.appName;
    ideaSummary = sample.ideaSummary;
    targetUsers = sample.targetUsers;
    features = [...sample.features];
    integrations = [...sample.integrations];
    launchGoal = sample.launchGoal;
    errorMsg = '';
    trackStartedOnce();
    paint();
  }

  function readStep1FromDom() {
    const nameEl = root.querySelector('[data-testid="wizard-app-name"]');
    const ideaEl = root.querySelector('[data-testid="wizard-idea-summary"]');
    const usersEl = root.querySelector('[data-testid="wizard-target-users"]');
    if (nameEl) appName = String(nameEl.value || '').trim();
    if (ideaEl) ideaSummary = String(ideaEl.value || '').trim();
    if (usersEl) targetUsers = String(usersEl.value || '').trim();
  }

  function validateStep1() {
    readStep1FromDom();
    // App name is optional — Specifys.AI suggests one when left empty.
    if (!ideaSummary || ideaSummary.length < 12) {
      return 'Describe the problem your app solves in a short sentence.';
    }
    return '';
  }

  function renderStep1() {
    const samples = SAMPLE_IDEAS.map(
      (s) =>
        `<button type="button" class="wizard-sample" data-action="apply-sample" data-sample-id="${escapeHtml(s.id)}" data-testid="wizard-sample-${escapeHtml(s.id)}">${escapeHtml(s.label)}</button>`
    ).join('');

    return `
      <div class="wizard-step" data-testid="wizard-step-1">
        <header class="wizard-step-head">
          <h2>Step 1 — Your Idea</h2>
          <p>Tell us what you’re building. One-click samples fill everything if you just want to try it.</p>
        </header>
        <div class="wizard-samples" data-testid="wizard-samples" aria-label="Sample ideas">${samples}</div>
        <div class="wizard-fields">
          <label class="wizard-field">
            <span class="wizard-field__label-row">
              <span>App Name</span>
              <span class="wizard-optional" data-testid="wizard-app-name-optional">Optional</span>
            </span>
            <input type="text" name="appName" value="${escapeHtml(appName)}" placeholder="e.g. Pulse Habit" data-testid="wizard-app-name" autocomplete="off" />
            <span class="wizard-field__hint" data-testid="wizard-app-name-hint">Leave empty and Specifys.AI will suggest a name.</span>
          </label>
          <label class="wizard-field">
            <span>What problem does your app solve?</span>
            <textarea name="ideaSummary" rows="3" placeholder="e.g. Help remote teams build healthy habits without another spreadsheet" data-testid="wizard-idea-summary">${escapeHtml(ideaSummary)}</textarea>
            <span class="wizard-field__hint" data-testid="wizard-language-hint">Write in any language — your Spec will be prepared in English.</span>
          </label>
          <label class="wizard-field">
            <span>Who is it for?</span>
            <input type="text" name="targetUsers" value="${escapeHtml(targetUsers)}" placeholder="e.g. Remote team leads" data-testid="wizard-target-users" autocomplete="off" />
          </label>
        </div>
        ${errorBannerHtml()}
        <footer class="wizard-actions">
          <span></span>
          <div class="wizard-actions__right">
            <button type="button" class="wizard-btn wizard-btn-primary" data-action="next-step" data-testid="wizard-next-1">Continue →</button>
          </div>
        </footer>
      </div>`;
  }

  function renderStep2() {
    const chips = FEATURE_STARTERS.map((name) => {
      const selected = features.includes(name) ? ' is-selected' : '';
      return `<button type="button" class="wizard-chip${selected}" data-action="toggle-feature" data-feature="${escapeHtml(name)}" data-testid="wizard-feature-${escapeHtml(name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}" aria-pressed="${features.includes(name) ? 'true' : 'false'}">${escapeHtml(name)}</button>`;
    }).join('');

    const selected = features
      .map(
        (name) =>
          `<span class="wizard-selected-tag">${escapeHtml(name)}<button type="button" data-action="toggle-feature" data-feature="${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)}">×</button></span>`
      )
      .join('');

    return `
      <div class="wizard-step" data-testid="wizard-step-2">
        <header class="wizard-step-head">
          <h2>Step 2 — Must-Have Features</h2>
          <p>Tap popular starters or add your own. These become goals in your living Spec.</p>
        </header>
        <div class="wizard-chip-grid" data-testid="wizard-feature-chips">${chips}</div>
        <div class="wizard-chip-custom">
          <input type="text" value="${escapeHtml(customFeatureDraft)}" placeholder="Add a custom feature…" data-testid="wizard-custom-feature" data-role="custom-feature" />
          <button type="button" class="wizard-btn" data-action="add-custom-feature" data-testid="wizard-add-custom-feature">Add</button>
        </div>
        <div class="wizard-selected" data-testid="wizard-selected-features">${selected || '<span class="wizard-boot">No features selected yet</span>'}</div>
        ${errorBannerHtml()}
        <footer class="wizard-actions">
          <button type="button" class="wizard-btn wizard-btn-ghost" data-action="prev-step" data-testid="wizard-back-2">← Back</button>
          <div class="wizard-actions__right">
            <button type="button" class="wizard-btn wizard-btn-primary" data-action="next-step" data-testid="wizard-next-2">Continue →</button>
          </div>
        </footer>
      </div>`;
  }

  function renderStep3() {
    const chips = INTEGRATION_STARTERS.map((item) => {
      const selected = integrations.includes(item.id) ? ' is-selected' : '';
      return `<button type="button" class="wizard-chip${selected}" data-action="toggle-integration" data-integration="${escapeHtml(item.id)}" data-testid="wizard-integration-${escapeHtml(item.id)}" aria-pressed="${integrations.includes(item.id) ? 'true' : 'false'}">${escapeHtml(item.label)}</button>`;
    }).join('');

    return `
      <div class="wizard-step" data-testid="wizard-step-3">
        <header class="wizard-step-head">
          <h2>Step 3 — Integrations &amp; Launch Goal</h2>
          <p>Pick the services your app needs, then generate your living Spec.</p>
        </header>
        <div class="wizard-fields">
          <div class="wizard-field">
            <span>3rd-party integrations</span>
            <div class="wizard-chip-grid" data-testid="wizard-integration-chips">${chips}</div>
          </div>
          <label class="wizard-field">
            <span>Launch goal (optional)</span>
            <input type="text" name="launchGoal" value="${escapeHtml(launchGoal)}" placeholder="e.g. Get first 10 paying users in 30 days" data-testid="wizard-launch-goal" />
          </label>
        </div>
        ${errorBannerHtml()}
        <footer class="wizard-actions">
          <button type="button" class="wizard-btn wizard-btn-ghost" data-action="prev-step" data-testid="wizard-back-3">← Back</button>
          <div class="wizard-actions__right">
            <button type="button" class="wizard-btn wizard-btn-primary" data-action="generate" data-testid="wizard-generate" ${busy ? 'disabled' : ''}>
              Generate My Living Spec →
            </button>
          </div>
        </footer>
      </div>`;
  }

  function renderLoading() {
    return `
      <div class="wizard-loading" data-testid="wizard-loading" role="status" aria-live="polite">
        <div class="wizard-loading__pulse" aria-hidden="true"></div>
        <h2>Building your living Spec…</h2>
        <p>Breaking your idea into screens, integrations, build tasks &amp; launch plan…</p>
      </div>`;
  }

  function paint() {
    setProgress();
    if (busy) {
      root.innerHTML = renderLoading();
      return;
    }
    if (step === 1) root.innerHTML = renderStep1();
    else if (step === 2) root.innerHTML = renderStep2();
    else root.innerHTML = renderStep3();
  }

  /**
   * @returns {Promise<{specId: string|null, specV2: object, persisted: boolean, demoMode?: boolean, viewerUrl?: string|null, source?: string}>}
   */
  async function callWizardGenerate(body) {
    if (!fetchImpl) {
      const err = new Error('Network unavailable');
      err.code = 'OFFLINE';
      throw err;
    }
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    };
    try {
      const token = await getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      /* demo path */
    }

    const res = await fetchImpl(`${baseUrl}/api/v2/spec/wizard-generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || data?.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data?.error?.code || data?.code || null;
      err.payload = data;
      throw err;
    }
    return data;
  }

  async function onGenerate() {
    if (busy) return;
    const goalEl = root.querySelector('[data-testid="wizard-launch-goal"]');
    if (goalEl) launchGoal = String(goalEl.value || '').trim();
    readStep1FromDom();

    const step1Error = validateStep1();
    if (step1Error) {
      step = 1;
      errorMsg = step1Error;
      translationFailed = false;
      paint();
      return;
    }

    busy = true;
    errorMsg = '';
    upgradeCredits = false;
    translationFailed = false;
    paint();

    try {
      await ensureAuthSession().catch(() => null);
      const user = getCurrentUser();
      const demoMode = !user;
      const body = {
        ideaSummary,
        targetUsers: targetUsers || undefined,
        mustHaveFeatures: features.slice(),
        selectedIntegrations: integrations.slice(),
        launchGoal: launchGoal || undefined
      };
      // Optional — omit when empty so the backend can suggest a name.
      if (appName) body.appName = appName;
      if (demoMode) body.demoMode = true;

      const result = await callWizardGenerate(body);

      // Journey layer: one generation → one step (spec_generated). No wizard_completed twin.
      trackJourneyStepAsync('spec_generated', {
        baseUrl,
        meta: {
          persisted: Boolean(result.persisted),
          demoMode: Boolean(result.demoMode || demoMode),
          source: result.source || 'api',
          surface: 'new-spec'
        },
        getAuthToken: getToken
      });

      if (result.persisted && result.specId) {
        const href = result.viewerUrl || `/pages/spec-v2.html?id=${encodeURIComponent(result.specId)}`;
        navigate(href);
        return;
      }

      // Demo / unsigned path — stash preview and open Spec Viewer immediately.
      const nameSuggested = Boolean(
        result.nameSuggested || result.specV2?.metadata?.nameSuggested
      );
      const previewSpec = {
        ...(result.specV2 || {}),
        previewId: result.previewId || result.specV2?.previewId || result.specV2?.metadata?.previewId,
        preview: true,
        persisted: false,
        demoMode: true,
        nameSuggested,
        metadata: {
          ...(result.specV2?.metadata || {}),
          nameSuggested
        },
        meta: {
          ...(result.specV2?.meta || {}),
          previewNotice: 'Sign in free to save this spec permanently to your account',
          wizardPreview: true,
          nameSuggested
        }
      };
      try {
        clearSaveLimit(storage);
        storage?.setItem?.(WIZARD_PREVIEW_STORAGE_KEY, JSON.stringify(previewSpec));
      } catch {
        /* storage may be blocked */
      }
      navigate('/pages/spec-v2.html?preview=wizard');
    } catch (err) {
      busy = false;
      const code = String(err?.code || err?.payload?.error?.code || '').toUpperCase();
      const isCredits =
        err?.status === 402 ||
        code === 'INSUFFICIENT_CREDITS' ||
        /insufficient[_\s-]?credits/i.test(String(err?.message || ''));
      const isTranslationFailed =
        err?.status === 503 || code === 'TRANSLATION_FAILED';
      if (isCredits) {
        errorMsg =
          'You’ve used your free Spec credits. Specifys Pro is $1.99/mo for unlimited Specs & Workspace updates.';
        upgradeCredits = true;
        translationFailed = false;
      } else if (isTranslationFailed) {
        const preserved =
          err?.payload?.error?.preservedInput || err?.payload?.preservedInput || null;
        applyPreservedInput(preserved);
        errorMsg =
          err?.message ||
          'We could not prepare an English Spec from your idea. Your input was kept and no credit was charged. Please try again.';
        upgradeCredits = false;
        translationFailed = true;
        step = 1;
      } else if (err?.status === 401) {
        errorMsg =
          'Sign in to save your Spec, or try again — we’ll open a preview if the network allows.';
        upgradeCredits = false;
        translationFailed = false;
      } else {
        errorMsg = err?.message || 'Could not generate your Spec. Please try again.';
        upgradeCredits = false;
        translationFailed = false;
      }
      paint();
    }
  }

  function onAction(action, target) {
    trackStartedOnce();
    switch (action) {
      case 'apply-sample':
        applySample(target.getAttribute('data-sample-id'));
        break;
      case 'toggle-feature':
        toggleFeature(target.getAttribute('data-feature'));
        break;
      case 'toggle-integration':
        toggleIntegration(target.getAttribute('data-integration'));
        break;
      case 'add-custom-feature': {
        const input = root.querySelector('[data-role="custom-feature"]');
        const value = String(input?.value || customFeatureDraft || '').trim();
        if (!value) break;
        if (!features.includes(value)) features = [...features, value];
        customFeatureDraft = '';
        if (input) input.value = '';
        paint();
        break;
      }
      case 'next-step':
        if (step === 1) {
          const err = validateStep1();
          if (err) {
            errorMsg = err;
            translationFailed = false;
            paint();
            return;
          }
          errorMsg = '';
          translationFailed = false;
          step = 2;
          paint();
          return;
        }
        if (step === 2) {
          errorMsg = '';
          translationFailed = false;
          step = 3;
          paint();
        }
        break;
      case 'prev-step':
        errorMsg = '';
        translationFailed = false;
        step = Math.max(1, step - 1);
        paint();
        break;
      case 'generate':
      case 'retry-generate':
        onGenerate();
        break;
      default:
        break;
    }
  }

  function bindEvents() {
    root.addEventListener('click', (event) => {
      const target = event.target?.closest?.('[data-action]');
      if (!target || !root.contains(target)) return;
      event.preventDefault();
      onAction(target.getAttribute('data-action'), target);
    });

    root.addEventListener('input', (event) => {
      const target = event.target;
      if (!target || !root.contains(target)) return;
      trackStartedOnce();
      if (target.matches('[data-testid="wizard-app-name"]')) appName = target.value;
      if (target.matches('[data-testid="wizard-idea-summary"]')) ideaSummary = target.value;
      if (target.matches('[data-testid="wizard-target-users"]')) targetUsers = target.value;
      if (target.matches('[data-testid="wizard-launch-goal"]')) launchGoal = target.value;
      if (target.matches('[data-role="custom-feature"]')) customFeatureDraft = target.value;
    });

    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const target = event.target;
      if (target?.matches?.('[data-role="custom-feature"]')) {
        event.preventDefault();
        onAction('add-custom-feature', target);
      }
    });
  }

  async function refreshCreditGate() {
    try {
      await ensureAuthSession().catch(() => null);
      const user = getUser();
      if (!user) return;
      const credits = await fetchCredits();
      if (!credits || typeof credits !== 'object') return;
      const unlimited = credits.unlimited === true;
      const remaining =
        typeof credits.total === 'number'
          ? credits.total
          : typeof credits.remaining === 'number'
            ? credits.remaining
            : null;
      if (!unlimited && remaining === 0) {
        upgradeCredits = true;
        if (!errorMsg) {
          errorMsg =
            'You’ve used your free Spec credits. Specifys Pro is $1.99/mo for unlimited Specs & Workspace updates.';
        }
        paint();
      }
    } catch {
      /* never block the wizard */
    }
  }

  function boot() {
    bindEvents();
    paint();
    ensureAuthSession()
      .then(() => refreshCreditGate())
      .catch(() => {});
    root.addEventListener('click', (event) => {
      const cta = event.target?.closest?.('[data-pro-cta]');
      if (!cta || !root.contains(cta)) return;
      trackProCtaJourney({
        surface: cta.getAttribute('data-pro-surface') || 'wizard',
        href: cta.getAttribute('href') || '/pages/pricing.html',
        baseUrl,
        getAuthToken: getToken
      });
    });
    return { step };
  }

  return {
    boot,
    paint,
    runGenerate: onGenerate,
    refreshCreditGate,
    showUpgradeCredits: (msg) => {
      upgradeCredits = true;
      if (msg) errorMsg = String(msg);
      paint();
    },
    getState: () => ({
      step,
      busy,
      upgradeCredits,
      translationFailed,
      errorMsg,
      appName,
      ideaSummary,
      targetUsers,
      features: features.slice(),
      integrations: integrations.slice(),
      launchGoal
    }),
    setStep: (n) => {
      step = n;
      paint();
    },
    setFields: (fields = {}) => {
      if (fields.appName != null) appName = String(fields.appName);
      if (fields.ideaSummary != null) ideaSummary = String(fields.ideaSummary);
      if (fields.targetUsers != null) targetUsers = String(fields.targetUsers);
      if (fields.launchGoal != null) launchGoal = String(fields.launchGoal);
      if (Array.isArray(fields.features)) features = fields.features.slice();
      if (Array.isArray(fields.integrations)) integrations = fields.integrations.slice();
    }
  };
}

/**
 * Auto-mount on #wizard-root.
 */
export function autoMountWizard() {
  const root = globalThis.document?.getElementById?.('wizard-root');
  if (!root) return null;
  // Keep header brand consistent if JS rewrites are needed later.
  const brandSlot = globalThis.document?.querySelector?.('[data-testid="wizard-brand"]');
  if (brandSlot && !brandSlot.querySelector?.('.brand-mark')) {
    brandSlot.outerHTML = brandLockupHtml({ className: 'wizard-brand', testId: 'wizard-brand' });
  }
  const app = createIdeaWizard(root);
  app.boot();
  return app;
}

export { WIZARD_PREVIEW_STORAGE_KEY as PREVIEW_STORAGE_KEY };
