/**
 * Lightweight client-side version history with safe 1-click restore.
 */

const MAX_SNAPSHOTS = 40;

/**
 * @param {object} partial
 * @returns {object}
 */
export function createSnapshot(partial = {}) {
  const id =
    partial.id ||
    `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    createdAt: partial.createdAt || new Date().toISOString(),
    label: String(partial.label || 'Snapshot').trim() || 'Snapshot',
    reason: partial.reason || 'manual-edit',
    snapshot: clonePayload(partial.snapshot || {})
  };
}

function clonePayload(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return {};
  }
}

/**
 * @param {object[]} history
 * @param {object} entry
 * @param {{ max?: number }} [opts]
 * @returns {object[]}
 */
export function pushSnapshot(history, entry, opts = {}) {
  const max = opts.max || MAX_SNAPSHOTS;
  const next = [createSnapshot(entry), ...(Array.isArray(history) ? history : [])];
  return next.slice(0, max);
}

/**
 * Save a snapshot before a meaningful edit when the payload actually changes.
 * @param {object[]} history
 * @param {object} currentPayload
 * @param {{ label?: string, reason?: string }} meta
 * @returns {{ history: object[], saved: boolean }}
 */
export function snapshotBeforeEdit(history, currentPayload, meta = {}) {
  const reason = meta.reason || 'manual-edit';
  const label = meta.label || defaultLabelForReason(reason);
  const serialized = JSON.stringify(currentPayload || {});
  const latest = Array.isArray(history) && history[0] ? history[0] : null;
  if (latest && JSON.stringify(latest.snapshot || {}) === serialized) {
    return { history: history || [], saved: false };
  }
  return {
    history: pushSnapshot(history, {
      label,
      reason,
      snapshot: currentPayload
    }),
    saved: true
  };
}

/**
 * Restore a snapshot. Always saves a pre-restore snapshot first so restore is reversible.
 * @param {object[]} history
 * @param {string} snapshotId
 * @param {object} currentPayload
 * @returns {{ history: object[], restored: object|null, ok: boolean, error?: string }}
 */
export function restoreSnapshot(history, snapshotId, currentPayload) {
  const list = Array.isArray(history) ? history : [];
  const target = list.find((entry) => entry.id === snapshotId);
  if (!target) {
    return { history: list, restored: null, ok: false, error: 'Snapshot not found' };
  }

  const withPreRestore = pushSnapshot(list, {
    label: `Before restore of ${target.label}`,
    reason: 'pre-restore',
    snapshot: currentPayload
  });

  return {
    history: withPreRestore,
    restored: clonePayload(target.snapshot),
    ok: true
  };
}

/**
 * @param {string} reason
 * @returns {string}
 */
export function defaultLabelForReason(reason) {
  switch (reason) {
    case 'requirement-update':
      return 'Before requirement update';
    case 'ai-refine':
      return 'Before AI refine';
    case 'pre-restore':
      return 'Before restore';
    case 'upgrade':
      return 'Workspace upgrade';
    case 'task-update':
      return 'Before task update';
    case 'manual-edit':
    default:
      return 'Before manual edit';
  }
}

/**
 * Build the payload that history tracks for workspace living state.
 * @param {{ requirements?: object[], tasks?: object[], overview?: unknown }} state
 * @returns {object}
 */
export function buildHistoryPayload(state = {}) {
  return {
    requirements: Array.isArray(state.requirements) ? state.requirements : [],
    tasks: Array.isArray(state.tasks) ? state.tasks : [],
    overview: state.overview ?? null
  };
}
