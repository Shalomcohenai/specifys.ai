'use strict';

const {
  WORKSPACE_DOC_ID,
  REQUIREMENT_STATUSES,
  TASK_STATUSES,
  PROPOSAL_STATUSES
} = require('./constants');
const {
  nowIso,
  requirementContentHash,
  normalizeReqId,
  normalizeTaskId,
  newEntityId,
  deepClone,
  extractRefs
} = require('./utils');

function defaultEvaluateProposalImpact(...args) {
  return require('../control-plane-ai').evaluateProposalImpact(...args);
}

function defaultEvaluateProposalImpactHeuristic(...args) {
  return require('../control-plane-ai').evaluateProposalImpactHeuristic(...args);
}

/**
 * Offline / graceful fallback impact object when AI evaluation fails hard.
 */
function buildOfflineImpactFallback(proposal, err) {
  return {
    summary:
      'Impact analysis unavailable (offline or AI error). Proposal stored as pending for human review.',
    affectedTaskIds: [],
    riskLevel: 'medium',
    breakingChange: false,
    recommendation: 'approve_with_changes',
    source: 'offline-fallback',
    error: err && err.message ? String(err.message).slice(0, 500) : undefined,
    proposalIdHint: proposal?.requirementId || null
  };
}

/**
 * @param {object} deps
 * @param {FirebaseFirestore.Firestore} deps.db
 * @param {{ FieldValue?: { serverTimestamp: Function } }} [deps.admin]
 * @param {Function} [deps.evaluateProposalImpact]
 * @param {Function} [deps.evaluateProposalImpactHeuristic]
 */
function createWorkspaceService(deps) {
  if (!deps || !deps.db) {
    throw new Error('createWorkspaceService requires deps.db');
  }
  const db = deps.db;
  const evaluateProposalImpactFn =
    deps.evaluateProposalImpact || defaultEvaluateProposalImpact;
  const evaluateProposalImpactHeuristicFn =
    deps.evaluateProposalImpactHeuristic || defaultEvaluateProposalImpactHeuristic;

  function workspaceRef(specId) {
    return db.collection('specs').doc(specId).collection('workspace').doc(WORKSPACE_DOC_ID);
  }

  function versionsRef(specId) {
    return db.collection('specs').doc(specId).collection('versions');
  }

  function specsRef() {
    return db.collection('specs');
  }

  /**
   * Verify the authenticated user owns the spec.
   * @returns {Promise<{ id: string, data: object }>}
   */
  async function verifySpecOwnership(specId, userId) {
    const snap = await specsRef().doc(specId).get();
    if (!snap.exists) {
      const err = new Error('Specification not found');
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }
    const data = snap.data() || {};
    if (data.userId !== userId) {
      const err = new Error('Unauthorized: User does not own this spec');
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }
    return { id: snap.id, data };
  }

  function emptyWorkspace(overrides = {}) {
    const ts = nowIso();
    return {
      requirements: [],
      tasks: [],
      proposedChanges: [],
      driftAlerts: [],
      version: 1,
      updatedAt: ts,
      ...overrides
    };
  }

  function normalizeRequirement(raw, index = 0) {
    const id = normalizeReqId(raw?.id, index);
    const title = String(raw?.title || raw?.name || 'Requirement').slice(0, 500);
    const description = String(raw?.description || raw?.summary || '').slice(0, 20000);
    const acceptanceCriteria = Array.isArray(raw?.acceptanceCriteria)
      ? raw.acceptanceCriteria.map((c) => String(c)).slice(0, 100)
      : [];
    let status = String(raw?.status || 'draft').toLowerCase();
    if (!REQUIREMENT_STATUSES.includes(status)) status = 'draft';
    const priority = raw?.priority != null ? raw.priority : 'medium';
    const updatedAt = raw?.updatedAt || nowIso();
    const contentHash =
      raw?.contentHash && typeof raw.contentHash === 'string'
        ? raw.contentHash
        : requirementContentHash({ title, description, acceptanceCriteria });
    return {
      id,
      title,
      description,
      acceptanceCriteria,
      status,
      priority,
      contentHash,
      updatedAt
    };
  }

  function normalizeTask(raw, index = 0) {
    const id = normalizeTaskId(raw?.id, index);
    let status = String(raw?.status || 'todo').toLowerCase();
    if (status === 'in-progress') status = 'in_progress';
    if (!TASK_STATUSES.includes(status)) status = 'todo';
    return {
      id,
      requirementId: raw?.requirementId ? normalizeReqId(raw.requirementId) : null,
      title: String(raw?.title || raw?.name || 'Task').slice(0, 500),
      status,
      agentNotes: Array.isArray(raw?.agentNotes) ? raw.agentNotes.map((n) => ({ ...n })) : [],
      linkedPrs: Array.isArray(raw?.linkedPrs) ? raw.linkedPrs.map((p) => ({ ...p })) : [],
      updatedAt: raw?.updatedAt || nowIso()
    };
  }

  /**
   * Derive structured workspace from a legacy spec document (non-destructive).
   */
  function deriveFromLegacySpec(specData) {
    const requirements = [];
    if (Array.isArray(specData?.requirements)) {
      specData.requirements.filter(Boolean).forEach((r, i) => {
        requirements.push(normalizeRequirement(r, i));
      });
    } else {
      let overview = specData?.overview;
      if (typeof overview === 'string') {
        try {
          const parsed = JSON.parse(overview);
          if (parsed && typeof parsed === 'object') overview = parsed.overview || parsed;
        } catch {
          /* keep string */
        }
      }
      if (overview && typeof overview === 'object') {
        if (Array.isArray(overview.epics)) {
          for (const epic of overview.epics) {
            if (!epic) continue;
            if (Array.isArray(epic.stories)) {
              for (const story of epic.stories) {
                if (!story) continue;
                requirements.push(
                  normalizeRequirement(
                    {
                      id: story.id,
                      title: story.title || story.name,
                      description: story.description || '',
                      acceptanceCriteria: story.acceptanceCriteria || story.ac || []
                    },
                    requirements.length
                  )
                );
              }
            } else {
              requirements.push(
                normalizeRequirement(
                  {
                    id: epic.id || epic.name,
                    title: epic.name || epic.title,
                    description: epic.description || ''
                  },
                  requirements.length
                )
              );
            }
          }
        }
        if (Array.isArray(overview.coreFeaturesOverview)) {
          overview.coreFeaturesOverview.forEach((f, i) => {
            requirements.push(
              normalizeRequirement(
                {
                  id: `feature-${i + 1}`,
                  title: typeof f === 'string' ? f : f?.name || `Feature ${i + 1}`,
                  description: typeof f === 'string' ? f : f?.description || ''
                },
                requirements.length
              )
            );
          });
        }
      }
    }

    const tasks = [];
    if (Array.isArray(specData?.tasks)) {
      specData.tasks.filter(Boolean).forEach((t, i) => {
        tasks.push(normalizeTask(t, i));
      });
    }

    return emptyWorkspace({
      requirements,
      tasks,
      version: 1,
      updatedAt: nowIso()
    });
  }

  /**
   * Write an immutable version snapshot. Never overwrites prior snapshots.
   */
  async function writeVersionSnapshot(specId, { version, source, actor, summary, state }) {
    const createdAt = nowIso();
    const docId = `v${version}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const record = {
      version,
      source: String(source || 'unknown'),
      actor: String(actor || 'system'),
      summary: String(summary || '').slice(0, 2000),
      state: deepClone(state),
      createdAt
    };
    await versionsRef(specId).doc(docId).set(record);
    return { id: docId, ...record };
  }

  /**
   * Persist workspace state and append a version snapshot.
   */
  async function persistState(specId, state, meta) {
    const next = {
      ...state,
      updatedAt: nowIso()
    };
    await workspaceRef(specId).set(deepClone(next));
    const snapshot = await writeVersionSnapshot(specId, {
      version: next.version,
      source: meta.source,
      actor: meta.actor,
      summary: meta.summary,
      state: next
    });
    return { state: next, snapshot };
  }

  /**
   * Load workspace state, auto-migrating from legacy spec when missing.
   */
  async function getOrMigrateWorkspace(specId, userId, { actor } = {}) {
    const { data: specData } = await verifySpecOwnership(specId, userId);
    const snap = await workspaceRef(specId).get();
    if (snap.exists) {
      const state = snap.data();
      return { state, migrated: false, specData };
    }

    const migrated = deriveFromLegacySpec(specData);
    const { state } = await persistState(specId, migrated, {
      source: 'legacy_migration',
      actor: actor || userId,
      summary: 'Automatic non-destructive migration from legacy spec document'
    });
    return { state, migrated: true, specData };
  }

  async function getWorkspace(specId, userId) {
    const { state, migrated, specData } = await getOrMigrateWorkspace(specId, userId, {
      actor: userId
    });
    // Spec title is canonical (rename updates Spec; workspace/state.title can lag).
    // Prefer Spec so already-renamed docs show the new name in Workspace / exports.
    const title =
      specData?.title ||
      specData?.specV2?.title ||
      specData?.specV2?.overview?.appName ||
      (state && state.title) ||
      null;
    const workspace = title
      ? { ...state, title: String(title).slice(0, 500) }
      : state;
    return { workspace, migrated };
  }

  /**
   * Full replace / upsert of workspace payload (validated).
   */
  async function putWorkspace(specId, userId, body) {
    await verifySpecOwnership(specId, userId);
    const existingSnap = await workspaceRef(specId).get();
    const prev = existingSnap.exists ? existingSnap.data() : null;
    const nextVersion = prev ? Number(prev.version || 0) + 1 : 1;

    const requirements = Array.isArray(body?.requirements)
      ? body.requirements.map((r, i) => normalizeRequirement(r, i))
      : prev?.requirements || [];
    const tasks = Array.isArray(body?.tasks)
      ? body.tasks.map((t, i) => normalizeTask(t, i))
      : prev?.tasks || [];
    const proposedChanges = Array.isArray(body?.proposedChanges)
      ? body.proposedChanges
      : prev?.proposedChanges || [];
    const driftAlerts = Array.isArray(body?.driftAlerts)
      ? body.driftAlerts
      : prev?.driftAlerts || [];

    const title =
      body?.title != null
        ? String(body.title).slice(0, 500)
        : prev?.title != null
          ? String(prev.title).slice(0, 500)
          : undefined;
    const state = {
      ...(title ? { title } : {}),
      requirements,
      tasks,
      proposedChanges,
      driftAlerts,
      version: nextVersion,
      updatedAt: nowIso()
    };

    const { state: saved, snapshot } = await persistState(specId, state, {
      source: 'workspace_put',
      actor: userId,
      summary: `PUT workspace → v${nextVersion}`
    });
    return { workspace: saved, snapshot };
  }

  async function patchTask(specId, userId, taskId, patch) {
    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const idx = state.tasks.findIndex((t) => t.id === taskId || t.id === normalizeTaskId(taskId));
    if (idx < 0) {
      const err = new Error(`Task not found: ${taskId}`);
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }

    const task = { ...state.tasks[idx] };
    if (patch.status != null) {
      let status = String(patch.status).toLowerCase();
      if (status === 'in-progress') status = 'in_progress';
      if (!TASK_STATUSES.includes(status)) {
        const err = new Error(`Invalid task status. Allowed: ${TASK_STATUSES.join(', ')}`);
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      task.status = status;
    }
    if (patch.title != null) task.title = String(patch.title).slice(0, 500);
    if (patch.requirementId != null) task.requirementId = normalizeReqId(patch.requirementId);
    if (Array.isArray(patch.agentNotes)) task.agentNotes = patch.agentNotes;
    if (Array.isArray(patch.linkedPrs)) task.linkedPrs = patch.linkedPrs;
    if (patch.note) {
      task.agentNotes = [
        ...(task.agentNotes || []),
        { text: String(patch.note).slice(0, 4000), at: nowIso(), by: userId }
      ];
    }
    task.updatedAt = nowIso();

    const tasks = [...state.tasks];
    tasks[idx] = task;
    const next = {
      ...state,
      tasks,
      version: Number(state.version || 0) + 1
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: 'task_patch',
      actor: userId,
      summary: `PATCH task ${task.id} → ${task.status}`
    });
    return { workspace: saved, task, snapshot };
  }

  /**
   * Approve or reject a pending proposal.
   * Approving applies changes to the requirement, updates contentHash & updatedAt.
   */
  async function decideProposal(specId, userId, proposalId, decision) {
    const action = String(decision?.decision || decision?.status || '').toLowerCase();
    if (action !== 'approve' && action !== 'approved' && action !== 'reject' && action !== 'rejected') {
      const err = new Error('decision must be "approve" or "reject"');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    const approved = action === 'approve' || action === 'approved';

    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const pIdx = state.proposedChanges.findIndex((p) => p.id === proposalId);
    if (pIdx < 0) {
      const err = new Error(`Proposal not found: ${proposalId}`);
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }
    const proposal = { ...state.proposedChanges[pIdx] };
    if (proposal.status !== 'pending') {
      const err = new Error(`Proposal is already ${proposal.status}`);
      err.statusCode = 409;
      err.code = 'CONFLICT';
      throw err;
    }

    const decidedAt = nowIso();
    proposal.status = approved ? 'approved' : 'rejected';
    proposal.decidedAt = decidedAt;
    proposal.decidedBy = userId;

    let requirements = [...state.requirements];
    if (approved) {
      const rIdx = requirements.findIndex(
        (r) => r.id === proposal.requirementId || r.id === normalizeReqId(proposal.requirementId)
      );
      if (rIdx < 0) {
        const err = new Error(`Requirement not found for proposal: ${proposal.requirementId}`);
        err.statusCode = 404;
        err.code = 'RESOURCE_NOT_FOUND';
        throw err;
      }
      const req = { ...requirements[rIdx] };
      if (proposal.proposedTitle != null) req.title = String(proposal.proposedTitle).slice(0, 500);
      if (proposal.proposedDescription != null) {
        req.description = String(proposal.proposedDescription).slice(0, 20000);
      }
      if (Array.isArray(proposal.proposedAcceptanceCriteria)) {
        req.acceptanceCriteria = proposal.proposedAcceptanceCriteria.map((c) => String(c));
      }
      req.updatedAt = decidedAt;
      req.contentHash = requirementContentHash(req);
      requirements[rIdx] = req;
    }

    const proposedChanges = [...state.proposedChanges];
    proposedChanges[pIdx] = proposal;

    const next = {
      ...state,
      requirements,
      proposedChanges,
      version: Number(state.version || 0) + 1
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: approved ? 'proposal_approved' : 'proposal_rejected',
      actor: userId,
      summary: `${approved ? 'Approved' : 'Rejected'} proposal ${proposalId}`
    });
    return { workspace: saved, proposal, snapshot };
  }

  // ─── MCP / scoped-token mutations (caller already verified ownership) ───

  async function listProjectsForUser(userId) {
    const snap = await specsRef().where('userId', '==', userId).get();
    return snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        title: data.title || null,
        updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? data.updatedAt ?? null,
        createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? data.createdAt ?? null
      };
    });
  }

  async function updateTaskStatus(specId, userId, taskId, status, actorMeta = {}) {
    return patchTask(specId, userId, taskId, {
      status,
      ...(actorMeta.note ? { note: actorMeta.note } : {})
    });
  }

  async function logDevNote(specId, userId, taskId, note) {
    return patchTask(specId, userId, taskId, { note });
  }

  /**
   * Create a pending proposal — NEVER auto-overwrites an approved requirement.
   * Attaches impactAnalysis for Mission Control; AI failures NEVER block creation.
   */
  async function proposeRequirementChange(specId, userId, payload, source = 'mcp') {
    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const requirementId = normalizeReqId(payload.requirementId);
    const req = state.requirements.find((r) => r.id === requirementId);
    if (!req) {
      const err = new Error(`Requirement not found: ${requirementId}`);
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }

    const proposal = {
      id: newEntityId('prop'),
      requirementId,
      proposedTitle: payload.proposedTitle != null ? String(payload.proposedTitle) : req.title,
      proposedDescription:
        payload.proposedDescription != null ? String(payload.proposedDescription) : req.description,
      proposedAcceptanceCriteria: Array.isArray(payload.proposedAcceptanceCriteria)
        ? payload.proposedAcceptanceCriteria.map((c) => String(c))
        : [...(req.acceptanceCriteria || [])],
      reason: String(payload.reason || '').slice(0, 4000),
      source: String(source || 'mcp'),
      actor: userId,
      status: 'pending',
      createdAt: nowIso(),
      decidedAt: null,
      decidedBy: null
    };

    // Non-blocking impact analysis — missing API keys / transient AI errors must not
    // prevent creating the pending proposal for the Workspace Mission Control inbox.
    let impactAnalysis;
    try {
      impactAnalysis = await evaluateProposalImpactFn({
        proposal: {
          requirementId: proposal.requirementId,
          proposedTitle: proposal.proposedTitle,
          proposedDescription: proposal.proposedDescription,
          proposedAcceptanceCriteria: proposal.proposedAcceptanceCriteria,
          reason: proposal.reason,
          currentTitle: req.title,
          currentDescription: req.description,
          currentAcceptanceCriteria: req.acceptanceCriteria
        },
        requirements: state.requirements,
        tasks: state.tasks,
        architectureSummary: payload.architectureSummary || state.architectureSummary || '',
        offline: payload.offline === true,
        preferHeuristic: payload.preferHeuristic === true,
        client: payload.client,
        apiKey: payload.apiKey,
        disableOpenAI: payload.disableOpenAI
      });
    } catch (err) {
      try {
        impactAnalysis = evaluateProposalImpactHeuristicFn({
          proposal,
          requirements: state.requirements,
          tasks: state.tasks,
          architectureSummary: payload.architectureSummary || state.architectureSummary || ''
        });
        if (impactAnalysis && typeof impactAnalysis === 'object') {
          impactAnalysis = {
            ...impactAnalysis,
            source: 'heuristic-fallback',
            underlyingSource: impactAnalysis.source || 'heuristic',
            error: err && err.message ? String(err.message).slice(0, 500) : undefined
          };
        }
      } catch (heuristicErr) {
        impactAnalysis = buildOfflineImpactFallback(proposal, heuristicErr || err);
      }
    }

    if (!impactAnalysis || typeof impactAnalysis !== 'object') {
      impactAnalysis = buildOfflineImpactFallback(proposal, null);
    }

    proposal.impactAnalysis = impactAnalysis;

    // Explicit invariant: never mutate the requirement here.
    const next = {
      ...state,
      proposedChanges: [...state.proposedChanges, proposal],
      version: Number(state.version || 0) + 1
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: 'propose_requirement_change',
      actor: userId,
      summary: `Pending proposal ${proposal.id} for ${requirementId} (requirement untouched)`
    });
    return { workspace: saved, proposal, snapshot, requirementUnchanged: deepClone(req) };
  }

  async function reportDrift(specId, userId, payload, source = 'mcp') {
    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const requirementId = payload.requirementId ? normalizeReqId(payload.requirementId) : null;
    const alert = {
      id: newEntityId('drift'),
      requirementId,
      severity: String(payload.severity || 'medium').toLowerCase(),
      reason: String(payload.reason || '').slice(0, 4000),
      source: String(source || payload.source || 'mcp'),
      status: 'open',
      createdAt: nowIso()
    };
    const next = {
      ...state,
      driftAlerts: [...state.driftAlerts, alert],
      version: Number(state.version || 0) + 1
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: 'report_drift',
      actor: userId,
      summary: `Drift alert ${alert.id}${requirementId ? ` for ${requirementId}` : ''}`
    });
    return { workspace: saved, alert, snapshot };
  }

  /**
   * Persist a batch of drift-scan alerts (append) + version snapshot.
   * @param {string} specId
   * @param {string} userId
   * @param {Array<object>} alerts — from detectDrift().alerts (or workspace-shaped)
   * @param {{ summary?: object, replace?: boolean }} [meta]
   */
  async function applyDriftScan(specId, userId, alerts, meta = {}) {
    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const ts = nowIso();
    const shaped = (Array.isArray(alerts) ? alerts : []).map((raw) => {
      if (raw && raw.id && raw.status) {
        return {
          ...raw,
          requirementId: raw.requirementId ? normalizeReqId(raw.requirementId) : null,
          createdAt: raw.createdAt || ts
        };
      }
      return {
        id: newEntityId('drift'),
        requirementId: raw?.requirementId ? normalizeReqId(raw.requirementId) : null,
        severity: String(raw?.severity || 'medium').toLowerCase(),
        driftType: raw?.driftType || null,
        reason: String(raw?.reason || '').slice(0, 4000),
        suggestedAction: raw?.suggestedAction ? String(raw.suggestedAction).slice(0, 2000) : null,
        source: String(raw?.source || 'drift-scan'),
        status: 'open',
        createdAt: ts
      };
    });

    const driftAlerts = meta.replace === true ? shaped : [...(state.driftAlerts || []), ...shaped];
    const next = {
      ...state,
      driftAlerts,
      version: Number(state.version || 0) + 1,
      lastDriftScanAt: ts,
      lastDriftScanSummary: meta.summary || null
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: 'drift_scan',
      actor: userId,
      summary: `Drift scan → ${shaped.length} alert(s)`
    });
    return { workspace: saved, driftAlerts: shaped, snapshot };
  }

  /**
   * Link a GitHub PR to matching requirements/tasks; update merged tasks; log drift.
   */
  async function githubSync(specId, userId, prMeta) {
    const { state } = await getOrMigrateWorkspace(specId, userId, { actor: userId });
    const title = String(prMeta.title || '');
    const body = String(prMeta.body || '');
    const explicitReqIds = Array.isArray(prMeta.reqIds)
      ? prMeta.reqIds.map((id) => normalizeReqId(id))
      : [];
    const extracted = extractRefs(title, body, ...(Array.isArray(prMeta.changedFiles) ? prMeta.changedFiles : []));
    const reqIds = [...new Set([...explicitReqIds, ...extracted.reqIds])];
    const taskIds = [...new Set(extracted.taskIds)];

    const prLink = {
      prNumber: prMeta.prNumber ?? null,
      prUrl: prMeta.prUrl || null,
      title,
      state: prMeta.state || null,
      merged: Boolean(prMeta.merged),
      syncedAt: nowIso()
    };

    const requirements = state.requirements.map((r) => {
      if (!reqIds.includes(r.id)) return r;
      const linkedPrs = Array.isArray(r.linkedPrs) ? [...r.linkedPrs] : [];
      if (!linkedPrs.some((p) => p.prNumber === prLink.prNumber && p.prUrl === prLink.prUrl)) {
        linkedPrs.push({ ...prLink });
      }
      return { ...r, linkedPrs, updatedAt: nowIso() };
    });

    let tasks = state.tasks.map((t) => {
      const match =
        taskIds.includes(t.id) || (t.requirementId && reqIds.includes(t.requirementId));
      if (!match) return t;
      const linkedPrs = Array.isArray(t.linkedPrs) ? [...t.linkedPrs] : [];
      if (!linkedPrs.some((p) => p.prNumber === prLink.prNumber && p.prUrl === prLink.prUrl)) {
        linkedPrs.push({ ...prLink });
      }
      const nextStatus = prLink.merged ? 'done' : t.status;
      return { ...t, linkedPrs, status: nextStatus, updatedAt: nowIso() };
    });

    const driftAlerts = [...state.driftAlerts];
    const changedFiles = Array.isArray(prMeta.changedFiles) ? prMeta.changedFiles : [];
    if (changedFiles.length > 0) {
      const recentlyMs = 7 * 24 * 60 * 60 * 1000;
      const now = Date.now();
      for (const req of requirements) {
        const touchedByRef = reqIds.includes(req.id);
        if (!touchedByRef) continue;
        const unapproved = req.status === 'draft';
        const recentlyModified =
          Boolean(req.updatedAt) && now - new Date(req.updatedAt).getTime() < recentlyMs;
        if (unapproved || recentlyModified) {
          driftAlerts.push({
            id: newEntityId('drift'),
            requirementId: req.id,
            severity: unapproved ? 'high' : 'medium',
            reason: `PR #${prLink.prNumber || '?'} changed files while requirement ${req.id} is ${req.status}${
              recentlyModified ? ' (recently modified)' : ''
            }. Files: ${changedFiles.slice(0, 10).join(', ')}`,
            source: 'github-sync',
            status: 'open',
            createdAt: nowIso()
          });
        }
      }
    }

    const next = {
      ...state,
      requirements,
      tasks,
      driftAlerts,
      version: Number(state.version || 0) + 1
    };
    const { state: saved, snapshot } = await persistState(specId, next, {
      source: 'github_sync',
      actor: userId,
      summary: `GitHub sync PR #${prLink.prNumber || '?'} (merged=${prLink.merged})`
    });
    return {
      workspace: saved,
      snapshot,
      linked: { reqIds, taskIds },
      pr: prLink
    };
  }

  return {
    verifySpecOwnership,
    workspaceRef,
    versionsRef,
    deriveFromLegacySpec,
    writeVersionSnapshot,
    getOrMigrateWorkspace,
    getWorkspace,
    putWorkspace,
    patchTask,
    decideProposal,
    listProjectsForUser,
    updateTaskStatus,
    logDevNote,
    proposeRequirementChange,
    reportDrift,
    applyDriftScan,
    githubSync,
    normalizeRequirement,
    normalizeTask,
    emptyWorkspace,
    // exported for tests
    _persistState: persistState,
    _evaluateProposalImpact: evaluateProposalImpactFn
  };
}

module.exports = {
  createWorkspaceService,
  PROPOSAL_STATUSES
};
