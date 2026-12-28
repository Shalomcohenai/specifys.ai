/**
 * Mission Control pure helpers — traceability, drift, proposals, next-task launcher.
 */

import { REQ_STATUSES, REQ_STATUS_SET } from './constants.js?v=20261228a';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Normalize a requirement status into the Mission Control lifecycle.
 * @param {string} [status]
 * @returns {string}
 */
export function normalizeReqStatus(status) {
  const raw = String(status || '').trim();
  if (REQ_STATUS_SET.has(raw)) return raw;
  const map = {
    draft: 'Draft',
    approved: 'Approved',
    'in progress': 'In Dev',
    'in_progress': 'In Dev',
    'in-dev': 'In Dev',
    'in dev': 'In Dev',
    in_dev: 'In Dev',
    done: 'Done',
    completed: 'Done',
    verified: 'Verified'
  };
  return map[raw.toLowerCase()] || 'Draft';
}

/**
 * Build requirement → task traceability rows + coverage.
 * @param {object} workspace
 * @returns {{ rows: object[], coveragePercent: number, totals: object }}
 */
export function buildTraceabilityMatrix(workspace) {
  const requirements = asArray(workspace?.requirements);
  const tasks = asArray(workspace?.tasks);

  const rows = requirements.map((req) => {
    const status = normalizeReqStatus(req.status);
    const linked = tasks.filter((t) => {
      const ids = asArray(t.requirementIds);
      if (ids.includes(req.id)) return true;
      return t.requirementId === req.id;
    });
    const doneTasks = linked.filter((t) => t.status === 'done').length;
    const linkedCount = linked.length;
    const rowCoverage =
      linkedCount === 0 ? (status === 'Verified' || status === 'Done' ? 100 : 0) : Math.round((doneTasks / linkedCount) * 100);

    return {
      id: req.id,
      title: req.title || req.id,
      status,
      lifecycle: REQ_STATUSES,
      statusIndex: Math.max(0, REQ_STATUSES.indexOf(status)),
      linkedTaskCount: linkedCount,
      doneTaskCount: doneTasks,
      coveragePercent: rowCoverage,
      linkedTaskIds: linked.map((t) => t.id)
    };
  });

  const withTasks = rows.filter((r) => r.linkedTaskCount > 0).length;
  // Header KPI matches row math: average of per-requirement coverage percents.
  const coveragePercent =
    rows.length === 0
      ? 0
      : Math.round(rows.reduce((sum, r) => sum + r.coveragePercent, 0) / rows.length);

  const byStatus = Object.fromEntries(REQ_STATUSES.map((s) => [s, 0]));
  for (const row of rows) byStatus[row.status] = (byStatus[row.status] || 0) + 1;

  return {
    rows,
    coveragePercent,
    totals: {
      requirements: rows.length,
      withTasks,
      byStatus
    }
  };
}

/**
 * Detect requirements modified after linked tasks were completed, or flagged externally.
 * @param {object} workspace
 * @returns {object[]}
 */
export function detectSpecDrift(workspace) {
  const requirements = asArray(workspace?.requirements);
  const tasks = asArray(workspace?.tasks);
  const acknowledged = new Set(asArray(workspace?.acknowledgedDriftIds));
  const flagged = asArray(workspace?.driftAlerts);
  const alerts = [];

  for (const req of requirements) {
    const linkedDone = tasks.filter((t) => {
      const ids = asArray(t.requirementIds);
      const linked = ids.includes(req.id) || t.requirementId === req.id;
      return linked && t.status === 'done' && t.completedAt;
    });
    if (!linkedDone.length) continue;

    const latestDone = linkedDone.reduce((max, t) => {
      const ts = Date.parse(t.completedAt || t.updatedAt || 0);
      return ts > max ? ts : max;
    }, 0);
    const reqUpdated = Date.parse(req.updatedAt || 0);
    if (reqUpdated > latestDone) {
      const id = `drift_${req.id}_post_complete`;
      alerts.push({
        id,
        requirementId: req.id,
        title: req.title || req.id,
        reason: 'Requirement modified after linked task(s) were completed',
        source: 'workspace',
        severity: 'high',
        requirementUpdatedAt: req.updatedAt,
        taskCompletedAt: new Date(latestDone).toISOString(),
        acknowledged: acknowledged.has(id)
      });
    }
  }

  for (const flag of flagged) {
    const id = flag.id || `drift_flag_${flag.requirementId || 'unknown'}`;
    if (alerts.some((a) => a.id === id)) continue;
    alerts.push({
      id,
      requirementId: flag.requirementId || null,
      title: flag.title || flag.requirementId || 'External drift',
      reason: flag.reason || 'Flagged by IDE/GitHub',
      source: flag.source || 'ide',
      severity: flag.severity || 'medium',
      acknowledged: acknowledged.has(id)
    });
  }

  return alerts.filter((a) => !a.acknowledged);
}

/**
 * @param {object} workspace
 * @param {string} driftId
 * @returns {object}
 */
export function acknowledgeDrift(workspace, driftId) {
  const acknowledgedDriftIds = Array.from(
    new Set([...asArray(workspace?.acknowledgedDriftIds), driftId].filter(Boolean))
  );
  return { ...workspace, acknowledgedDriftIds };
}

/**
 * Pending IDE proposals inbox.
 * @param {object} workspace
 * @returns {object[]}
 */
export function getPendingProposals(workspace) {
  return asArray(workspace?.proposals).filter((p) => (p.status || 'pending') === 'pending');
}

/**
 * Approve a proposal: merge into live requirement + record a version snapshot.
 * @param {object} workspace
 * @param {string} proposalId
 * @param {{ actor?: string, now?: string }} [opts]
 * @returns {{ workspace: object, version: object|null, proposal: object|null }}
 */
export function approveProposal(workspace, proposalId, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const actor = opts.actor || 'workspace';
  const proposals = asArray(workspace.proposals);
  const proposal = proposals.find((p) => p.id === proposalId);
  if (!proposal || proposal.status !== 'pending') {
    return { workspace, version: null, proposal: null };
  }

  const prior = {
    requirements: structuredClone(asArray(workspace.requirements)),
    tasks: structuredClone(asArray(workspace.tasks)),
    architecture: structuredClone(workspace.architecture || {})
  };

  const change = proposal.proposedChange || {};
  let requirements = asArray(workspace.requirements).map((r) => {
    if (r.id !== proposal.requirementId) return r;
    return {
      ...r,
      title: change.title != null ? change.title : r.title,
      description: change.description != null ? change.description : r.description,
      acceptanceCriteria:
        change.acceptanceCriteria != null ? change.acceptanceCriteria : r.acceptanceCriteria,
      status: change.status != null ? normalizeReqStatus(change.status) : r.status,
      updatedAt: now
    };
  });

  if (proposal.requirementId && !requirements.some((r) => r.id === proposal.requirementId)) {
    requirements = [
      ...requirements,
      {
        id: proposal.requirementId,
        title: change.title || proposal.title || proposal.requirementId,
        description: change.description || proposal.summary || '',
        status: normalizeReqStatus(change.status || 'Draft'),
        priority: change.priority || 'Medium',
        acceptanceCriteria: change.acceptanceCriteria || [],
        updatedAt: now,
        linkedTaskIds: []
      }
    ];
  }

  const version = {
    id: `ver_${Date.now().toString(36)}`,
    timestamp: now,
    actor,
    label: `Approved IDE proposal: ${proposal.title || proposalId}`,
    reason: 'ide-proposal-approve',
    proposalId,
    snapshot: prior
  };

  const nextProposals = proposals.map((p) =>
    p.id === proposalId ? { ...p, status: 'approved', resolvedAt: now } : p
  );

  return {
    workspace: {
      ...workspace,
      requirements,
      proposals: nextProposals,
      versions: [version, ...asArray(workspace.versions)],
      meta: { ...(workspace.meta || {}), updatedAt: now }
    },
    version,
    proposal: { ...proposal, status: 'approved', resolvedAt: now }
  };
}

/**
 * Reject a pending proposal.
 * @param {object} workspace
 * @param {string} proposalId
 * @param {{ now?: string }} [opts]
 */
export function rejectProposal(workspace, proposalId, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const proposals = asArray(workspace.proposals).map((p) =>
    p.id === proposalId && p.status === 'pending'
      ? { ...p, status: 'rejected', resolvedAt: now }
      : p
  );
  return {
    ...workspace,
    proposals,
    meta: { ...(workspace.meta || {}), updatedAt: now }
  };
}

const PRIORITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

function taskPriorityRank(task, requirements) {
  if (typeof task.priority === 'number') return task.priority;
  const reqId = asArray(task.requirementIds)[0] || task.requirementId;
  const req = requirements.find((r) => r.id === reqId);
  const label = req?.priority || task.priorityLabel || 'Medium';
  return PRIORITY_RANK[label] ?? 50;
}

/**
 * Highest-priority unblocked Dev Task for the agent launcher.
 * @param {object} workspace
 * @returns {object|null}
 */
export function selectNextTaskForAgent(workspace) {
  const tasks = asArray(workspace?.tasks);
  const requirements = asArray(workspace?.requirements);
  const doneIds = new Set(tasks.filter((t) => t.status === 'done').map((t) => t.id));

  const candidates = tasks.filter((t) => {
    if (t.status === 'done' || t.status === 'blocked') return false;
    const blockers = asArray(t.blockedBy);
    return blockers.every((id) => doneIds.has(id));
  });

  if (!candidates.length) return null;

  candidates.sort((a, b) => {
    const pa = taskPriorityRank(a, requirements);
    const pb = taskPriorityRank(b, requirements);
    if (pa !== pb) return pa - pb;
    const sa = a.status === 'in_progress' ? 0 : 1;
    const sb = b.status === 'in_progress' ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return String(a.id).localeCompare(String(b.id));
  });

  return candidates[0];
}

function promptText(value, fallback = '') {
  if (value == null) return fallback;
  if (typeof value === 'object') return fallback;
  const s = String(value).trim();
  if (!s || s === 'undefined' || s === 'null') return fallback;
  return s;
}

/**
 * Copy-ready agent prompt for a Dev Task.
 * @param {object} task
 * @param {object} workspace
 * @returns {string}
 */
export function buildAgentPrompt(task, workspace) {
  if (!task) return '';
  const requirements = asArray(workspace?.requirements).filter((r) => {
    const ids = asArray(task.requirementIds);
    return ids.includes(r.id) || task.requirementId === r.id;
  });
  const title = promptText(workspace?.title, 'Spec');
  const taskId = promptText(task.id, 'TASK');
  const taskTitle = promptText(task.title, 'Untitled task');
  const lines = [
    `# Agent task: ${taskId} — ${taskTitle}`,
    '',
    `Project: ${title}`,
    '',
    '## Task',
    promptText(task.description, taskTitle),
    '',
    '## Linked requirements'
  ];

  if (!requirements.length) {
    lines.push('- None linked');
  } else {
    for (const r of requirements) {
      const reqId = promptText(r.id, 'REQ');
      const reqTitle = promptText(r.title, 'Untitled requirement');
      lines.push(`- ${reqId} [${normalizeReqStatus(r.status)}] ${reqTitle}`);
      const desc = promptText(r.description);
      if (desc) lines.push(`  ${desc}`);
      for (const ac of asArray(r.acceptanceCriteria)) {
        const criterion = promptText(ac);
        if (criterion) lines.push(`  - AC: ${criterion}`);
      }
    }
  }

  const screens = asArray(workspace?.screens);
  if (screens.length) {
    lines.push('', '## Screens in this Spec');
    for (const s of screens.slice(0, 8)) {
      const sid = promptText(s.id);
      const sname = promptText(s.name || s.title);
      if (!sid && !sname) continue;
      lines.push(`- ${[sid, sname].filter(Boolean).join(' · ')}`);
    }
  }

  const integrations = asArray(workspace?.integrations);
  if (integrations.length) {
    lines.push('', '## Integrations in this Spec');
    for (const i of integrations.slice(0, 8)) {
      const iname = promptText(i.name || i.label);
      const purpose = promptText(i.purpose || i.description);
      if (!iname) continue;
      lines.push(purpose ? `- ${iname}: ${purpose}` : `- ${iname}`);
    }
  }

  lines.push('', '## Instructions');
  lines.push('- Implement only this task.');
  lines.push('- Cite REQ-IDs in commits and PR description.');
  lines.push('- Verify acceptance criteria before marking done.');
  lines.push('');
  return lines.join('\n');
}
