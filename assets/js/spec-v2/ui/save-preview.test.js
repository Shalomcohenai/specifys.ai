import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_LIMIT_MESSAGE,
  PRO_PLAN_HREF,
  SAVE_FAILED_MESSAGE,
  SAVE_PREVIEW_LIMIT_KEY,
  SAVING_MESSAGE,
  WIZARD_PREVIEW_STORAGE_KEY,
  accountCanSavePreview,
  clearSaveLimit,
  creditsAllowSave,
  previewSaveStatusHtml,
  readSaveLimit,
  readSaveLimitRecord,
  readStoredPreview,
  rememberSaveLimit,
  saveWizardPreview
} from './save-preview.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

const preview = {
  previewId: 'preview-123456',
  title: 'Renamed Cut Shop',
  screens: [{ id: 'SCR-001', name: 'Book' }, { id: 'SCR-099', name: 'Walk-in list' }]
};

test('save uses the preview stored after a rename and an added screen', async () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify({
      ...preview,
      title: 'Neighborhood Book',
      overview: { appName: 'Neighborhood Book' },
      screens: [...preview.screens, { id: 'SCR-100', name: 'Walk-in list' }]
    })
  });
  const result = await saveWizardPreview({
    storage,
    preview: { ...preview, title: 'Stale name' },
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.specV2.title, 'Neighborhood Book');
      assert.equal(body.specV2.overview.appName, 'Neighborhood Book');
      assert.equal(body.specV2.screens.at(-1).name, 'Walk-in list');
      return {
        ok: true,
        status: 201,
        json: async () => ({ specId: 'spec-1', viewerUrl: '/pages/spec-v2.html?id=spec-1' })
      };
    }
  });
  assert.equal(result.ok, true);
});

test('successful save clears the preview', async () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(preview)
  });
  const result = await saveWizardPreview({
    storage,
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async (url, init) => {
      assert.match(url, /\/api\/v2\/spec\/save-preview$/);
      const body = JSON.parse(init.body);
      assert.equal(body.specV2.title, 'Renamed Cut Shop');
      assert.equal(body.specV2.screens.length, 2);
      return {
        ok: true,
        status: 201,
        json: async () => ({ specId: 'spec-1', viewerUrl: '/pages/spec-v2.html?id=spec-1' })
      };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.specId, 'spec-1');
  assert.equal(readStoredPreview(storage), null);
});

test('failure keeps the preview', async () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(preview)
  });
  const result = await saveWizardPreview({
    storage,
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      json: async () => ({})
    })
  });
  assert.equal(result.ok, false);
  assert.equal(result.message, SAVE_FAILED_MESSAGE);
  assert.equal(readStoredPreview(storage).title, 'Renamed Cut Shop');
});

test('free limit keeps the preview and scopes the flag to user and preview', async () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(preview)
  });
  const result = await saveWizardPreview({
    storage,
    userId: 'user-a',
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async () => ({
      ok: false,
      status: 402,
      json: async () => ({ error: { code: 'INSUFFICIENT_CREDITS' } })
    })
  });
  assert.equal(result.limit, true);
  assert.equal(result.message, FREE_LIMIT_MESSAGE);
  assert.equal(readSaveLimit({ userId: 'user-a', previewId: preview.previewId }, storage), true);
  assert.deepEqual(readSaveLimitRecord(storage), {
    userId: 'user-a',
    previewId: preview.previewId
  });
  assert.equal(readStoredPreview(storage).screens[1].name, 'Walk-in list');
});

test('limit flag clears for a different account or a new preview', () => {
  const storage = memoryStorage();
  rememberSaveLimit({ userId: 'user-a', previewId: 'preview-123456' }, storage);
  assert.equal(readSaveLimit({ userId: 'user-b', previewId: 'preview-123456' }, storage), false);
  assert.equal(readSaveLimitRecord(storage), null);

  rememberSaveLimit({ userId: 'user-a', previewId: 'preview-123456' }, storage);
  assert.equal(readSaveLimit({ userId: 'user-a', previewId: 'preview-other' }, storage), false);
  assert.equal(storage.getItem(SAVE_PREVIEW_LIMIT_KEY), null);
});

test('creditsAllowSave and accountCanSavePreview detect an upgrade', async () => {
  assert.equal(creditsAllowSave({ unlimited: true, total: 0 }), true);
  assert.equal(creditsAllowSave({ unlimited: false, total: 1 }), true);
  assert.equal(creditsAllowSave({ unlimited: false, total: 0 }), false);

  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(preview)
  });
  rememberSaveLimit({ userId: 'user-a', previewId: preview.previewId }, storage);
  const canSave = await accountCanSavePreview({
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async (url) => {
      assert.match(url, /\/api\/v3\/credits$/);
      return { ok: true, json: async () => ({ unlimited: true, total: 0 }) };
    }
  });
  assert.equal(canSave, true);
  clearSaveLimit(storage);
  assert.equal(readSaveLimit({ userId: 'user-a', previewId: preview.previewId }, storage), false);
});

test('missing preview fails before any request', async () => {
  let called = 0;
  const result = await saveWizardPreview({
    storage: memoryStorage(),
    token: 'tok',
    apiBase: 'https://api.example',
    fetchImpl: async () => {
      called += 1;
      return { ok: true, status: 201, json: async () => ({ specId: 'x' }) };
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.message, SAVE_FAILED_MESSAGE);
  assert.equal(called, 0);
});

test('saving and failure status stay compact', () => {
  assert.match(previewSaveStatusHtml({ saving: true }), /Saving your Spec/);
  assert.match(previewSaveStatusHtml({ saving: true }), new RegExp(SAVING_MESSAGE));
  const failed = previewSaveStatusHtml({ error: SAVE_FAILED_MESSAGE });
  assert.match(failed, /Could not save your Spec/);
  assert.match(failed, /Try again/);
  assert.match(failed, /preview-save-retry/);
  const limited = previewSaveStatusHtml({ limit: true, error: FREE_LIMIT_MESSAGE });
  assert.match(limited, /You have used your free spec/);
  assert.match(limited, /See Pro plan/);
  assert.match(limited, /Save again/);
  assert.match(limited, /preview-save-again/);
  assert.match(limited, new RegExp(PRO_PLAN_HREF.replace(/\./g, '\\.')));
  assert.doesNotMatch(limited, /Try again/);
  assert.equal(previewSaveStatusHtml({}), '');
});
