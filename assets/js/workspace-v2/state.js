/**
 * Workspace v2 state helpers — requirements, tasks, versions.
 */

import { REQ_STATUS_SET, REQ_STATUSES } from './constants.js?v=20261228a';
import { normalizeReqStatus } from './mission-control.js?v=20261228a';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function nowIso() {
  return new Date().toISOString();
}

function nextReqId(requirements) {
  let max = 0;
  for (const r of requirements) {
    const m = String(r.id || '').match(/^REQ-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `REQ-${String(max + 1).padStart(3, '0')}`;
}

function nextTaskId(tasks) {
  let max = 0;
  for (const t of tasks) {
    const m = String(t.id || '').match(/^TASK-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `TASK-${String(max + 1).padStart(3, '0')}`;
}

/**
 * Capture a version snapshot before a mutating edit.
 * @param {object} workspace
 * @param {{ label?: string, reason?: string, actor?: string, now?: string }} [meta]
 */
export function snapshotVersion(workspace, meta = {}) {
  const timestamp = meta.now || nowIso();
  const version = {
    id: `ver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actor: meta.actor || 'workspace',
    label: meta.label || 'Auto snapshot',
    reason: meta.reason || 'edit',
    snapshot: {
      requirements: structuredClone(asArray(workspace.requirements)),
      tasks: structuredClone(asArray(workspace.tasks)),
      architecture: structuredClone(workspace.architecture || {}),
      overview: structuredClone(workspace.overview || {})
    }
  };
  return {
    ...workspace,
    versions: [version, ...asArray(workspace.versions)].slice(0, 50),
    meta: { ...(workspace.meta || {}), updatedAt: timestamp }
  };
}

/**
 * Restore a prior version snapshot (records a safety snapshot first).
 * @param {object} workspace
 * @param {string} versionId
 */
export function restoreVersion(workspace, versionId) {
  const versions = asArray(workspace.versions);
  const target = versions.find((v) => v.id === versionId);
  if (!target?.snapshot) return workspace;

  let next = snapshotVersion(workspace, {
    label: `Safety snapshot before restore ${versionId}`,
    reason: 'pre-restore',
    actor: 'workspace'
  });

  const snap = target.snapshot;
  next = {
    ...next,
    requirements: structuredClone(asArray(snap.requirements)),
    tasks: structuredClone(asArray(snap.tasks)),
    architecture: snap.architecture
      ? structuredClone(snap.architecture)
      : next.architecture,
    overview: snap.overview ? structuredClone(snap.overview) : next.overview,
    meta: { ...(next.meta || {}), updatedAt: nowIso(), lastRestoredVersionId: versionId }
  };
  return next;
}

/**
 * @param {object} workspace
 * @param {object} input
 */
export function addRequirement(workspace, input = {}) {
  let next = snapshotVersion(workspace, {
    label: 'Before add requirement',
    reason: 'requirement-add'
  });
  const requirements = asArray(next.requirements);
  const req = {
    id: input.id || nextReqId(requirements),
    title: input.title || 'New requirement',
    description: input.description || '',
    status: normalizeReqStatus(input.status || 'Draft'),
    priority: input.priority || 'Medium',
    acceptanceCriteria: asArray(input.acceptanceCriteria),
    updatedAt: nowIso(),
    linkedTaskIds: asArray(input.linkedTaskIds)
  };
  return { ...next, requirements: [...requirements, req] };
}

/**
 * @param {object} workspace
 * @param {string} reqId
 * @param {object} patch
 */
export function updateRequirement(workspace, reqId, patch = {}) {
  let next = snapshotVersion(workspace, {
    label: `Before update ${reqId}`,
    reason: 'requirement-update'
  });
  const requirements = asArray(next.requirements).map((r) => {
    if (r.id !== reqId) return r;
    const status =
      patch.status != null ? normalizeReqStatus(patch.status) : normalizeReqStatus(r.status);
    return {
      ...r,
      ...patch,
      status: REQ_STATUS_SET.has(status) ? status : r.status,
      updatedAt: nowIso()
    };
  });
  return { ...next, requirements };
}

/**
 * @param {object} workspace
 * @param {object} input
 */
export function addTask(workspace, input = {}) {
  let next = snapshotVersion(workspace, { label: 'Before add task', reason: 'task-add' });
  const tasks = asArray(next.tasks);
  const task = {
    id: input.id || nextTaskId(tasks),
    title: input.title || 'New task',
    description: input.description || '',
    status: input.status || 'todo',
    priority: input.priority ?? 3,
    requirementIds: asArray(input.requirementIds || (input.requirementId ? [input.requirementId] : [])),
    blockedBy: asArray(input.blockedBy),
    updatedAt: nowIso()
  };
  return { ...next, tasks: [...tasks, task] };
}

/**
 * @param {object} workspace
 * @param {string} taskId
 * @param {object} patch
 */
export function updateTask(workspace, taskId, patch = {}) {
  let next = snapshotVersion(workspace, {
    label: `Before update ${taskId}`,
    reason: 'task-update'
  });
  const tasks = asArray(next.tasks).map((t) => {
    if (t.id !== taskId) return t;
    const status = patch.status != null ? patch.status : t.status;
    const completedAt =
      status === 'done' ? patch.completedAt || t.completedAt || nowIso() : patch.status ? null : t.completedAt;
    return {
      ...t,
      ...patch,
      status,
      completedAt,
      updatedAt: nowIso()
    };
  });
  return { ...next, tasks };
}

/**
 * Toggle task done / todo.
 * @param {object} workspace
 * @param {string} taskId
 */
export function toggleTaskDone(workspace, taskId) {
  const task = asArray(workspace.tasks).find((t) => t.id === taskId);
  if (!task) return workspace;
  const status = task.status === 'done' ? 'todo' : 'done';
  return updateTask(workspace, taskId, { status });
}

/**
 * Filter tasks by status / requirement / query.
 * @param {object[]} tasks
 * @param {{ status?: string, requirementId?: string, query?: string }} [filter]
 */
export function filterTasks(tasks, filter = {}) {
  const list = asArray(tasks);
  const q = String(filter.query || '')
    .trim()
    .toLowerCase();
  return list.filter((t) => {
    if (filter.status && filter.status !== 'all' && t.status !== filter.status) return false;
    if (filter.requirementId) {
      const ids = asArray(t.requirementIds);
      if (!ids.includes(filter.requirementId) && t.requirementId !== filter.requirementId) {
        return false;
      }
    }
    if (q) {
      const hay = `${t.id} ${t.title} ${t.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Apply a chat suggestedAction locally (demo / offline).
 * @param {object} workspace
 * @param {object} action
 */
export function applySuggestedActionLocally(workspace, action) {
  if (!action) return workspace;
  const type = action.type || action.payload?.type;
  const payload = action.payload || {};

  if (type === 'add_requirement') {
    return addRequirement(workspace, {
      title: payload.title || action.title || 'New requirement',
      description: payload.description || action.summary || '',
      status: payload.status || 'Draft',
      acceptanceCriteria: payload.acceptanceCriteria || []
    });
  }

  if (type === 'add_task') {
    return addTask(workspace, {
      title: payload.title || action.title || 'New task',
      description: payload.description || action.summary || '',
      requirementIds: payload.requirementIds || [],
      status: payload.status || 'todo'
    });
  }

  if (type === 'update_requirement' && payload.requirementId) {
    return updateRequirement(workspace, payload.requirementId, payload);
  }

  return workspace;
}

export { nextReqId, nextTaskId, REQ_STATUSES };
