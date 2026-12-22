/**
 * Sprint 2 Wave 2 — wire Execution Bridge modals into Workspace Hub header hooks.
 * Listens for workspace:export-agent-pack / workspace:share-link and opens
 * agent-pack-modal / share-modal with live workspace state + auth.
 */

import { createAgentPackModal } from '../../../workspace/agent-pack-modal.js';
import { createShareModal } from '../../../workspace/share-modal.js';
import { WORKSPACE_HEADER_HOOKS } from './WorkspaceState.js';

let _attached = false;
let _agentPackModal = null;
let _shareModal = null;
let _shareSpecId = null;
let _shareUrl = null;

function trackSafe(methodName, ...args) {
  try {
    const tracker = typeof window !== 'undefined' ? window.analyticsTracker : null;
    if (!tracker || typeof tracker[methodName] !== 'function') return;
    const result = tracker[methodName](...args);
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch {
    /* telemetry must never block UX */
  }
}

function getSpec() {
  return window.dataService?.getSpec?.() || window.currentSpecData || null;
}

/**
 * Merge living Workspace Hub requirements/tasks onto the Firestore/spec object
 * so Agent Pack export reflects the on-screen board.
 */
export function getMergedWorkspaceSpec() {
  const spec = getSpec() || {};
  const workspace = window.workspaceHub?.getState?.() || null;
  if (!workspace) return spec;

  const requirements = Array.isArray(workspace.requirements) ? workspace.requirements : spec.requirements;
  const tasks = Array.isArray(workspace.tasks)
    ? workspace.tasks.map((task) => ({
        ...task,
        requirementIds:
          Array.isArray(task.requirementIds) && task.requirementIds.length
            ? task.requirementIds
            : task.requirementId
              ? [task.requirementId]
              : [],
        acceptanceCriteria: Array.isArray(task.acceptanceCriteria) ? task.acceptanceCriteria : []
      }))
    : spec.tasks;

  return {
    ...spec,
    requirements,
    tasks
  };
}

function existingShareUrlFromSpec(spec) {
  const share = spec?.publicShare;
  if (share?.enabled && share?.token) {
    return `/pages/shared-spec.html?share=${encodeURIComponent(share.token)}`;
  }
  return null;
}

function ensureAgentPackModal() {
  if (_agentPackModal) return _agentPackModal;
  _agentPackModal = createAgentPackModal({
    getSpec: getMergedWorkspaceSpec,
    mount: document.body
  });

  _agentPackModal.el.addEventListener('click', (event) => {
    const btn = event.target.closest?.('button');
    if (!btn) return;
    const spec = getMergedWorkspaceSpec();
    const specId = spec?.id || null;
    if (btn.getAttribute('data-action') === 'download') {
      trackSafe('trackAgentPackExported', 'zip', {
        spec_id: specId,
        task_count: Array.isArray(spec?.tasks) ? spec.tasks.length : 0
      });
      return;
    }
    const fileName = btn.getAttribute('data-copy-file');
    if (fileName) {
      trackSafe('trackAgentPackExported', fileName, {
        spec_id: specId,
        task_count: Array.isArray(spec?.tasks) ? spec.tasks.length : 0
      });
      return;
    }
    const taskId = btn.getAttribute('data-copy-task');
    if (taskId) {
      trackSafe('trackTaskPromptCopied', taskId, { spec_id: specId });
    }
  });

  return _agentPackModal;
}

function ensureShareModal(specId) {
  if (_shareModal && _shareSpecId === specId) return _shareModal;
  if (_shareModal) {
    _shareModal.destroy();
    _shareModal = null;
  }

  const spec = getSpec();
  _shareSpecId = specId;
  _shareUrl = existingShareUrlFromSpec(spec);

  _shareModal = createShareModal({
    specId,
    getSpecId: () => specId,
    getExistingShareUrl: () => _shareUrl,
    getToken: async () => {
      const user = window.auth?.currentUser;
      if (!user || typeof user.getIdToken !== 'function') {
        throw new Error('Sign in to manage share links');
      }
      return user.getIdToken();
    },
    onChange: ({ enabled, token, url }) => {
      if (enabled) {
        _shareUrl =
          url ||
          (token ? `/pages/shared-spec.html?share=${encodeURIComponent(token)}` : null);
        if (_shareUrl && typeof _shareModal.setUrl === 'function') {
          _shareModal.setUrl(_shareUrl);
        }
        // Keep in-memory spec share flag so re-open shows the active link.
        if (spec && token) {
          spec.publicShare = {
            ...(spec.publicShare || {}),
            enabled: true,
            token
          };
        }
        trackSafe('trackShareLinkCreated', {
          spec_id: specId,
          share_scope: 'public_readonly'
        });
      } else {
        _shareUrl = null;
        if (spec?.publicShare) {
          spec.publicShare = { ...spec.publicShare, enabled: false, token: null };
        }
        if (typeof _shareModal.setUrl === 'function') {
          _shareModal.setUrl(null);
        }
      }
    }
  });

  return _shareModal;
}

function onExportAgentPack() {
  try {
    ensureAgentPackModal().open();
  } catch (error) {
    console.warn('[workspace-integrations] agent pack modal failed', error);
    if (typeof window.showNotification === 'function') {
      window.showNotification(error.message || 'Could not open Agent Pack', 'error');
    }
  }
}

function onShareLink(event) {
  const specId = event?.detail?.specId || getSpec()?.id || null;
  if (!specId) {
    if (typeof window.showNotification === 'function') {
      window.showNotification('Open a spec before sharing', 'error');
    }
    return;
  }
  try {
    ensureShareModal(specId).open();
  } catch (error) {
    console.warn('[workspace-integrations] share modal failed', error);
    if (typeof window.showNotification === 'function') {
      window.showNotification(error.message || 'Could not open Share', 'error');
    }
  }
}

/**
 * Attach header-hook listeners once. Safe to call multiple times.
 */
export function attachWorkspaceIntegrations() {
  if (_attached || typeof window === 'undefined') return api;
  window.addEventListener(WORKSPACE_HEADER_HOOKS.EXPORT_EVENT, onExportAgentPack);
  window.addEventListener(WORKSPACE_HEADER_HOOKS.SHARE_EVENT, onShareLink);
  _attached = true;
  window.workspaceIntegrations = api;
  return api;
}

export const api = {
  attach: attachWorkspaceIntegrations,
  getMergedWorkspaceSpec,
  ensureAgentPackModal,
  ensureShareModal
};

export default api;
