/**
 * Public read-only shared-spec viewer.
 * Loads GET /api/shared/:token from ?share=<token> (or ?token=).
 * Isolated — does not patch spec-viewer-main.js.
 */

function getApiBaseUrl() {
  return (
    (typeof window.getApiBaseUrl === 'function' && window.getApiBaseUrl()) ||
    window.API_BASE_URL ||
    window.BACKEND_URL ||
    ''
  );
}

function getShareToken() {
  const params = new URLSearchParams(window.location.search);
  return params.get('share') || params.get('token') || '';
}

function parseSection(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'object') return value;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return { _raw: value };
    }
  }
  return null;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderList(items) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<ul>${items.map((item) => `<li>${escapeHtml(typeof item === 'string' ? item : JSON.stringify(item))}</li>`).join('')}</ul>`;
}

function renderOverview(overview) {
  if (!overview) return '<p class="shared-muted">No overview in this share.</p>';
  const o = overview.overview && typeof overview.overview === 'object' ? overview.overview : overview;
  const parts = [];
  if (o.ideaSummary) parts.push(`<p>${escapeHtml(o.ideaSummary)}</p>`);
  if (o.problemStatement) {
    parts.push('<h3>Problem</h3>', `<p>${escapeHtml(o.problemStatement)}</p>`);
  }
  if (o.valueProposition) {
    parts.push('<h3>Value proposition</h3>', `<p>${escapeHtml(o.valueProposition)}</p>`);
  }
  if (Array.isArray(o.coreFeaturesOverview) && o.coreFeaturesOverview.length) {
    parts.push('<h3>Core features</h3>', renderList(o.coreFeaturesOverview));
  }
  if (Array.isArray(o.personas) && o.personas.length) {
    parts.push('<h3>Personas</h3>');
    for (const p of o.personas) {
      parts.push(
        `<div class="shared-block"><strong>${escapeHtml(p.name || 'Persona')}</strong>` +
          (p.role ? ` — ${escapeHtml(p.role)}` : '') +
          (p.jtbd ? `<p>${escapeHtml(p.jtbd)}</p>` : '') +
          '</div>'
      );
    }
  }
  return parts.join('\n') || '<p class="shared-muted">Overview is empty.</p>';
}

function renderTechnical(technical) {
  if (!technical) return '<p class="shared-muted">No technical section in this share.</p>';
  const t = technical.technical && typeof technical.technical === 'object' ? technical.technical : technical;
  const stack = t.techStack || {};
  const lines = Object.entries(stack)
    .filter(([, v]) => v)
    .map(([k, v]) => `<li><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</li>`);
  return lines.length
    ? `<h3>Tech stack</h3><ul>${lines.join('')}</ul>`
    : '<p class="shared-muted">Technical details are limited in this share.</p>';
}

function showState(el, html) {
  if (el) el.innerHTML = html;
}

export async function loadSharedSpec(token, { apiBaseUrl } = {}) {
  const base = (apiBaseUrl || getApiBaseUrl()).replace(/\/$/, '');
  const res = await fetch(`${base}/api/shared/${encodeURIComponent(token)}`);
  if (res.status === 404) {
    const err = new Error('not_found');
    err.code = 'not_found';
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`request_failed_${res.status}`);
    err.code = 'request_failed';
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return data.spec || data;
}

export function renderSharedSpec(spec, roots = {}) {
  const titleEl = roots.titleEl || document.querySelector('[data-shared-title]');
  const overviewEl = roots.overviewEl || document.querySelector('[data-shared-overview]');
  const technicalEl = roots.technicalEl || document.querySelector('[data-shared-technical]');
  const bannerEl = roots.bannerEl || document.querySelector('[data-shared-banner]');

  if (titleEl) titleEl.textContent = spec.title || 'Shared specification';
  if (bannerEl) {
    bannerEl.hidden = false;
    bannerEl.textContent = 'Read-only shared view';
  }
  showState(overviewEl, renderOverview(parseSection(spec.overview) || spec.overview));
  showState(technicalEl, renderTechnical(parseSection(spec.technical) || spec.technical));
}

export function showNotFoundState(roots = {}) {
  const main = roots.mainEl || document.querySelector('[data-shared-main]');
  const titleEl = roots.titleEl || document.querySelector('[data-shared-title]');
  if (titleEl) titleEl.textContent = 'Share link unavailable';
  if (main) {
    main.innerHTML = `
      <div class="shared-empty" role="status">
        <h2>Link not found or revoked</h2>
        <p>This share link is invalid, expired, or was revoked by the owner.</p>
      </div>
    `;
  }
}

export async function initSharedSpecViewer(options = {}) {
  const token = options.token || getShareToken();
  const loadingEl = document.querySelector('[data-shared-loading]');
  if (!token) {
    if (loadingEl) loadingEl.hidden = true;
    showNotFoundState(options.roots);
    return { ok: false, reason: 'missing_token' };
  }
  try {
    const spec = await loadSharedSpec(token, options);
    if (loadingEl) loadingEl.hidden = true;
    renderSharedSpec(spec, options.roots);
    return { ok: true, spec };
  } catch (err) {
    if (loadingEl) loadingEl.hidden = true;
    showNotFoundState(options.roots);
    return { ok: false, reason: err.code || 'error', error: err };
  }
}

function shouldAutoboot() {
  const body = typeof document !== 'undefined' ? document.body : null;
  if (!body) return false;
  return (
    body.dataset?.sharedAutoboot === 'true' ||
    body.classList?.contains('shared-spec-page')
  );
}

function autoboot() {
  if (!shouldAutoboot()) return;
  initSharedSpecViewer();
}

if (typeof window !== 'undefined') {
  window.SharedSpecViewer = {
    initSharedSpecViewer,
    loadSharedSpec,
    renderSharedSpec,
    showNotFoundState,
    getShareToken
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoboot);
  } else {
    autoboot();
  }
}

export default {
  initSharedSpecViewer,
  loadSharedSpec,
  renderSharedSpec,
  showNotFoundState,
  getShareToken
};
