/**
 * HTML renderers for Living Requirements, Dev Tasks, History, and Impact Preview modal.
 * Pure string builders — no DOM dependency so unit tests can assert markup.
 */

import { REQUIREMENT_STATUSES, REQUIREMENT_PRIORITIES } from './LivingRequirements.js';
import { TASK_STATUSES, TASK_STATUS_LABELS, computeTaskProgress } from './DevTasks.js';
import { WORKSPACE_HEADER_HOOKS, WORKSPACE_PRIMARY_TABS } from './WorkspaceState.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Workspace header markup with Export Agent Pack + Share Link hook slots.
 * @param {{ title?: string, progress?: { percent: number, done: number, total: number } }} opts
 * @returns {string}
 */
export function renderWorkspaceHeader(opts = {}) {
  const progress = opts.progress || { percent: 0, done: 0, total: 0 };
  return `
    <div class="workspace-hub-header" id="workspaceHubHeader" data-workspace-shell="header">
      <div class="workspace-hub-header__identity">
        <p class="workspace-hub-kicker">Project Workspace</p>
        <div class="workspace-hub-progress" data-workspace-progress aria-live="polite">
          <span class="workspace-hub-progress__label">Tasks</span>
          <span class="workspace-hub-progress__value" data-workspace-progress-value>${escapeHtml(progress.percent)}%</span>
          <span class="workspace-hub-progress__detail" data-workspace-progress-detail>${escapeHtml(progress.done)}/${escapeHtml(progress.total)} done</span>
        </div>
      </div>
      <div class="workspace-hub-header__actions" role="group" aria-label="Workspace actions">
        <button type="button"
          id="workspaceExportAgentPackBtn"
          class="btn btn-secondary workspace-hub-hook-btn"
          data-workspace-hook="${WORKSPACE_HEADER_HOOKS.EXPORT_AGENT_PACK}"
          data-workspace-action="export-agent-pack"
          aria-label="Export Agent Pack">
          <i class="fa fa-cube" aria-hidden="true"></i>
          <span>Export Agent Pack</span>
        </button>
        <button type="button"
          id="workspaceShareLinkBtn"
          class="btn btn-secondary workspace-hub-hook-btn"
          data-workspace-hook="${WORKSPACE_HEADER_HOOKS.SHARE_LINK}"
          data-workspace-action="share-link"
          aria-label="Share Link">
          <i class="fa fa-link" aria-hidden="true"></i>
          <span>Share Link</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * @param {string} activeTab
 * @returns {string}
 */
export function renderWorkspaceSidebar(activeTab = 'overview') {
  const items = WORKSPACE_PRIMARY_TABS.map((tab) => {
    const active = tab.id === activeTab ? ' is-active' : '';
    return `
      <button type="button"
        class="workspace-sidebar__item${active}"
        data-workspace-tab="${escapeHtml(tab.id)}"
        data-tab="${escapeHtml(tab.mapsTo)}"
        id="workspaceTab-${escapeHtml(tab.id)}"
        aria-current="${tab.id === activeTab ? 'page' : 'false'}">
        <i class="fa ${escapeHtml(tab.icon)}" aria-hidden="true"></i>
        <span>${escapeHtml(tab.label)}</span>
      </button>
    `;
  }).join('');
  return `
    <aside class="workspace-sidebar" id="workspaceSidebar" aria-label="Project Workspace navigation">
      <p class="workspace-sidebar__label">Workspace</p>
      <nav class="workspace-sidebar__nav" aria-label="Living artifacts">
        ${items}
      </nav>
    </aside>
  `;
}

/**
 * @param {object[]} requirements
 * @returns {string}
 */
export function renderRequirementsPanel(requirements = []) {
  const rows = (requirements || [])
    .map((req) => {
      const criteria = (req.acceptanceCriteria || [])
        .map((c) => `<li>${escapeHtml(c)}</li>`)
        .join('');
      return `
        <article class="living-req-card" data-requirement-id="${escapeHtml(req.id)}">
          <header class="living-req-card__header">
            <div>
              <p class="living-req-card__id">${escapeHtml(req.id)}</p>
              <h3 class="living-req-card__title">${escapeHtml(req.title)}</h3>
            </div>
            <div class="living-req-card__meta">
              <span class="living-req-badge living-req-badge--status">${escapeHtml(req.status)}</span>
              <span class="living-req-badge living-req-badge--priority">${escapeHtml(req.priority)}</span>
            </div>
          </header>
          <p class="living-req-card__description">${escapeHtml(req.description || 'No description yet.')}</p>
          ${
            criteria
              ? `<div class="living-req-card__criteria"><h4>Acceptance criteria</h4><ul>${criteria}</ul></div>`
              : ''
          }
          <div class="living-req-card__actions">
            <button type="button" class="btn btn-secondary" data-req-action="edit" data-requirement-id="${escapeHtml(req.id)}">Edit</button>
            <button type="button" class="btn btn-secondary" data-req-action="refine" data-requirement-id="${escapeHtml(req.id)}" data-refine-target="requirement">
              <i class="fa fa-magic" aria-hidden="true"></i> Refine with AI
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  return `
    <div class="living-req-panel" id="livingRequirementsPanel">
      <div class="living-req-panel__toolbar">
        <div>
          <h2><i class="fa fa-check-square" aria-hidden="true"></i> PRD &amp; Requirements</h2>
          <p class="living-req-panel__subtitle">Living requirements upgraded from your spec. Legacy content is preserved.</p>
        </div>
        <div class="living-req-panel__actions">
          <button type="button" class="btn btn-secondary" data-req-action="refine-section" data-refine-target="section" data-section-key="overview">
            <i class="fa fa-magic" aria-hidden="true"></i> Refine section with AI
          </button>
          <button type="button" class="btn btn-primary" data-req-action="add" id="livingReqAddBtn">
            <i class="fa fa-plus" aria-hidden="true"></i> Add requirement
          </button>
        </div>
      </div>
      <div class="living-req-panel__list" id="livingRequirementsList">
        ${
          rows ||
          `<div class="living-req-empty"><p>No requirements yet. Add one or refine the Overview to seed REQ-001…</p></div>`
        }
      </div>
      <datalist id="livingReqStatusOptions">
        ${REQUIREMENT_STATUSES.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('')}
      </datalist>
      <datalist id="livingReqPriorityOptions">
        ${REQUIREMENT_PRIORITIES.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('')}
      </datalist>
    </div>
  `;
}

/**
 * @param {object[]} tasks
 * @param {string} filter
 * @returns {string}
 */
export function renderDevTasksPanel(tasks = [], filter = 'all') {
  const progress = computeTaskProgress(tasks);
  const visible =
    filter === 'all' ? tasks : (tasks || []).filter((t) => t.status === filter);
  const cards = (visible || [])
    .map((task) => {
      const checked = task.status === 'done' ? 'checked' : '';
      return `
        <article class="dev-task-card" data-task-id="${escapeHtml(task.id)}" data-task-status="${escapeHtml(task.status)}">
          <label class="dev-task-card__check">
            <input type="checkbox" data-task-action="toggle" data-task-id="${escapeHtml(task.id)}" ${checked} />
            <span class="dev-task-card__id">${escapeHtml(task.id)}</span>
          </label>
          <div class="dev-task-card__body">
            <h3>${escapeHtml(task.title)}</h3>
            <p>${escapeHtml(task.description || '')}</p>
            <div class="dev-task-card__meta">
              <span>${escapeHtml(TASK_STATUS_LABELS[task.status] || task.status)}</span>
              <span>${escapeHtml(task.priority || 'Medium')}</span>
              ${task.requirementId ? `<span>${escapeHtml(task.requirementId)}</span>` : ''}
            </div>
          </div>
          <div class="dev-task-card__actions">
            <button type="button" class="btn btn-secondary" data-task-action="edit" data-task-id="${escapeHtml(task.id)}">Edit</button>
            <button type="button" class="btn btn-primary" data-task-action="copy-prompt" data-task-id="${escapeHtml(task.id)}">
              <i class="fa fa-copy" aria-hidden="true"></i> Copy Task Prompt
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  const filters = ['all', ...TASK_STATUSES]
    .map((status) => {
      const label = status === 'all' ? 'All' : TASK_STATUS_LABELS[status];
      const active = filter === status ? ' is-active' : '';
      return `<button type="button" class="dev-task-filter${active}" data-task-filter="${escapeHtml(status)}">${escapeHtml(label)}</button>`;
    })
    .join('');

  return `
    <div class="dev-tasks-panel" id="devTasksPanel">
      <div class="dev-tasks-panel__toolbar">
        <div>
          <h2><i class="fa fa-tasks" aria-hidden="true"></i> Dev Tasks</h2>
          <p class="dev-tasks-panel__subtitle">${escapeHtml(progress.percent)}% done · ${escapeHtml(progress.done)} of ${escapeHtml(progress.total)} tasks</p>
        </div>
        <button type="button" class="btn btn-primary" data-task-action="add" id="devTaskAddBtn">
          <i class="fa fa-plus" aria-hidden="true"></i> Add task
        </button>
      </div>
      <div class="dev-tasks-filters" role="toolbar" aria-label="Filter tasks">${filters}</div>
      <div class="dev-tasks-list" id="devTasksList">
        ${cards || `<div class="dev-tasks-empty"><p>No tasks yet. Add a task or seed from requirements.</p></div>`}
      </div>
    </div>
  `;
}

/**
 * @param {object[]} history
 * @returns {string}
 */
export function renderHistoryPanel(history = []) {
  const items = (history || [])
    .map((entry) => {
      const when = entry.createdAt
        ? new Date(entry.createdAt).toLocaleString()
        : 'Unknown time';
      return `
        <article class="workspace-history-item" data-snapshot-id="${escapeHtml(entry.id)}">
          <div>
            <h3>${escapeHtml(entry.label)}</h3>
            <p>${escapeHtml(when)} · ${escapeHtml(entry.reason || 'manual-edit')}</p>
          </div>
          <button type="button" class="btn btn-secondary" data-history-action="restore" data-snapshot-id="${escapeHtml(entry.id)}">
            1-Click Restore
          </button>
        </article>
      `;
    })
    .join('');

  return `
    <div class="workspace-history-panel" id="workspaceHistoryPanel">
      <div class="workspace-history-panel__toolbar">
        <h2><i class="fa fa-history" aria-hidden="true"></i> Version History</h2>
        <p class="workspace-history-panel__subtitle">Automatic snapshots before meaningful edits. Restore is always reversible.</p>
      </div>
      <div class="workspace-history-list" id="workspaceHistoryList">
        ${
          items ||
          `<div class="workspace-history-empty"><p>No snapshots yet. Edit a requirement or task to create the first snapshot.</p></div>`
        }
      </div>
    </div>
  `;
}

/**
 * @param {object} preview
 * @param {{ fallback?: boolean, title?: string }} [opts]
 * @returns {string}
 */
export function renderImpactPreviewModal(preview = {}, opts = {}) {
  const impacts = (preview.impacts || [])
    .map(
      (item) => `
      <li class="impact-preview-item impact-preview-item--${escapeHtml(item.changeType || 'modify')}">
        <strong>${escapeHtml(item.artifact)}${item.id ? ` · ${escapeHtml(item.id)}` : ''}</strong>
        <span>${escapeHtml(item.detail || '')}</span>
      </li>`
    )
    .join('');

  return `
    <div class="impact-preview-modal" id="impactPreviewModal" role="dialog" aria-modal="true" aria-labelledby="impactPreviewTitle">
      <div class="impact-preview-modal__dialog">
        <header class="impact-preview-modal__header">
          <h2 id="impactPreviewTitle">${escapeHtml(opts.title || 'Change Impact Preview')}</h2>
          <button type="button" class="btn-icon" data-impact-action="close" aria-label="Close impact preview">&times;</button>
        </header>
        ${
          opts.fallback || preview.fallback
            ? `<p class="impact-preview-fallback" role="status">Impact preview API unavailable — showing local fallback preview.</p>`
            : ''
        }
        <p class="impact-preview-summary">${escapeHtml(preview.summary || 'No impact summary.')}</p>
        <p class="impact-preview-risk">Risk: <strong>${escapeHtml(preview.riskLevel || 'medium')}</strong></p>
        <ul class="impact-preview-list">${impacts || '<li>No specific impacts listed.</li>'}</ul>
        <div class="impact-preview-modal__footer">
          <button type="button" class="btn btn-secondary" data-impact-action="close">Close</button>
          <button type="button" class="btn btn-primary" data-impact-action="apply">Apply refine</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * Profile card progress strip for active workspaces.
 * @param {{ percent: number, lastUpdatedAt?: string|null }} progress
 * @param {string} resumeUrl
 * @returns {string}
 */
export function renderProfileWorkspaceMeta(progress = { percent: 0 }, resumeUrl = '') {
  const updated = progress.lastUpdatedAt
    ? new Date(progress.lastUpdatedAt).toLocaleString()
    : 'Not updated yet';
  return `
    <div class="workspace-item-living-meta">
      <div class="workspace-item-living-progress" aria-label="Task completion">
        <span class="workspace-item-living-progress__value">${escapeHtml(progress.percent)}% done</span>
        <div class="workspace-item-living-progress__bar" role="progressbar" aria-valuenow="${escapeHtml(progress.percent)}" aria-valuemin="0" aria-valuemax="100">
          <span style="width:${escapeHtml(progress.percent)}%"></span>
        </div>
      </div>
      <small class="workspace-item-living-updated">Last updated: ${escapeHtml(updated)}</small>
      ${
        resumeUrl
          ? `<a href="${escapeHtml(resumeUrl)}" class="workspace-resume-btn" data-workspace-resume="true">Resume</a>`
          : ''
      }
    </div>
  `;
}
