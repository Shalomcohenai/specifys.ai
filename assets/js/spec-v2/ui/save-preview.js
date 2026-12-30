/**
 * Save the Spec a visitor already previewed. Does not regenerate.
 */

export const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';
export const SAVE_PREVIEW_ERROR_KEY = 'specifys_wizard_preview_save_error';
export const SAVE_PREVIEW_LIMIT_KEY = 'specifys_wizard_preview_save_limit';
export const SAVING_MESSAGE = 'Saving your Spec…';
export const SAVE_FAILED_MESSAGE = 'Could not save your Spec.';
export const FREE_LIMIT_MESSAGE = 'You have used your free spec. Your preview is still here.';
export const PRO_PLAN_HREF = '/pages/pricing.html';

const PREVIEW_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

function storageOrNull(storage) {
  if (storage) return storage;
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

export function readStoredPreview(storage) {
  const store = storageOrNull(storage);
  try {
    const raw = store?.getItem?.(WIZARD_PREVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSaveLimit(storage) {
  const store = storageOrNull(storage);
  try {
    store?.removeItem?.(SAVE_PREVIEW_LIMIT_KEY);
    if (store?.getItem?.(SAVE_PREVIEW_ERROR_KEY) === FREE_LIMIT_MESSAGE) {
      store.removeItem(SAVE_PREVIEW_ERROR_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function clearStoredPreview(storage) {
  const store = storageOrNull(storage);
  try {
    store?.removeItem?.(WIZARD_PREVIEW_STORAGE_KEY);
    store?.removeItem?.(SAVE_PREVIEW_ERROR_KEY);
    store?.removeItem?.(SAVE_PREVIEW_LIMIT_KEY);
  } catch {
    /* preview stays if storage is blocked */
  }
}

export function rememberSaveError(message, storage) {
  const store = storageOrNull(storage);
  try {
    store?.setItem?.(SAVE_PREVIEW_ERROR_KEY, String(message || SAVE_FAILED_MESSAGE));
  } catch {
    /* ignore */
  }
}

export function readSaveError(storage) {
  const store = storageOrNull(storage);
  try {
    return store?.getItem?.(SAVE_PREVIEW_ERROR_KEY) || '';
  } catch {
    return '';
  }
}

export function readSaveLimitRecord(storage) {
  const store = storageOrNull(storage);
  try {
    const raw = store?.getItem?.(SAVE_PREVIEW_LIMIT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const userId = String(parsed.userId || '').trim();
    const previewId = String(parsed.previewId || '').trim();
    if (!userId || !previewId) return null;
    return { userId, previewId };
  } catch {
    return null;
  }
}

/**
 * Limit flag is scoped to one account + one preview.
 * A new preview or another account clears it.
 */
export function rememberSaveLimit({ userId, previewId } = {}, storage) {
  const uid = String(userId || '').trim();
  const pid = String(previewId || '').trim();
  const store = storageOrNull(storage);
  if (!uid || !pid || !store) return;
  try {
    store.setItem(SAVE_PREVIEW_LIMIT_KEY, JSON.stringify({ userId: uid, previewId: pid }));
    store.setItem(SAVE_PREVIEW_ERROR_KEY, FREE_LIMIT_MESSAGE);
  } catch {
    /* ignore */
  }
}

/**
 * @param {{ userId?: string, previewId?: string }} [scope]
 * @returns {boolean}
 */
export function readSaveLimit(scope = {}, storage) {
  const record = readSaveLimitRecord(storage);
  if (!record) return false;
  const uid = scope.userId != null ? String(scope.userId).trim() : '';
  const pid = scope.previewId != null ? String(scope.previewId).trim() : '';
  if (pid && record.previewId !== pid) {
    clearSaveLimit(storage);
    return false;
  }
  if (uid && record.userId !== uid) {
    clearSaveLimit(storage);
    return false;
  }
  return true;
}

export function creditsAllowSave(credits) {
  if (!credits || typeof credits !== 'object') return false;
  if (credits.unlimited === true) return true;
  const total = Number(credits.total != null ? credits.total : credits.remaining);
  return Number.isFinite(total) && total > 0;
}

/**
 * Plan/credits read only — does not attempt a save.
 * @returns {Promise<boolean>}
 */
export async function accountCanSavePreview(options = {}) {
  const token = options.token || (options.getToken ? await options.getToken() : '');
  const base = apiBase(options.apiBase);
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!token || !base || !fetchImpl) return false;
  try {
    const res = await fetchImpl(`${base}/api/v3/credits`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      keepalive: true
    });
    if (!res?.ok) return false;
    const data = await res.json().catch(() => null);
    return creditsAllowSave(data);
  } catch {
    return false;
  }
}

function newPreviewId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `prev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function ensurePreviewId(preview, storage) {
  if (!preview || typeof preview !== 'object') return null;
  const current = String(preview?.previewId || preview?.metadata?.previewId || '').trim();
  const previewId = PREVIEW_ID_RE.test(current) ? current : newPreviewId();
  const next = {
    ...preview,
    previewId,
    metadata: {
      ...(preview?.metadata && typeof preview.metadata === 'object' ? preview.metadata : {}),
      previewId
    }
  };
  const store = storageOrNull(storage);
  try {
    store?.setItem?.(WIZARD_PREVIEW_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

function apiBase(explicit) {
  if (explicit) return String(explicit).replace(/\/$/, '');
  const fromWindow =
    (typeof window !== 'undefined' && (window.getApiBaseUrl?.() || window.API_BASE_URL || window.BACKEND_URL)) ||
    '';
  return String(fromWindow || '').replace(/\/$/, '');
}

function limitReached(status, payload) {
  const code = String(payload?.error?.code || payload?.code || '').toUpperCase();
  return status === 402 || code === 'INSUFFICIENT_CREDITS';
}

/**
 * @returns {Promise<{ ok: true, specId: string, viewerUrl: string } | { ok: false, limit: boolean, message: string }>}
 */
export async function saveWizardPreview(options = {}) {
  const storage = storageOrNull(options.storage);
  const raw = readStoredPreview(storage) || options.preview;
  if (!raw || typeof raw !== 'object') {
    return { ok: false, limit: false, message: SAVE_FAILED_MESSAGE };
  }
  const preview = ensurePreviewId(raw, storage);
  if (!preview) {
    return { ok: false, limit: false, message: SAVE_FAILED_MESSAGE };
  }
  const token = options.token || (options.getToken ? await options.getToken() : '');
  const base = apiBase(options.apiBase);
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!token || !base || !fetchImpl) {
    const message = SAVE_FAILED_MESSAGE;
    rememberSaveError(message, storage);
    return { ok: false, limit: false, message };
  }

  try {
    const res = await fetchImpl(`${base}/api/v2/spec/save-preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        previewId: preview.previewId,
        specV2: preview
      })
    });
    const data = await res.json().catch(() => ({}));
    if (limitReached(res.status, data)) {
      rememberSaveLimit(
        { userId: options.userId, previewId: preview.previewId },
        storage
      );
      return { ok: false, limit: true, message: FREE_LIMIT_MESSAGE };
    }
    if (!res.ok || !data?.specId) {
      rememberSaveError(SAVE_FAILED_MESSAGE, storage);
      return { ok: false, limit: false, message: SAVE_FAILED_MESSAGE };
    }
    clearStoredPreview(storage);
    return {
      ok: true,
      specId: data.specId,
      viewerUrl: data.viewerUrl || `/pages/spec-v2.html?id=${encodeURIComponent(data.specId)}`
    };
  } catch {
    rememberSaveError(SAVE_FAILED_MESSAGE, storage);
    return { ok: false, limit: false, message: SAVE_FAILED_MESSAGE };
  }
}

export function previewRetryHref() {
  return '/pages/spec-v2.html?preview=wizard';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Compact save status. The header keeps the only sign-in button. */
export function previewSaveStatusHtml({ saving = false, error = '', limit = false } = {}) {
  if (saving) {
    return `<div class="s2-preview-save-status" data-testid="preview-save-status" role="status"><p>${escapeHtml(SAVING_MESSAGE)}</p></div>`;
  }
  if (!error && !limit) return '';
  const message = limit || error === FREE_LIMIT_MESSAGE ? FREE_LIMIT_MESSAGE : error;
  if (limit || error === FREE_LIMIT_MESSAGE) {
    return `<div class="s2-preview-save-status" data-testid="preview-save-status" role="status"><p>${escapeHtml(message)}</p><span class="s2-preview-save-status__actions"><a class="s2-btn s2-btn-primary" href="${escapeHtml(PRO_PLAN_HREF)}" data-testid="preview-save-pro">See Pro plan</a><button type="button" class="s2-btn" data-action="retry-save-preview" data-testid="preview-save-again">Save again</button></span></div>`;
  }
  return `<div class="s2-preview-save-status" data-testid="preview-save-status" role="status"><p>${escapeHtml(message)}</p><button type="button" class="s2-btn s2-btn-primary" data-action="retry-save-preview" data-testid="preview-save-retry">Try again</button></div>`;
}
