/**
 * Sprint 2 WP5 — Interactive Workspace Templates gallery / picker.
 *
 * Compatible with:
 * - Browser ES modules / Vite (`import { ... } from '.../workspace-templates.js'`)
 * - Node unit tests (`node --test`, JSON import attributes)
 * - Classic script consumers via `globalThis.SpecifysWorkspaceTemplates`
 *
 * Isolation: self-contained under assets/js/features/workspace/ + assets/data/.
 * Does not patch shared layouts/pages — Product & UX Workspace Hub can mount
 * `mountWorkspaceTemplateGallery(el, options)` when ready.
 */

import templatesCatalog from '../../../data/workspace-templates.json' with { type: 'json' };

const STORAGE_KEY = 'specifys_workspace_template_clone';
const STYLE_ID = 'specifys-workspace-templates-styles';

/** @type {object|null} */
let catalogCache = null;

function getCatalog() {
  if (catalogCache) return catalogCache;
  const raw = templatesCatalog && templatesCatalog.default ? templatesCatalog.default : templatesCatalog;
  catalogCache = raw && typeof raw === 'object' ? raw : { version: 1, templates: [] };
  return catalogCache;
}

function getAllTemplates() {
  const catalog = getCatalog();
  return Array.isArray(catalog.templates) ? catalog.templates.slice() : [];
}

function getTemplateById(id) {
  if (!id) return null;
  const needle = String(id).toLowerCase();
  return getAllTemplates().find((t) => {
    return t && (String(t.id).toLowerCase() === needle || String(t.slug || '').toLowerCase() === needle);
  }) || null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trackSafe(methodName, ...args) {
  try {
    const tracker = typeof globalThis !== 'undefined' ? globalThis.analyticsTracker : null;
    if (tracker && typeof tracker[methodName] === 'function') {
      const result = tracker[methodName](...args);
      if (result && typeof result.catch === 'function') {
        result.catch(function () { /* never break UI */ });
      }
      return result;
    }
    if (tracker && typeof tracker.trackCanonicalEvent === 'function') {
      const eventName = methodName
        .replace(/^track/, '')
        .replace(/([A-Z])/g, '_$1')
        .replace(/^_/, '')
        .toLowerCase();
      // Fallback only when a dedicated helper is missing — prefer named helpers.
      if (eventName && args[0] && typeof args[0] === 'object') {
        return tracker.trackCanonicalEvent(eventName, args[0]);
      }
    }
  } catch (_) {
    /* analytics failures must never break UI */
  }
  return Promise.resolve();
}

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .swt-gallery { display: grid; gap: 1.25rem; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
    .swt-card {
      display: flex; flex-direction: column; gap: 0.75rem; padding: 1.25rem 1.35rem;
      border: 1px solid rgba(15, 23, 42, 0.12); border-radius: 16px;
      background: linear-gradient(165deg, rgba(255,255,255,0.96), rgba(248,250,252,0.92));
      color: #0f172a; min-height: 100%;
    }
    .swt-card__eyebrow { font-size: 0.75rem; letter-spacing: 0.04em; text-transform: uppercase; color: #64748b; margin: 0; }
    .swt-card__title { font-size: 1.15rem; line-height: 1.3; margin: 0; font-weight: 700; }
    .swt-card__subtitle { margin: 0; color: #334155; font-size: 0.95rem; line-height: 1.45; flex: 1; }
    .swt-card__tags { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0; padding: 0; list-style: none; }
    .swt-card__tags li {
      font-size: 0.72rem; padding: 0.2rem 0.5rem; border-radius: 6px;
      background: rgba(15, 23, 42, 0.06); color: #475569;
    }
    .swt-card__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.35rem; }
    .swt-btn {
      appearance: none; border: 1px solid transparent; border-radius: 10px; cursor: pointer;
      font: inherit; font-size: 0.875rem; font-weight: 600; padding: 0.55rem 0.9rem;
    }
    .swt-btn--primary { background: #0f766e; color: #fff; }
    .swt-btn--primary:hover, .swt-btn--primary:focus-visible { background: #0d9488; }
    .swt-btn--ghost { background: transparent; border-color: rgba(15, 23, 42, 0.18); color: #0f172a; }
    .swt-btn--ghost:hover, .swt-btn--ghost:focus-visible { background: rgba(15, 23, 42, 0.04); }
    .swt-btn--small { padding: 0.35rem 0.65rem; font-size: 0.8rem; }
    .swt-modal[hidden] { display: none; }
    .swt-modal {
      position: fixed; inset: 0; z-index: 10050; display: grid; place-items: center; padding: 1rem;
    }
    .swt-modal__backdrop { position: absolute; inset: 0; background: rgba(2, 6, 23, 0.62); }
    .swt-modal__dialog {
      position: relative; width: min(920px, 96vw); max-height: min(88vh, 900px);
      overflow: hidden; display: flex; flex-direction: column;
      background: #fff; color: #0f172a; border-radius: 18px;
      border: 1px solid rgba(15, 23, 42, 0.1); box-shadow: 0 24px 64px rgba(2, 6, 23, 0.28);
    }
    .swt-modal__header {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem;
      padding: 1.1rem 1.35rem; border-bottom: 1px solid rgba(15, 23, 42, 0.08);
    }
    .swt-modal__header h2 { margin: 0; font-size: 1.25rem; }
    .swt-modal__header p { margin: 0.35rem 0 0; color: #475569; font-size: 0.92rem; }
    .swt-modal__close {
      appearance: none; border: 0; background: transparent; cursor: pointer;
      font-size: 1.4rem; line-height: 1; color: #64748b; padding: 0.25rem;
    }
    .swt-modal__body { overflow: auto; padding: 1.1rem 1.35rem 1.5rem; display: grid; gap: 1.25rem; }
    .swt-section h3 { margin: 0 0 0.5rem; font-size: 1rem; }
    .swt-section p, .swt-section li { color: #334155; line-height: 1.5; }
    .swt-metrics, .swt-req-meta { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.5rem 0 0; padding: 0; list-style: none; }
    .swt-metrics li, .swt-req-meta li, .swt-pill {
      font-size: 0.75rem; padding: 0.25rem 0.55rem; border-radius: 999px;
      background: rgba(15, 118, 110, 0.1); color: #115e59;
    }
    .swt-req, .swt-task {
      border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 12px; padding: 0.85rem 1rem; margin-top: 0.65rem;
      background: #f8fafc;
    }
    .swt-req h4, .swt-task h4 { margin: 0 0 0.35rem; font-size: 0.95rem; }
    .swt-req ul, .swt-arch ul { margin: 0.4rem 0 0; padding-left: 1.1rem; }
    .swt-task__prompt {
      margin-top: 0.65rem; padding: 0.75rem; border-radius: 10px;
      background: #0f172a; color: #e2e8f0; font-size: 0.8rem; line-height: 1.45;
      white-space: pre-wrap; word-break: break-word;
    }
    .swt-task__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.55rem; }
    .swt-toast {
      position: fixed; bottom: 1.25rem; left: 50%; transform: translateX(-50%);
      background: #0f172a; color: #fff; padding: 0.65rem 1rem; border-radius: 999px;
      font-size: 0.85rem; z-index: 10060; opacity: 0; pointer-events: none;
      transition: opacity 160ms ease;
    }
    .swt-toast.is-visible { opacity: 1; }
    @media (max-width: 640px) {
      .swt-card__actions { flex-direction: column; }
      .swt-btn { width: 100%; }
    }
  `;
  document.head.appendChild(style);
}

function showToast(message) {
  if (typeof document === 'undefined') return;
  try {
    let toast = document.getElementById('swt-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'swt-toast';
      toast.className = 'swt-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    if (toast.classList && typeof toast.classList.add === 'function') {
      toast.classList.add('is-visible');
      clearTimeout(showToast._timer);
      showToast._timer = setTimeout(() => {
        try {
          toast.classList.remove('is-visible');
        } catch (_) {
          /* ignore */
        }
      }, 2200);
    }
  } catch (_) {
    /* toast is best-effort */
  }
}

function renderOverviewHtml(overview) {
  if (!overview) return '<p>No overview available.</p>';
  const metrics = Array.isArray(overview.success_metrics)
    ? overview.success_metrics.map((m) => `<li>${escapeHtml(m)}</li>`).join('')
    : '';
  return `
    <div class="swt-section" data-section="overview">
      <h3>Overview</h3>
      <p><strong>Problem.</strong> ${escapeHtml(overview.problem)}</p>
      <p><strong>Target audience.</strong> ${escapeHtml(overview.target_audience)}</p>
      <p><strong>Core value prop.</strong> ${escapeHtml(overview.core_value_prop)}</p>
      ${metrics ? `<p><strong>Success metrics</strong></p><ul class="swt-metrics">${metrics}</ul>` : ''}
    </div>
  `;
}

function renderRequirementsHtml(requirements) {
  const items = Array.isArray(requirements) ? requirements : [];
  const body = items.map((req) => {
    const criteria = Array.isArray(req.acceptance_criteria)
      ? req.acceptance_criteria.map((c) => `<li>${escapeHtml(c)}</li>`).join('')
      : '';
    return `
      <article class="swt-req" data-requirement-id="${escapeHtml(req.id)}">
        <h4>${escapeHtml(req.id)} — ${escapeHtml(req.title)}</h4>
        <ul class="swt-req-meta">
          <li>Status: ${escapeHtml(req.status)}</li>
          <li>Priority: ${escapeHtml(req.priority)}</li>
        </ul>
        <p>${escapeHtml(req.description)}</p>
        ${criteria ? `<p><strong>Acceptance criteria</strong></p><ul>${criteria}</ul>` : ''}
      </article>
    `;
  }).join('');
  return `<div class="swt-section" data-section="requirements"><h3>Requirements</h3>${body}</div>`;
}

function renderArchitectureHtml(architecture) {
  if (!architecture) return '';
  const stack = Array.isArray(architecture.stack)
    ? architecture.stack.map((s) => `<li>${escapeHtml(s)}</li>`).join('')
    : '';
  const entities = Array.isArray(architecture.data_model)
    ? architecture.data_model.map((e) => {
      const fields = Array.isArray(e.fields) ? e.fields.join(', ') : '';
      return `<li><strong>${escapeHtml(e.entity)}</strong> — ${escapeHtml(fields)}</li>`;
    }).join('')
    : '';
  const integrations = Array.isArray(architecture.integrations)
    ? architecture.integrations.map((i) => `<li>${escapeHtml(i)}</li>`).join('')
    : '';
  const decisions = Array.isArray(architecture.key_decisions)
    ? architecture.key_decisions.map((d) => `<li>${escapeHtml(d)}</li>`).join('')
    : '';
  return `
    <div class="swt-section swt-arch" data-section="architecture">
      <h3>Architecture</h3>
      <p>${escapeHtml(architecture.summary)}</p>
      ${stack ? `<p><strong>Stack</strong></p><ul>${stack}</ul>` : ''}
      ${entities ? `<p><strong>Data model</strong></p><ul>${entities}</ul>` : ''}
      ${integrations ? `<p><strong>Integrations</strong></p><ul>${integrations}</ul>` : ''}
      ${decisions ? `<p><strong>Key decisions</strong></p><ul>${decisions}</ul>` : ''}
    </div>
  `;
}

function renderTasksHtml(tasks, templateId) {
  const items = Array.isArray(tasks) ? tasks : [];
  const body = items.map((task) => {
    const links = Array.isArray(task.linked_requirements)
      ? task.linked_requirements.map((id) => `<span class="swt-pill">${escapeHtml(id)}</span>`).join(' ')
      : '';
    return `
      <article class="swt-task" data-task-id="${escapeHtml(task.id)}">
        <h4>${escapeHtml(task.id)} — ${escapeHtml(task.title)}</h4>
        <p>${escapeHtml(task.description)}</p>
        ${links ? `<div>${links}</div>` : ''}
        <pre class="swt-task__prompt">${escapeHtml(task.agent_prompt)}</pre>
        <div class="swt-task__actions">
          <button type="button" class="swt-btn swt-btn--ghost swt-btn--small swt-copy-prompt"
            data-template-id="${escapeHtml(templateId)}"
            data-task-id="${escapeHtml(task.id)}">Copy agent prompt</button>
        </div>
      </article>
    `;
  }).join('');
  return `<div class="swt-section" data-section="dev-tasks"><h3>Dev Tasks</h3>${body}</div>`;
}

function buildPreviewHtml(template) {
  return `
    ${renderOverviewHtml(template.overview)}
    ${renderRequirementsHtml(template.requirements)}
    ${renderArchitectureHtml(template.architecture)}
    ${renderTasksHtml(template.dev_tasks, template.id)}
  `;
}

async function copyText(text) {
  const value = String(text || '');
  if (!value) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (_) {
    /* fall through */
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

function storeClonePayload(template) {
  const payload = {
    templateId: template.id,
    clonedAt: new Date().toISOString(),
    template
  };
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    }
  } catch (_) {
    /* ignore storage failures */
  }
  return payload;
}

function loadClonePayload() {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function clearClonePayload() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch (_) {
    /* ignore */
  }
}

/**
 * Clone handler — stores payload and invokes optional callback / navigation.
 * @param {object} template
 * @param {{ onClone?: Function, navigateOnClone?: boolean|string }} [options]
 */
function cloneTemplateIntoWorkspace(template, options = {}) {
  if (!template) return null;
  const payload = storeClonePayload(template);
  trackSafe('trackTemplateCloned', template.id, {
    template_name: template.name,
    category: template.category
  });
  try {
    if (typeof options.onClone === 'function') {
      options.onClone(payload, template);
    }
  } catch (_) {
    /* consumer callback errors should not break gallery */
  }
  if (options.navigateOnClone) {
    const dest = typeof options.navigateOnClone === 'string'
      ? options.navigateOnClone
      : '/pages/planning.html?fromTemplate=' + encodeURIComponent(template.id);
    try {
      if (typeof window !== 'undefined' && window.location) {
        window.location.assign(dest);
      }
    } catch (_) {
      /* ignore */
    }
  }
  return payload;
}

function closePreviewModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  const dialog = modal.querySelector('.swt-modal__dialog');
  if (dialog) dialog.innerHTML = '';
}

function openPreviewModal(host, template, options = {}) {
  if (typeof document === 'undefined' || !host || !template) return null;
  ensureStyles();

  let modal = host.querySelector('.swt-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.className = 'swt-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.hidden = true;
    host.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="swt-modal__backdrop" data-swt-close="1"></div>
    <div class="swt-modal__dialog" role="document">
      <header class="swt-modal__header">
        <div>
          <p class="swt-card__eyebrow">${escapeHtml(template.category || 'Workspace template')}</p>
          <h2 id="swt-modal-title">${escapeHtml(template.title || template.name)}</h2>
          <p>${escapeHtml(template.subtitle || template.shortDesc || '')}</p>
        </div>
        <div class="swt-card__actions">
          <button type="button" class="swt-btn swt-btn--primary" data-swt-clone="${escapeHtml(template.id)}">Clone into My Workspace</button>
          <button type="button" class="swt-modal__close" data-swt-close="1" aria-label="Close preview">&times;</button>
        </div>
      </header>
      <div class="swt-modal__body">
        ${buildPreviewHtml(template)}
      </div>
    </div>
  `;
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  modal.setAttribute('aria-labelledby', 'swt-modal-title');

  trackSafe('trackTemplateExplored', template.id, {
    template_name: template.name,
    category: template.category
  });

  modal.onclick = async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('[data-swt-close]')) {
      closePreviewModal(modal);
      return;
    }

    const cloneBtn = target.closest('[data-swt-clone]');
    if (cloneBtn) {
      // Stop bubbling so the host gallery listener does not clone a second time
      // after closePreviewModal clears the dialog (closest('.swt-modal') then fails).
      if (typeof event.stopPropagation === 'function') event.stopPropagation();
      const id = cloneBtn.getAttribute('data-swt-clone');
      const tpl = getTemplateById(id) || template;
      cloneTemplateIntoWorkspace(tpl, options);
      closePreviewModal(modal);
      showToast('Template ready to clone into your workspace');
      return;
    }

    const copyBtn = target.closest('.swt-copy-prompt');
    if (copyBtn) {
      const taskId = copyBtn.getAttribute('data-task-id');
      const templateId = copyBtn.getAttribute('data-template-id') || template.id;
      const task = (template.dev_tasks || []).find((t) => t.id === taskId);
      const prompt = task && task.agent_prompt ? task.agent_prompt : '';
      const ok = await copyText(prompt);
      if (ok) {
        trackSafe('trackTaskPromptCopied', taskId, {
          template_id: templateId,
          task_title: task ? task.title : undefined
        });
        showToast('Agent prompt copied');
      } else {
        showToast('Could not copy prompt');
      }
    }
  };

  return modal;
}

function renderTemplateCard(template) {
  const tags = Array.isArray(template.tags)
    ? `<ul class="swt-card__tags">${template.tags.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`
    : '';
  const reqCount = Array.isArray(template.requirements) ? template.requirements.length : 0;
  const taskCount = Array.isArray(template.dev_tasks) ? template.dev_tasks.length : 0;
  return `
    <article class="swt-card" data-template-id="${escapeHtml(template.id)}" style="border-top: 3px solid ${escapeHtml(template.accent || '#0f766e')}">
      <p class="swt-card__eyebrow">${escapeHtml(template.category || 'Template')}</p>
      <h3 class="swt-card__title">${escapeHtml(template.name)}</h3>
      <p class="swt-card__subtitle">${escapeHtml(template.shortDesc || template.subtitle || '')}</p>
      ${tags}
      <p class="swt-card__subtitle" style="flex:0;font-size:0.8rem;color:#64748b">${reqCount} requirements · ${taskCount} dev tasks</p>
      <div class="swt-card__actions">
        <button type="button" class="swt-btn swt-btn--ghost" data-swt-explore="${escapeHtml(template.id)}">Explore Live</button>
        <button type="button" class="swt-btn swt-btn--primary" data-swt-clone="${escapeHtml(template.id)}">Clone into My Workspace</button>
      </div>
    </article>
  `;
}

/**
 * Render the interactive template gallery into a host element.
 * @param {Element|string} target
 * @param {{ onClone?: Function, navigateOnClone?: boolean|string, templates?: object[] }} [options]
 * @returns {{ el: Element, templates: object[], destroy: Function }|null}
 */
function mountWorkspaceTemplateGallery(target, options = {}) {
  if (typeof document === 'undefined') return null;
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return null;

  ensureStyles();
  const templates = Array.isArray(options.templates) && options.templates.length
    ? options.templates
    : getAllTemplates();

  el.classList.add('swt-gallery-host');
  el.innerHTML = `
    <div class="swt-gallery" data-swt-gallery="1">
      ${templates.map(renderTemplateCard).join('')}
    </div>
  `;

  const onClick = (event) => {
    const node = event.target;
    if (!(node instanceof Element)) return;
    const exploreBtn = node.closest('[data-swt-explore]');
    if (exploreBtn) {
      const id = exploreBtn.getAttribute('data-swt-explore');
      const template = getTemplateById(id);
      if (template) openPreviewModal(el, template, options);
      return;
    }
    const cloneBtn = node.closest('[data-swt-clone]');
    if (cloneBtn && !cloneBtn.closest('.swt-modal')) {
      const id = cloneBtn.getAttribute('data-swt-clone');
      const template = getTemplateById(id);
      if (template) {
        cloneTemplateIntoWorkspace(template, options);
        showToast('Template ready to clone into your workspace');
      }
    }
  };

  el.addEventListener('click', onClick);

  return {
    el,
    templates,
    destroy() {
      el.removeEventListener('click', onClick);
      el.innerHTML = '';
    }
  };
}

/**
 * Schema integrity helper for tests and runtime validation.
 * @param {object} template
 * @returns {{ ok: boolean, errors: string[] }}
 */
function validateTemplateSchema(template) {
  const errors = [];
  if (!template || typeof template !== 'object') {
    return { ok: false, errors: ['template missing'] };
  }
  if (!template.id) errors.push('missing id');
  if (!template.name) errors.push('missing name');
  if (!template.overview || typeof template.overview !== 'object') {
    errors.push('missing overview');
  } else {
    ['problem', 'target_audience', 'core_value_prop'].forEach((key) => {
      if (!template.overview[key]) errors.push(`overview.${key} missing`);
    });
    if (!Array.isArray(template.overview.success_metrics) || template.overview.success_metrics.length < 1) {
      errors.push('overview.success_metrics missing');
    }
  }

  const reqs = template.requirements;
  if (!Array.isArray(reqs) || reqs.length < 6 || reqs.length > 8) {
    errors.push(`requirements must be 6–8 (got ${Array.isArray(reqs) ? reqs.length : 0})`);
  } else {
    reqs.forEach((req, index) => {
      const expected = `REQ-${String(index + 1).padStart(3, '0')}`;
      if (req.id !== expected) errors.push(`requirement id expected ${expected}, got ${req.id}`);
      ['title', 'description', 'status', 'priority'].forEach((key) => {
        if (!req[key]) errors.push(`${req.id || expected}.${key} missing`);
      });
      if (!Array.isArray(req.acceptance_criteria) || req.acceptance_criteria.length < 1) {
        errors.push(`${req.id || expected}.acceptance_criteria missing`);
      }
    });
  }

  if (!template.architecture || typeof template.architecture !== 'object') {
    errors.push('missing architecture');
  } else {
    if (!template.architecture.summary) errors.push('architecture.summary missing');
    ['stack', 'data_model', 'integrations', 'key_decisions'].forEach((key) => {
      if (!Array.isArray(template.architecture[key]) || template.architecture[key].length < 1) {
        errors.push(`architecture.${key} missing`);
      }
    });
  }

  const tasks = template.dev_tasks;
  if (!Array.isArray(tasks) || tasks.length < 8 || tasks.length > 10) {
    errors.push(`dev_tasks must be 8–10 (got ${Array.isArray(tasks) ? tasks.length : 0})`);
  } else {
    tasks.forEach((task) => {
      if (!task.id || !task.title || !task.description || !task.agent_prompt) {
        errors.push(`task ${task.id || '?'} incomplete`);
      }
      if (!Array.isArray(task.linked_requirements) || task.linked_requirements.length < 1) {
        errors.push(`task ${task.id || '?'} missing linked_requirements`);
      } else {
        const reqIds = new Set((reqs || []).map((r) => r.id));
        task.linked_requirements.forEach((rid) => {
          if (!reqIds.has(rid)) errors.push(`task ${task.id} links unknown ${rid}`);
        });
      }
    });
  }

  return { ok: errors.length === 0, errors };
}

const api = {
  STORAGE_KEY,
  getCatalog,
  getAllTemplates,
  getTemplateById,
  validateTemplateSchema,
  mountWorkspaceTemplateGallery,
  openPreviewModal,
  closePreviewModal,
  cloneTemplateIntoWorkspace,
  storeClonePayload,
  loadClonePayload,
  clearClonePayload,
  buildPreviewHtml,
  renderTemplateCard,
  copyText
};

if (typeof globalThis !== 'undefined') {
  globalThis.SpecifysWorkspaceTemplates = api;
}

export {
  STORAGE_KEY,
  getCatalog,
  getAllTemplates,
  getTemplateById,
  validateTemplateSchema,
  mountWorkspaceTemplateGallery,
  openPreviewModal,
  closePreviewModal,
  cloneTemplateIntoWorkspace,
  storeClonePayload,
  loadClonePayload,
  clearClonePayload,
  buildPreviewHtml,
  renderTemplateCard,
  copyText
};

export default api;
