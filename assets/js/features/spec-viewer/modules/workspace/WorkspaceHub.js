/**
 * Project Workspace Hub — boots shell, tabs, living requirements, tasks, history, AI refine.
 */

import {
  WORKSPACE_HEADER_HOOKS,
  WORKSPACE_PRIMARY_TABS,
  openSpecInWorkspace,
  applyWorkspaceEdit,
  restoreWorkspaceSnapshot,
  getWorkspaceProgress,
  resolveViewerTab,
  saveWorkspaceState
} from './WorkspaceState.js';
import {
  addRequirement,
  updateRequirement,
  normalizeRequirement
} from './LivingRequirements.js';
import {
  addTask,
  updateTask,
  toggleTaskDone,
  buildTaskPrompt,
  computeTaskProgress
} from './DevTasks.js';
import {
  requestImpactPreview,
  requestRefineSection
} from './ImpactPreview.js';
import {
  renderWorkspaceHeader,
  renderWorkspaceSidebar,
  renderRequirementsPanel,
  renderDevTasksPanel,
  renderHistoryPanel,
  renderImpactPreviewModal
} from './WorkspaceUI.js';

const _state = {
  workspace: null,
  taskFilter: 'all',
  activeWorkspaceTab: 'overview',
  pendingRefine: null,
  attached: false,
  root: null
};

function getSpec() {
  return window.dataService?.getSpec?.() || window.currentSpecData || null;
}

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function notify(message, type = 'info') {
  if (typeof window.showNotification === 'function') {
    window.showNotification(message, type);
    return;
  }
  console.info(`[workspace] ${message}`);
}

/** Fire-and-forget Sprint 2 telemetry — never await, never throw into UX. */
function trackSafe(methodName, ...args) {
  try {
    const tracker = typeof window !== 'undefined' ? window.analyticsTracker : null;
    if (!tracker || typeof tracker[methodName] !== 'function') return;
    const result = tracker[methodName](...args);
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

function currentSpecId() {
  return getSpec()?.id || null;
}

function ensureShellDom() {
  const content = document.getElementById('content');
  if (!content) return null;

  let shell = document.getElementById('workspaceHubShell');
  if (shell) return shell;

  shell = document.createElement('div');
  shell.id = 'workspaceHubShell';
  shell.className = 'workspace-hub-shell';
  shell.setAttribute('data-workspace-shell', 'root');

  const headerMount = document.createElement('div');
  headerMount.id = 'workspaceHubHeaderMount';
  headerMount.className = 'workspace-hub-header-mount';

  const body = document.createElement('div');
  body.className = 'workspace-hub-body';

  const sidebarMount = document.createElement('div');
  sidebarMount.id = 'workspaceSidebarMount';
  sidebarMount.className = 'workspace-sidebar-mount';

  const main = document.createElement('div');
  main.className = 'workspace-hub-main';
  main.id = 'workspaceHubMain';

  // Move existing tab contents into the main pane so legacy specs keep working.
  const existingChildren = Array.from(content.children);
  existingChildren.forEach((child) => {
    if (child.id === 'workspaceHubShell') return;
    main.appendChild(child);
  });

  body.appendChild(sidebarMount);
  body.appendChild(main);
  shell.appendChild(headerMount);
  shell.appendChild(body);
  content.appendChild(shell);
  return shell;
}

function ensureNewTabPanels() {
  const main = document.getElementById('workspaceHubMain');
  if (!main) return;

  if (!document.getElementById('requirements-content')) {
    const req = document.createElement('div');
    req.id = 'requirements-content';
    req.className = 'tab-content hidden';
    req.innerHTML = `<div id="requirements-data" class="content-body"></div>`;
    main.appendChild(req);
  }
  if (!document.getElementById('tasks-content')) {
    const tasks = document.createElement('div');
    tasks.id = 'tasks-content';
    tasks.className = 'tab-content hidden';
    tasks.innerHTML = `<div id="tasks-data" class="content-body"></div>`;
    main.appendChild(tasks);
  }
  if (!document.getElementById('history-content')) {
    const history = document.createElement('div');
    history.id = 'history-content';
    history.className = 'tab-content hidden';
    history.innerHTML = `<div id="history-data" class="content-body"></div>`;
    main.appendChild(history);
  }
}

function syncProgressHeader() {
  const progress = computeTaskProgress(_state.workspace?.tasks || []);
  const valueEl = document.querySelector('[data-workspace-progress-value]');
  const detailEl = document.querySelector('[data-workspace-progress-detail]');
  if (valueEl) valueEl.textContent = `${progress.percent}%`;
  if (detailEl) detailEl.textContent = `${progress.done}/${progress.total} done`;
}

function renderShellChrome() {
  const headerMount = document.getElementById('workspaceHubHeaderMount');
  const sidebarMount = document.getElementById('workspaceSidebarMount');
  if (!headerMount || !sidebarMount) return;

  const progress = computeTaskProgress(_state.workspace?.tasks || []);
  headerMount.innerHTML = renderWorkspaceHeader({ progress });
  sidebarMount.innerHTML = renderWorkspaceSidebar(_state.activeWorkspaceTab);
}

function renderRequirements() {
  const host = document.getElementById('requirements-data');
  if (!host) return;
  host.innerHTML = renderRequirementsPanel(_state.workspace?.requirements || []);
}

function renderTasks() {
  const host = document.getElementById('tasks-data');
  if (!host) return;
  host.innerHTML = renderDevTasksPanel(_state.workspace?.tasks || [], _state.taskFilter);
  syncProgressHeader();
}

function renderHistory() {
  const host = document.getElementById('history-data');
  if (!host) return;
  host.innerHTML = renderHistoryPanel(_state.workspace?.history || []);
}

function closeImpactModal() {
  document.getElementById('impactPreviewModal')?.remove();
  _state.pendingRefine = null;
}

function showImpactModal(preview, pending) {
  closeImpactModal();
  _state.pendingRefine = pending;
  const wrap = document.createElement('div');
  wrap.innerHTML = renderImpactPreviewModal(preview, {
    fallback: !!preview.fallback,
    title: 'Change Impact Preview'
  });
  document.body.appendChild(wrap.firstElementChild);
  trackSafe('trackImpactPreviewViewed', {
    spec_id: currentSpecId(),
    target_type: pending?.targetType || null,
    target_id: pending?.targetId || null,
    fallback: !!preview?.fallback
  });
}

async function copyText(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to execCommand */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    return true;
  } finally {
    ta.remove();
  }
}

function dispatchHook(hookName, eventName) {
  const detail = {
    hook: hookName,
    specId: getSpec()?.id || null,
    workspace: _state.workspace
  };
  // Integrations (agent-pack / share modals) listen on window for these events.
  window.dispatchEvent(new CustomEvent(eventName, { detail }));
}

function setActiveWorkspaceTab(tabId) {
  _state.activeWorkspaceTab = tabId;
  document.querySelectorAll('[data-workspace-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-workspace-tab') === tabId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-current', active ? 'page' : 'false');
  });
}

function navigateWorkspaceTab(tabId) {
  const viewerTab = resolveViewerTab(tabId);
  setActiveWorkspaceTab(tabId);
  if (typeof window.showTab === 'function') {
    window.showTab(viewerTab, { scrollToTop: true });
  }
  if (viewerTab === 'requirements') renderRequirements();
  if (viewerTab === 'tasks') renderTasks();
  if (viewerTab === 'history') renderHistory();
  trackSafe('trackWorkspaceTabViewed', tabId, { spec_id: currentSpecId() });
}

function persistEdit(mutator, reason, label) {
  const spec = getSpec() || {};
  _state.workspace = applyWorkspaceEdit(_state.workspace || openSpecInWorkspace(spec), spec, mutator, {
    reason,
    label,
    storage: getStorage()
  });
  syncProgressHeader();
  return _state.workspace;
}

function handleAddRequirement() {
  const title = window.prompt('Requirement title');
  if (!title) return;
  const description = window.prompt('Description (optional)') || '';
  persistEdit(
    (ws) => ({
      ...ws,
      requirements: addRequirement(ws.requirements, { title, description, status: 'Draft', priority: 'Medium' })
    }),
    'requirement-update',
    'Before adding requirement'
  );
  const added = (_state.workspace?.requirements || []).slice(-1)[0];
  trackSafe('trackRequirementEdited', added?.id || 'new', {
    spec_id: currentSpecId(),
    edit_type: 'add'
  });
  renderRequirements();
  renderHistory();
}

function handleEditRequirement(id) {
  const current = (_state.workspace?.requirements || []).find((r) => r.id === id);
  if (!current) return;
  const title = window.prompt('Requirement title', current.title);
  if (title == null) return;
  const description = window.prompt('Description', current.description || '') ?? current.description;
  const status =
    window.prompt(`Status (${['Draft', 'Approved', 'In Progress', 'Done'].join(' / ')})`, current.status) ||
    current.status;
  const priority =
    window.prompt(`Priority (${['Low', 'Medium', 'High', 'Critical'].join(' / ')})`, current.priority) ||
    current.priority;
  const criteriaRaw = window.prompt(
    'Acceptance criteria (one per line)',
    (current.acceptanceCriteria || []).join('\n')
  );
  const acceptanceCriteria =
    criteriaRaw == null
      ? current.acceptanceCriteria
      : criteriaRaw
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

  persistEdit(
    (ws) => ({
      ...ws,
      requirements: updateRequirement(ws.requirements, id, {
        title,
        description,
        status,
        priority,
        acceptanceCriteria
      })
    }),
    'requirement-update',
    `Before editing ${id}`
  );
  trackSafe('trackRequirementEdited', id, {
    spec_id: currentSpecId(),
    edit_type: 'update'
  });
  renderRequirements();
  renderHistory();
}

async function handleRefine(targetType, targetId, sectionKey) {
  const instruction = window.prompt('Refine with AI — describe the change you want');
  if (!instruction) return;

  const spec = getSpec() || {};
  let current = {};
  if (targetType === 'requirement') {
    current = (_state.workspace?.requirements || []).find((r) => r.id === targetId) || {};
  } else {
    current = { content: typeof spec.overview === 'string' ? spec.overview : JSON.stringify(spec.overview || {}) };
    targetId = sectionKey || 'overview';
  }

  notify('Preparing change impact preview…', 'info');
  const refineResult = await requestRefineSection(
    spec.id,
    {
      targetType,
      targetId,
      instruction,
      current,
      applyMode: 'preview'
    },
    { api: window.api }
  );

  let preview = refineResult.impactPreview;
  if (!preview) {
    const impact = await requestImpactPreview(
      spec.id,
      {
        targetType,
        targetId,
        proposedChange: { instruction, ...(refineResult.refined || {}) },
        context: { requirements: _state.workspace?.requirements || [], sectionKey: targetId }
      },
      { api: window.api }
    );
    preview = impact.preview;
  }

  showImpactModal(preview || { summary: 'No preview', impacts: [], fallback: true }, {
    targetType,
    targetId,
    refineResult
  });
}

function applyPendingRefine() {
  const pending = _state.pendingRefine;
  if (!pending?.refineResult?.refined) {
    closeImpactModal();
    return;
  }
  const refined = pending.refineResult.refined;
  if (pending.targetType === 'requirement') {
    persistEdit(
      (ws) => ({
        ...ws,
        requirements: updateRequirement(ws.requirements, pending.targetId, {
          title: refined.title ?? undefined,
          description: refined.description ?? undefined,
          acceptanceCriteria: refined.acceptanceCriteria ?? undefined,
          status: refined.status ?? undefined,
          priority: refined.priority ?? undefined
        })
      }),
      'ai-refine',
      `Before AI refine ${pending.targetId}`
    );
    renderRequirements();
  } else {
    // Section refine: keep overview intact in Firestore; store note on workspace history only.
    persistEdit(
      (ws) => ({
        ...ws,
        meta: {
          ...(ws.meta || {}),
          lastSectionRefine: {
            targetId: pending.targetId,
            refinedAt: new Date().toISOString(),
            preview: refined
          }
        }
      }),
      'ai-refine',
      `Before AI refine section ${pending.targetId}`
    );
    notify(
      pending.refineResult.fallback
        ? 'Section refine saved locally (API unavailable). Overview content was not overwritten.'
        : 'Section refine preview applied to workspace history. Overview content preserved.',
      'success'
    );
  }
  renderHistory();
  closeImpactModal();
  trackSafe('trackInlineAiRefineApplied', pending.targetId || pending.targetType, {
    spec_id: currentSpecId(),
    target_type: pending.targetType,
    fallback: !!pending.refineResult.fallback
  });
  if (pending.refineResult.fallback) {
    notify('Used local AI refine fallback because the API was unavailable.', 'info');
  }
}

function handleAddTask() {
  const title = window.prompt('Task title');
  if (!title) return;
  const description = window.prompt('Description (optional)') || '';
  persistEdit(
    (ws) => ({
      ...ws,
      tasks: addTask(ws.tasks, { title, description })
    }),
    'task-update',
    'Before adding task'
  );
  renderTasks();
  renderHistory();
}

function handleEditTask(id) {
  const current = (_state.workspace?.tasks || []).find((t) => t.id === id);
  if (!current) return;
  const title = window.prompt('Task title', current.title);
  if (title == null) return;
  const description = window.prompt('Description', current.description || '') ?? current.description;
  const status =
    window.prompt('Status (todo / in_progress / done)', current.status) || current.status;
  persistEdit(
    (ws) => ({
      ...ws,
      tasks: updateTask(ws.tasks, id, { title, description, status })
    }),
    'task-update',
    `Before editing ${id}`
  );
  renderTasks();
  renderHistory();
}

function handleToggleTask(id) {
  persistEdit(
    (ws) => ({
      ...ws,
      tasks: toggleTaskDone(ws.tasks, id)
    }),
    'task-update',
    `Before toggling ${id}`
  );
  const task = (_state.workspace?.tasks || []).find((t) => t.id === id);
  trackSafe('trackTaskChecked', id, {
    spec_id: currentSpecId(),
    checked: task?.status === 'done'
  });
  renderTasks();
}

async function handleCopyPrompt(id) {
  const task = (_state.workspace?.tasks || []).find((t) => t.id === id);
  if (!task) return;
  const requirement = (_state.workspace?.requirements || []).find((r) => r.id === task.requirementId);
  const prompt = buildTaskPrompt(task, {
    title: getSpec()?.title,
    requirement: requirement || null
  });
  await copyText(prompt);
  trackSafe('trackTaskPromptCopied', id, { spec_id: currentSpecId() });
  notify('Task prompt copied', 'success');
}

function handleRestore(snapshotId) {
  const spec = getSpec() || {};
  const result = restoreWorkspaceSnapshot(_state.workspace, snapshotId, spec, {
    storage: getStorage()
  });
  if (!result.ok) {
    notify(result.error || 'Restore failed', 'error');
    return;
  }
  _state.workspace = result.workspace;
  trackSafe('trackVersionRestored', snapshotId, { spec_id: currentSpecId() });
  renderRequirements();
  renderTasks();
  renderHistory();
  syncProgressHeader();
  notify('Snapshot restored (pre-restore snapshot saved)', 'success');
}

function onClick(event) {
  const hookBtn = event.target.closest('[data-workspace-hook]');
  if (hookBtn) {
    event.preventDefault();
    const hook = hookBtn.getAttribute('data-workspace-hook');
    if (hook === WORKSPACE_HEADER_HOOKS.EXPORT_AGENT_PACK) {
      dispatchHook(hook, WORKSPACE_HEADER_HOOKS.EXPORT_EVENT);
    } else if (hook === WORKSPACE_HEADER_HOOKS.SHARE_LINK) {
      dispatchHook(hook, WORKSPACE_HEADER_HOOKS.SHARE_EVENT);
    }
    return;
  }

  const wsTab = event.target.closest('[data-workspace-tab]');
  if (wsTab) {
    event.preventDefault();
    navigateWorkspaceTab(wsTab.getAttribute('data-workspace-tab'));
    return;
  }

  const reqAction = event.target.closest('[data-req-action]');
  if (reqAction) {
    event.preventDefault();
    const action = reqAction.getAttribute('data-req-action');
    const id = reqAction.getAttribute('data-requirement-id');
    if (action === 'add') handleAddRequirement();
    if (action === 'edit' && id) handleEditRequirement(id);
    if (action === 'refine' && id) handleRefine('requirement', id);
    if (action === 'refine-section') {
      handleRefine('section', reqAction.getAttribute('data-section-key') || 'overview', 'overview');
    }
    return;
  }

  const taskAction = event.target.closest('[data-task-action]');
  if (taskAction) {
    const action = taskAction.getAttribute('data-task-action');
    const id = taskAction.getAttribute('data-task-id');
    if (action === 'toggle') {
      // checkbox change handled separately; still allow click on label path
      if (taskAction.type === 'checkbox') return;
    }
    event.preventDefault();
    if (action === 'add') handleAddTask();
    if (action === 'edit' && id) handleEditTask(id);
    if (action === 'copy-prompt' && id) handleCopyPrompt(id);
    return;
  }

  const taskFilter = event.target.closest('[data-task-filter]');
  if (taskFilter) {
    event.preventDefault();
    _state.taskFilter = taskFilter.getAttribute('data-task-filter') || 'all';
    renderTasks();
    return;
  }

  const historyAction = event.target.closest('[data-history-action]');
  if (historyAction) {
    event.preventDefault();
    if (historyAction.getAttribute('data-history-action') === 'restore') {
      handleRestore(historyAction.getAttribute('data-snapshot-id'));
    }
    return;
  }

  const impactAction = event.target.closest('[data-impact-action]');
  if (impactAction) {
    event.preventDefault();
    const action = impactAction.getAttribute('data-impact-action');
    if (action === 'close') closeImpactModal();
    if (action === 'apply') applyPendingRefine();
  }
}

function onChange(event) {
  const toggle = event.target.closest('[data-task-action="toggle"]');
  if (toggle) {
    handleToggleTask(toggle.getAttribute('data-task-id'));
  }
}

function registerTabRenderers() {
  if (!window.tabManager?.registerRenderer) return;
  window.tabManager.registerRenderer('requirements', () => renderRequirements());
  window.tabManager.registerRenderer('tasks', () => renderTasks());
  window.tabManager.registerRenderer('history', () => renderHistory());
}

function enableWorkspaceNavButtons() {
  WORKSPACE_PRIMARY_TABS.forEach((tab) => {
    const btn = document.getElementById(`${tab.mapsTo}Tab`);
    if (btn && (tab.mapsTo === 'requirements' || tab.mapsTo === 'tasks' || tab.mapsTo === 'history')) {
      btn.disabled = false;
    }
  });
}

/**
 * Merge a successful POST /api/specs/:id/apply-chat-action result into living state
 * and refresh Requirements / Tasks / History panels.
 * @param {object} result
 * @param {object} [action]
 */
export function applyChatActionResult(result, action = {}) {
  const spec = getSpec() || {};
  if (!_state.workspace) {
    _state.workspace = openSpecInWorkspace(spec, { storage: getStorage() });
  }

  const type = result?.type || action?.type;
  if (type === 'add_requirement' && result?.requirement) {
    const remote = result.requirement;
    persistEdit(
      (ws) => {
        const already = (ws.requirements || []).some(
          (r) => r.id === remote.id || r.title === remote.title
        );
        if (already) return ws;
        return {
          ...ws,
          requirements: addRequirement(ws.requirements, {
            title: remote.title,
            description: remote.description || '',
            status: 'Draft',
            priority: 'Medium',
            source: 'chat',
            sourceRef: action?.id || null
          })
        };
      },
      'chat-apply',
      `Before chat apply ${action?.id || 'add_requirement'}`
    );
  } else if (type === 'add_task' && result?.task) {
    const remote = result.task;
    persistEdit(
      (ws) => {
        const already = (ws.tasks || []).some(
          (t) => t.id === remote.id || t.title === remote.title
        );
        if (already) return ws;
        return {
          ...ws,
          tasks: addTask(ws.tasks, {
            title: remote.title,
            description: remote.reason || remote.description || '',
            status: remote.status === 'done' ? 'done' : remote.status === 'in_progress' ? 'in_progress' : 'todo'
          })
        };
      },
      'chat-apply',
      `Before chat apply ${action?.id || 'add_task'}`
    );
  } else if (type === 'update_section') {
    persistEdit(
      (ws) => ({
        ...ws,
        meta: {
          ...(ws.meta || {}),
          lastChatSectionApply: {
            sectionKey: result.sectionKey || action?.payload?.sectionKey || null,
            appliedAt: new Date().toISOString(),
            summary: result.summary || action?.summary || null
          }
        }
      }),
      'chat-apply',
      `Before chat apply section ${result.sectionKey || 'section'}`
    );
  } else {
    // Unknown / no-op: still refresh history chrome if a version arrived.
    renderHistory();
    return _state.workspace;
  }

  renderRequirements();
  renderTasks();
  renderHistory();
  syncProgressHeader();
  return _state.workspace;
}

/**
 * Boot / refresh workspace for the current spec.
 * @param {object} [spec]
 */
export function syncWorkspace(spec) {
  const current = spec || getSpec();
  if (!current?.id) return null;
  _state.workspace = openSpecInWorkspace(current, { storage: getStorage() });
  ensureShellDom();
  ensureNewTabPanels();
  renderShellChrome();
  enableWorkspaceNavButtons();
  syncProgressHeader();
  return _state.workspace;
}

/**
 * Attach Workspace Hub to the Spec Viewer page.
 */
export function attachWorkspaceHub() {
  if (_state.attached) {
    syncWorkspace();
    return _state;
  }
  ensureShellDom();
  ensureNewTabPanels();
  registerTabRenderers();
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);

  window.addEventListener('specViewerTabChange', (event) => {
    const tabName = event?.detail?.tabName;
    const match = WORKSPACE_PRIMARY_TABS.find((t) => t.mapsTo === tabName || t.id === tabName);
    if (match) setActiveWorkspaceTab(match.id);
  });

  // Deep-link: ?tab=requirements|tasks|history|architecture|chat|overview
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (tabParam && WORKSPACE_PRIMARY_TABS.some((t) => t.id === tabParam || t.mapsTo === tabParam)) {
    const resolved = WORKSPACE_PRIMARY_TABS.find((t) => t.id === tabParam || t.mapsTo === tabParam);
    if (resolved) {
      setTimeout(() => navigateWorkspaceTab(resolved.id), 0);
    }
  }

  _state.attached = true;
  syncWorkspace();

  // Re-sync when DataService updates the spec (legacy specs opening cleanly).
  if (window.dataService?.on) {
    window.dataService.on('specUpdated', (spec) => {
      if (!_state.workspace || _state.workspace.meta?.requirementsDerived) {
        syncWorkspace(spec);
      } else if (spec?.id) {
        // Keep living state; only refresh chrome if needed.
        syncProgressHeader();
      }
    });
  }

  window.workspaceHub = api;
  return _state;
}

export const api = {
  attach: attachWorkspaceHub,
  sync: syncWorkspace,
  getState: () => _state.workspace,
  getProgress: (specId) => getWorkspaceProgress(specId, { storage: getStorage() }),
  hooks: WORKSPACE_HEADER_HOOKS,
  normalizeRequirement,
  saveWorkspaceState,
  applyChatActionResult,
  navigateTab: navigateWorkspaceTab,
  renderRequirements,
  renderTasks,
  renderHistory
};

export default api;
