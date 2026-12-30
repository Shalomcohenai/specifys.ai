/**
 * Adapt Control Plane starter templates into Workspace v2 living-board shape.
 */

import { REQ_STATUSES } from './constants.js?v=20261228c';
import { cloneTemplateToWorkspaceState } from './telemetry/templates-loader.js?v=20261230f';

const STATE_TO_STATUS = Object.freeze({
  draft: 'Draft',
  approved: 'Approved',
  in_dev: 'In Dev',
  'in-dev': 'In Dev',
  in_progress: 'In Dev',
  done: 'Done',
  verified: 'Verified'
});

/**
 * @param {string} [state]
 */
function toReqStatus(state) {
  const key = String(state || '').toLowerCase();
  return STATE_TO_STATUS[key] || 'Draft';
}

/**
 * Clone a control-plane template into a workspace document Mission Control can render.
 * @param {string} templateId
 * @param {{ specId?: string, title?: string }} [overrides]
 */
export function adaptTemplateToWorkspace(templateId, overrides = {}) {
  const cloned = cloneTemplateToWorkspaceState(templateId, {
    name: overrides.title,
    title: overrides.title
  });

  const now = cloned.clonedAt || new Date().toISOString();
  const specId = overrides.specId || `template-${cloned.templateId}`;

  const requirements = (cloned.requirements || []).map((req) => ({
    id: req.id,
    title: req.title,
    description: req.description || '',
    status: toReqStatus(req.state || req.status),
    priority: req.priority || 'P1',
    acceptanceCriteria: Array.isArray(req.acceptanceCriteria) ? req.acceptanceCriteria : [],
    updatedAt: req.updatedAt || now,
    version: req.version,
    linkedTaskIds: (cloned.tasks || [])
      .filter((t) => (t.reqIds || t.requirementIds || []).includes(req.id))
      .map((t) => t.id)
  }));

  const tasks = (cloned.tasks || []).map((task) => ({
    id: task.id,
    title: task.title,
    description: task.description || '',
    status: task.status || 'todo',
    priority: task.priority || 1,
    requirementIds: task.requirementIds || task.reqIds || [],
    blockedBy: Array.isArray(task.blockedBy) ? task.blockedBy : [],
    assigneeType: task.assigneeType || 'agent',
    agentPrompt: task.agentPrompt || '',
    ideSync: task.ideSync || null,
    completedAt: task.status === 'done' ? task.completedAt || now : task.completedAt || null,
    updatedAt: task.updatedAt || now
  }));

  const driftAlerts = (cloned.driftAlerts || []).map((drift) => {
    const reqId = drift.requirementId || drift.reqId || null;
    const reason = drift.reason || drift.summary || 'Template drift alert';
    const title =
      drift.title && String(drift.title).trim().toLowerCase() !== String(reason).trim().toLowerCase()
        ? drift.title
        : reqId
          ? `Drift on ${reqId}`
          : drift.id || 'Spec drift alert';
    return {
      id: drift.id,
      requirementId: reqId,
      title,
      reason,
      source: drift.source || 'template',
      severity: drift.severity || 'medium',
      filePath: drift.filePath || null,
      suggestedFix: drift.suggestedFix || null,
      detectedAt: drift.detectedAt || now
    };
  });

  const proposed = cloned.proposedChange;
  const proposals = proposed
    ? [
        {
          id: proposed.id,
          source: proposed.sourceIde || proposed.source || 'cursor',
          createdAt: proposed.createdAt || now,
          status: proposed.status || 'pending',
          requirementId: proposed.requirementId || proposed.reqId || null,
          title:
            proposed.title ||
            (proposed.requirementId || proposed.reqId
              ? `Proposal for ${proposed.requirementId || proposed.reqId}`
              : proposed.id),
          summary: proposed.summary || '',
          proposedChange: {
            title: proposed.title || proposed.summary || '',
            description: proposed.diffPreview || proposed.summary || '',
            acceptanceCriteria: Array.isArray(proposed.acceptanceCriteria)
              ? proposed.acceptanceCriteria
              : [],
            status: 'Approved'
          },
          impactAnalysis: proposed.impactAnalysis || {
            risk: proposed.risk || 'medium',
            affectedRequirements: [proposed.requirementId || proposed.reqId].filter(Boolean),
            affectedTasks: (cloned.tasks || [])
              .filter((t) =>
                (t.reqIds || t.requirementIds || []).includes(
                  proposed.requirementId || proposed.reqId
                )
              )
              .map((t) => t.id),
            affectedFiles: proposed.filePath ? [proposed.filePath] : [],
            affectedScreens: [],
            summary:
              proposed.impactSummary ||
              proposed.summary ||
              'Review before merging into the living board.',
            riskSummary:
              proposed.riskSummary ||
              `${proposed.risk || 'medium'} risk — verify acceptance criteria and linked tasks.`,
            recommendedAction:
              proposed.recommendedAction || 'Approve to apply and snapshot a version, or Reject.'
          }
        }
      ]
    : [];

  return {
    id: specId,
    title: overrides.title || cloned.project?.title || cloned.project?.name || templateId,
    version: 2,
    mode: 'demo',
    templateId: cloned.templateId,
    overview: {
      ideaSummary: cloned.overview?.problem || '',
      valueProposition: cloned.overview?.coreValueProp || '',
      nonGoals: Array.isArray(cloned.overview?.nonGoals) ? cloned.overview.nonGoals : [],
      targetAudience: cloned.overview?.targetAudience || '',
      successMetrics: Array.isArray(cloned.overview?.successMetrics)
        ? cloned.overview.successMetrics
        : []
    },
    architecture: {
      summary: `${cloned.project?.category || 'Product'} control-plane starter from template ${cloned.templateId}.`,
      components: [],
      mermaid: ''
    },
    technical: {},
    requirements,
    tasks,
    chat: { threadId: null, messages: [], suggestedActions: [] },
    versions: [
      {
        id: `ver_${cloned.templateId}_1`,
        timestamp: now,
        actor: 'template',
        label: `Cloned ${cloned.templateId}`,
        snapshot: {
          requirements: structuredClone(requirements),
          tasks: structuredClone(tasks)
        }
      }
    ],
    proposals,
    driftAlerts,
    acknowledgedDriftIds: [],
    share: { enabled: false, token: null, url: null },
    tokens: [],
    cursorRulesPreview: cloned.cursorRulesPreview || '',
    meta: {
      createdAt: now,
      updatedAt: now,
      reqStatuses: REQ_STATUSES.slice(),
      sourceTemplateId: cloned.templateId,
      controlPlaneReady: true,
      ...(cloned.meta || {})
    }
  };
}
