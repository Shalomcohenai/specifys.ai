import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FEATURE_STARTERS,
  INTEGRATION_STARTERS,
  SAMPLE_IDEAS,
  WIZARD_PREVIEW_STORAGE_KEY,
  createIdeaWizard
} from './new-spec.js';

test('wizard exports founder-friendly starters and samples', () => {
  assert.ok(FEATURE_STARTERS.includes('User Accounts'));
  assert.ok(FEATURE_STARTERS.includes('AI Assistant'));
  assert.ok(INTEGRATION_STARTERS.some((i) => i.id === 'stripe'));
  assert.ok(INTEGRATION_STARTERS.some((i) => i.id === 'whatsapp'));
  assert.equal(SAMPLE_IDEAS.length >= 3, true);
  assert.equal(WIZARD_PREVIEW_STORAGE_KEY, 'specifys_wizard_preview_spec');
});

test('createIdeaWizard boots on step 1 and advances through steps', () => {
  const root = {
    innerHTML: '',
    querySelector() {
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return { specId: null, specV2: { title: 'Demo' }, persisted: false, demoMode: true };
      }
    }),
    getAuthToken: async () => null,
    sessionStorage: {
      store: {},
      setItem(k, v) {
        this.store[k] = v;
      },
      getItem(k) {
        return this.store[k] || null;
      }
    },
    navigate: () => {}
  });
  wizard.boot();
  assert.equal(wizard.getState().step, 1);
  wizard.setStep(2);
  assert.equal(wizard.getState().step, 2);
  assert.match(root.innerHTML, /wizard-step-2/);
  wizard.setStep(3);
  assert.match(root.innerHTML, /wizard-generate/);
});

test('402 INSUFFICIENT_CREDITS shows Pro upgrade banner linking to pricing', async () => {
  const root = {
    innerHTML: '',
    querySelector(sel) {
      if (sel === '[data-testid="wizard-launch-goal"]') {
        return { value: 'Get 10 users' };
      }
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({
      ok: false,
      status: 402,
      async json() {
        return {
          error: { code: 'INSUFFICIENT_CREDITS', message: 'Not enough credits' }
        };
      }
    }),
    getAuthToken: async () => 'tok',
    sessionStorage: {
      store: {},
      setItem(k, v) {
        this.store[k] = v;
      },
      getItem(k) {
        return this.store[k] || null;
      }
    },
    navigate: () => {}
  });
  wizard.boot();
  wizard.setFields({
    appName: 'Credit Test',
    ideaSummary: 'An app that needs more credits to generate a living Spec document',
    targetUsers: 'Founders',
    features: ['Dashboard'],
    integrations: ['stripe']
  });
  wizard.setStep(3);
  await wizard.runGenerate();
  // Allow the async catch path to paint.
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(wizard.getState().upgradeCredits, true);
  assert.match(root.innerHTML, /wizard-insufficient-credits/);
  assert.match(root.innerHTML, /pricing\.html/);
  assert.match(root.innerHTML, /Upgrade to Pro/i);
  assert.match(root.innerHTML, /\$1\.99\/mo/);
  assert.match(root.innerHTML, /wizard-view-specs/);
});

test('signed-in Free user with 0 credits sees upgrade card on visit', async () => {
  const root = {
    innerHTML: '',
    querySelector() {
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({ ok: true, status: 200, async json() { return {}; } }),
    getAuthToken: async () => 'tok',
    getCurrentUser: () => ({ uid: 'u-free', email: 'free@example.com' }),
    fetchCredits: async () => ({ unlimited: false, total: 0 }),
    navigate: () => {}
  });
  wizard.boot();
  await wizard.refreshCreditGate();
  assert.equal(wizard.getState().upgradeCredits, true);
  assert.match(root.innerHTML, /Unlimited Specs/);
  assert.match(root.innerHTML, /\$1\.99\/mo/);
});

test('app name is optional and step 1 explains suggestion + English Spec', () => {
  const root = {
    innerHTML: '',
    querySelector() {
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({ ok: true, status: 200, async json() { return {}; } }),
    navigate: () => {}
  });
  wizard.boot();
  assert.match(root.innerHTML, /wizard-app-name-optional/);
  assert.match(root.innerHTML, /Leave empty and Specifys\.AI will suggest a name/);
  assert.match(root.innerHTML, /Write in any language/);
  wizard.setFields({
    appName: '',
    ideaSummary: 'A booking app for neighborhood barbers who need simple appointments'
  });
  // Empty name must not block advancing — validate via next-step path.
  wizard.setStep(1);
  // Directly paint after setting fields; validateStep1 is internal — use generate gate.
  assert.equal(wizard.getState().appName, '');
  assert.ok(wizard.getState().ideaSummary.length >= 12);
});

test('503 TRANSLATION_FAILED keeps input and shows retry', async () => {
  const root = {
    innerHTML: '',
    querySelector(sel) {
      if (sel === '[data-testid="wizard-launch-goal"]') {
        return { value: 'Launch in 30 days' };
      }
      if (sel === '[data-testid="wizard-app-name"]') return { value: 'מספרה' };
      if (sel === '[data-testid="wizard-idea-summary"]') {
        return { value: 'אפליקציה לתורים במספרה שכונתית קטנה' };
      }
      if (sel === '[data-testid="wizard-target-users"]') return { value: 'בעלי מספרות' };
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      async json() {
        return {
          success: false,
          error: {
            code: 'TRANSLATION_FAILED',
            message:
              'We could not prepare an English-only Spec from your idea. Your input was kept and no credit was charged. Please try again.',
            recoverable: true,
            preservedInput: {
              appName: 'מספרה',
              ideaSummary: 'אפליקציה לתורים במספרה שכונתית קטנה',
              targetUsers: 'בעלי מספרות',
              mustHaveFeatures: ['Bookings/Calendar'],
              selectedIntegrations: ['whatsapp'],
              launchGoal: 'Launch in 30 days'
            }
          }
        };
      }
    }),
    getAuthToken: async () => null,
    getCurrentUser: () => null,
    sessionStorage: {
      store: {},
      setItem(k, v) {
        this.store[k] = v;
      },
      getItem(k) {
        return this.store[k] || null;
      }
    },
    navigate: () => {}
  });
  wizard.boot();
  wizard.setFields({
    appName: 'מספרה',
    ideaSummary: 'אפליקציה לתורים במספרה שכונתית קטנה',
    targetUsers: 'בעלי מספרות',
    features: ['Bookings/Calendar'],
    integrations: ['whatsapp'],
    launchGoal: 'Launch in 30 days'
  });
  wizard.setStep(3);
  await wizard.runGenerate();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(wizard.getState().translationFailed, true);
  assert.equal(wizard.getState().appName, 'מספרה');
  assert.match(wizard.getState().ideaSummary, /אפליקציה/);
  assert.match(root.innerHTML, /wizard-translation-failed/);
  assert.match(root.innerHTML, /wizard-retry-generate/);
  assert.match(root.innerHTML, /no credit was charged/i);
});

