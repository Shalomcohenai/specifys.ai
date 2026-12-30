import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_LIMIT_MESSAGE,
  PRO_PLAN_HREF,
  SAVE_FAILED_MESSAGE,
  SAVE_PREVIEW_LIMIT_KEY,
  SAVING_MESSAGE,
  WIZARD_PREVIEW_STORAGE_KEY,
  previewSaveStatusHtml,
  readSaveLimit,
  readStoredPreview,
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

test('free limit keeps the preview and says so plainly', async () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(preview)
  });
  const result = await saveWizardPreview({
    storage,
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
  assert.equal(readSaveLimit(storage), true);
  assert.equal(storage.getItem(SAVE_PREVIEW_LIMIT_KEY), '1');
  assert.equal(readStoredPreview(storage).screens[1].name, 'Walk-in list');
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
  assert.match(limited, new RegExp(PRO_PLAN_HREF.replace(/\./g, '\\.')));
  assert.doesNotMatch(limited, /Try again/);
  assert.equal(previewSaveStatusHtml({}), '');
});
