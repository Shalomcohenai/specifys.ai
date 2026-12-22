/**
 * Project Workspace state — local overlay that upgrades legacy specs non-destructively.
 * Storage key: specifys.workspace.v1.<specId>
 */

import {
  parseLivingRequirements,
  upgradeWorkspaceOnFirstEdit
} from './LivingRequirements.js';
import { seedTasksFromRequirements, computeTaskProgress } from './DevTasks.js';
import {
  buildHistoryPayload,
  snapshotBeforeEdit,
  restoreSnapshot as restoreHistorySnapshot
} from './VersionHistory.js';

export const WORKSPACE_STORAGE_PREFIX = 'specifys.workspace.v1.';
export const WORKSPACE_PRIMARY_TABS = Object.freeze([
  { id: 'overview', label: 'Overview', icon: 'fa-book', mapsTo: 'overview' },
  { id: 'requirements', label: 'PRD & Requirements', icon: 'fa-check-square', mapsTo: 'requirements' },
  { id: 'architecture', label: 'Architecture', icon: 'fa-building', mapsTo: 'architecture' },
  { id: 'tasks', label: 'Dev Tasks', icon: 'fa-tasks', mapsTo: 'tasks' },
  { id: 'chat', label: 'AI Chat', icon: 'fa-comments', mapsTo: 'chat' },
  { id: 'history', label: 'History', icon: 'fa-history', mapsTo: 'history' }
]);

/** Header hook names for Workspace Architecture PR plug-in points. */
export const WORKSPACE_HEADER_HOOKS = Object.freeze({
  EXPORT_AGENT_PACK: 'export-agent-pack',
  SHARE_LINK: 'share-link',
  EXPORT_EVENT: 'workspace:export-agent-pack',
  SHARE_EVENT: 'workspace:share-link'
});

/**
 * @param {string} specId
 * @returns {string}
 */
export function storageKeyForSpec(specId) {
  return `${WORKSPACE_STORAGE_PREFIX}${specId || 'unknown'}`;
}

/**
 * @returns {object}
 */
export function emptyWorkspaceState() {
  return {
    version: 1,
    upgradedAt: null,
    legacySnapshot: null,
    requirements: [],
    tasks: [],
    history: [],
    meta: {
      lastUpdatedAt: null,
      requirementsDerived: false,
      tasksSeeded: false
    }
  };
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} specId
 * @returns {object|null}
 */
export function loadWorkspaceState(storage, specId) {
  if (!storage || !specId) return null;
  try {
    const raw = storage.getItem(storageKeyForSpec(specId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...emptyWorkspaceState(),
      ...parsed,
      meta: { ...emptyWorkspaceState().meta, ...(parsed.meta || {}) }
    };
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} specId
 * @param {object} state
 * @returns {boolean}
 */
export function saveWorkspaceState(storage, specId, state) {
  if (!storage || !specId || !state) return false;
  try {
    const next = {
      ...state,
      meta: {
        ...(state.meta || {}),
        lastUpdatedAt: new Date().toISOString()
      }
    };
    storage.setItem(storageKeyForSpec(specId), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/**
 * Open a legacy or modern spec inside the Workspace shell without destroying content.
 * Parses requirements / seeds tasks only in memory (and persists derived shell state
 * so Profile can read progress); original Firestore fields are untouched.
 *
 * @param {object} spec
 * @param {{ storage?: Storage }} [opts]
 * @returns {object}
 */
export function openSpecInWorkspace(spec = {}, opts = {}) {
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const specId = spec.id || null;
  const existing = specId ? loadWorkspaceState(storage, specId) : null;

  if (existing && (existing.requirements?.length || existing.tasks?.length || existing.upgradedAt)) {
    return {
      ...emptyWorkspaceState(),
      ...existing,
      compatible: true,
      openedFromLegacy: !existing.upgradedAt && !!existing.meta?.requirementsDerived
    };
  }

  const { requirements, derived } = parseLivingRequirements(spec);
  let tasks = existing?.tasks || [];
  let tasksSeeded = !!existing?.meta?.tasksSeeded;
  if ((!tasks || tasks.length === 0) && requirements.length > 0) {
    tasks = seedTasksFromRequirements(requirements);
    tasksSeeded = true;
  }

  const state = {
    ...emptyWorkspaceState(),
    ...(existing || {}),
    requirements,
    tasks,
    history: existing?.history || [],
    meta: {
      ...emptyWorkspaceState().meta,
      ...(existing?.meta || {}),
      requirementsDerived: derived,
      tasksSeeded,
      lastUpdatedAt: existing?.meta?.lastUpdatedAt || null
    },
    compatible: true,
    openedFromLegacy: derived
  };

  if (specId && storage) {
    saveWorkspaceState(storage, specId, state);
  }
  return state;
}

/**
 * Apply a living-state mutation with automatic pre-edit snapshot + non-destructive upgrade.
 * @param {object} workspace
 * @param {object} spec
 * @param {(ws: object) => object} mutator
 * @param {{ reason?: string, label?: string, storage?: Storage }} [opts]
 * @returns {object}
 */
export function applyWorkspaceEdit(workspace, spec, mutator, opts = {}) {
  const reason = opts.reason || 'manual-edit';
  const payload = buildHistoryPayload({
    requirements: workspace.requirements,
    tasks: workspace.tasks,
    overview: spec?.overview ?? null
  });
  const { history, saved } = snapshotBeforeEdit(workspace.history, payload, {
    reason,
    label: opts.label
  });
  let next = {
    ...workspace,
    history: saved ? history : workspace.history || []
  };
  next = upgradeWorkspaceOnFirstEdit(next, spec);
  next = mutator(next) || next;
  next = {
    ...next,
    meta: {
      ...(next.meta || {}),
      lastUpdatedAt: new Date().toISOString(),
      requirementsDerived: false
    }
  };

  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (spec?.id && storage) {
    saveWorkspaceState(storage, spec.id, next);
  }
  return next;
}

/**
 * @param {object} workspace
 * @param {string} snapshotId
 * @param {object} spec
 * @param {{ storage?: Storage }} [opts]
 * @returns {{ workspace: object, ok: boolean, error?: string }}
 */
export function restoreWorkspaceSnapshot(workspace, snapshotId, spec = {}, opts = {}) {
  const currentPayload = buildHistoryPayload({
    requirements: workspace.requirements,
    tasks: workspace.tasks,
    overview: spec?.overview ?? null
  });
  const result = restoreHistorySnapshot(workspace.history, snapshotId, currentPayload);
  if (!result.ok) {
    return { workspace, ok: false, error: result.error };
  }
  const restored = result.restored || {};
  const next = {
    ...workspace,
    history: result.history,
    requirements: Array.isArray(restored.requirements)
      ? restored.requirements
      : workspace.requirements,
    tasks: Array.isArray(restored.tasks) ? restored.tasks : workspace.tasks,
    meta: {
      ...(workspace.meta || {}),
      lastUpdatedAt: new Date().toISOString()
    }
  };
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (spec?.id && storage) {
    saveWorkspaceState(storage, spec.id, next);
  }
  return { workspace: next, ok: true };
}

/**
 * Progress metric for Workspace header + Profile dashboard.
 * @param {string} specId
 * @param {{ storage?: Storage, workspace?: object }} [opts]
 * @returns {{ total: number, done: number, percent: number, lastUpdatedAt: string|null }}
 */
export function getWorkspaceProgress(specId, opts = {}) {
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const workspace = opts.workspace || (specId ? loadWorkspaceState(storage, specId) : null);
  const progress = computeTaskProgress(workspace?.tasks || []);
  return {
    ...progress,
    lastUpdatedAt: workspace?.meta?.lastUpdatedAt || null
  };
}

/**
 * Map a Workspace primary tab id to the underlying Spec Viewer tab id.
 * @param {string} workspaceTabId
 * @returns {string}
 */
export function resolveViewerTab(workspaceTabId) {
  const found = WORKSPACE_PRIMARY_TABS.find((t) => t.id === workspaceTabId);
  return found ? found.mapsTo : workspaceTabId;
}
