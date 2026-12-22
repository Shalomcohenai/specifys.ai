/**
 * Opt-in read-only share link modal / controller helper.
 * Enable share → copy URL → 1-click revoke.
 *
 * Isolated from spec-viewer-main.js. Exposes window.ShareModal when loaded in a browser.
 */

const STYLE_ID = 'share-link-modal-styles';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .share-link-overlay {
      position: fixed; inset: 0; z-index: 10050;
      background: rgba(20, 16, 12, 0.45);
      display: flex; align-items: center; justify-content: center;
      padding: 1rem;
    }
    .share-link-overlay[hidden] { display: none; }
    .share-link-dialog {
      width: min(520px, 100%);
      background: #fffaf6; color: #2a2118;
      border: 1px solid #e6d5c4; border-radius: 14px;
      box-shadow: 0 18px 48px rgba(42, 33, 24, 0.18);
      font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    }
    .share-link-header, .share-link-footer {
      display: flex; align-items: center; justify-content: space-between;
      gap: 0.75rem; padding: 1rem 1.25rem;
      border-bottom: 1px solid #efdfd0;
    }
    .share-link-footer { border-bottom: 0; border-top: 1px solid #efdfd0; flex-wrap: wrap; }
    .share-link-header h2 { margin: 0; font-size: 1.15rem; font-weight: 700; }
    .share-link-body { padding: 1rem 1.25rem 1.25rem; }
    .share-link-intro { margin: 0 0 1rem; color: #5c4c3c; line-height: 1.5; }
    .share-link-url-row { display: flex; gap: 0.5rem; }
    .share-link-url {
      flex: 1; min-width: 0; padding: 0.55rem 0.7rem;
      border: 1px solid #e6d5c4; border-radius: 8px; background: #fff;
      font: inherit; font-size: 0.88rem;
    }
    .share-link-btn, .share-link-close {
      appearance: none; border: 1px solid #d9c3ae; background: #fff;
      color: #2a2118; border-radius: 8px; padding: 0.45rem 0.8rem;
      font: inherit; font-size: 0.92rem; cursor: pointer;
    }
    .share-link-btn-primary { background: #e8590c; border-color: #e8590c; color: #fff; }
    .share-link-btn-danger { background: #fff; border-color: #d9a090; color: #a33b1f; }
    .share-link-btn:hover, .share-link-close:hover { background: #f7ebe1; }
    .share-link-btn-primary:hover { background: #d94801; }
    .share-link-status { min-height: 1.2rem; margin: 0.75rem 0 0; font-size: 0.88rem; color: #2f6f3e; }
    .share-link-status[data-tone="error"] { color: #a33b1f; }
    .share-link-empty { color: #7a6552; font-size: 0.92rem; }
  `;
  document.head.appendChild(style);
}

function getApiBaseUrl() {
  if (typeof window === 'undefined') return '';
  return (
    (typeof window.getApiBaseUrl === 'function' && window.getApiBaseUrl()) ||
    window.API_BASE_URL ||
    window.BACKEND_URL ||
    ''
  );
}

async function getIdToken() {
  const user = typeof window !== 'undefined' && window.auth && window.auth.currentUser;
  if (!user || typeof user.getIdToken !== 'function') {
    throw new Error('Sign in to manage share links');
  }
  return user.getIdToken();
}

async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

/**
 * Low-level API helpers (also useful without the modal).
 */
export async function enableShareLink(specId, { apiBaseUrl, getToken } = {}) {
  const base = (apiBaseUrl || getApiBaseUrl()).replace(/\/$/, '');
  const token = getToken ? await getToken() : await getIdToken();
  const res = await fetch(`${base}/api/specs/${encodeURIComponent(specId)}/share`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to enable share (${res.status})`);
  }
  return data;
}

export async function revokeShareLink(specId, { apiBaseUrl, getToken } = {}) {
  const base = (apiBaseUrl || getApiBaseUrl()).replace(/\/$/, '');
  const token = getToken ? await getToken() : await getIdToken();
  const res = await fetch(`${base}/api/specs/${encodeURIComponent(specId)}/share`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to revoke share (${res.status})`);
  }
  return data;
}

/**
 * @param {object} options
 * @param {() => string} options.getSpecId
 * @param {() => string|null} [options.getExistingShareUrl]
 * @param {(state: object) => void} [options.onChange]
 */
export function createShareModal(options = {}) {
  if (typeof document === 'undefined') {
    throw new Error('createShareModal requires a DOM');
  }
  ensureStyles();

  const getSpecId = typeof options.getSpecId === 'function' ? options.getSpecId : () => options.specId;
  const mount = options.mount || document.body;
  let currentUrl = options.initialUrl || null;

  const overlay = document.createElement('div');
  overlay.className = 'share-link-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Share read-only link');
  overlay.innerHTML = `
    <div class="share-link-dialog">
      <div class="share-link-header">
        <h2>Share link</h2>
        <button type="button" class="share-link-close" data-action="close" aria-label="Close">Close</button>
      </div>
      <div class="share-link-body">
        <p class="share-link-intro">Create an opt-in read-only link. Anyone with the URL can view a sanitized copy of this spec — not edit it. Revoke anytime.</p>
        <div data-active-panel hidden>
          <div class="share-link-url-row">
            <input class="share-link-url" data-url readonly aria-label="Share URL" />
            <button type="button" class="share-link-btn" data-action="copy">Copy</button>
          </div>
        </div>
        <p class="share-link-empty" data-empty-panel>No active share link.</p>
        <p class="share-link-status" data-status aria-live="polite"></p>
      </div>
      <div class="share-link-footer">
        <button type="button" class="share-link-btn share-link-btn-danger" data-action="revoke">Revoke</button>
        <button type="button" class="share-link-btn share-link-btn-primary" data-action="enable">Enable share link</button>
      </div>
    </div>
  `;
  mount.appendChild(overlay);

  const urlInput = overlay.querySelector('[data-url]');
  const activePanel = overlay.querySelector('[data-active-panel]');
  const emptyPanel = overlay.querySelector('[data-empty-panel]');
  const statusEl = overlay.querySelector('[data-status]');
  const revokeBtn = overlay.querySelector('[data-action="revoke"]');

  function setStatus(message, tone = 'ok') {
    statusEl.textContent = message || '';
    statusEl.dataset.tone = tone;
  }

  function syncUi() {
    const existing =
      currentUrl ||
      (typeof options.getExistingShareUrl === 'function' ? options.getExistingShareUrl() : null);
    currentUrl = existing || currentUrl;
    if (currentUrl) {
      urlInput.value = absoluteShareUrl(currentUrl);
      activePanel.hidden = false;
      emptyPanel.hidden = true;
      revokeBtn.disabled = false;
    } else {
      urlInput.value = '';
      activePanel.hidden = true;
      emptyPanel.hidden = false;
      revokeBtn.disabled = true;
    }
  }

  function absoluteShareUrl(url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
    }
    return url;
  }

  async function enable() {
    const specId = getSpecId();
    if (!specId) throw new Error('Missing spec id');
    setStatus('Creating share link…');
    const data = await enableShareLink(specId, options);
    currentUrl = data.url || (data.share && data.share.url) || null;
    if (typeof options.onChange === 'function') {
      options.onChange({ enabled: true, token: data.token, url: currentUrl });
    }
    syncUi();
    setStatus('Share link enabled');
    return data;
  }

  async function revoke() {
    const specId = getSpecId();
    if (!specId) throw new Error('Missing spec id');
    setStatus('Revoking…');
    const data = await revokeShareLink(specId, options);
    currentUrl = null;
    if (typeof options.onChange === 'function') {
      options.onChange({ enabled: false, token: null, url: null });
    }
    syncUi();
    setStatus('Share link revoked');
    return data;
  }

  async function copy() {
    const value = urlInput.value || absoluteShareUrl(currentUrl);
    if (!value) throw new Error('No share link to copy');
    await copyText(value);
    setStatus('Copied share URL');
  }

  async function onClick(event) {
    const btn = event.target.closest('button');
    if (!btn) {
      if (event.target === overlay) close();
      return;
    }
    const action = btn.getAttribute('data-action');
    try {
      if (action === 'close') close();
      else if (action === 'enable') await enable();
      else if (action === 'revoke') await revoke();
      else if (action === 'copy') await copy();
    } catch (err) {
      setStatus(err.message || 'Something went wrong', 'error');
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && !overlay.hidden) close();
  }

  function open() {
    syncUi();
    setStatus('');
    overlay.hidden = false;
  }

  function close() {
    overlay.hidden = true;
  }

  function destroy() {
    overlay.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKeydown);
    overlay.remove();
  }

  overlay.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);

  return {
    open,
    close,
    destroy,
    enable,
    revoke,
    copy,
    setUrl(url) {
      currentUrl = url;
      syncUi();
    },
    el: overlay
  };
}

const api = {
  createShareModal,
  enableShareLink,
  revokeShareLink
};

if (typeof window !== 'undefined') {
  window.ShareModal = api;
}

export default api;
