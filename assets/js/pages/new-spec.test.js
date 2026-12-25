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
