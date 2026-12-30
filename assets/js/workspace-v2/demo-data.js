/**
 * Offline / E2E demo workspace for Workspace v2 control plane.
 * Loads the exact project id (Spec example OR workspace template) — never remaps content.
 */

import { REQ_STATUSES } from './constants.js?v=20261228c';
import { adaptTemplateToWorkspace } from './template-adapter.js?v=20261230f';
import { getSpecExampleAsWorkspace } from './spec-example-to-workspace.js?v=20261228c';
import {
  DEFAULT_WORKSPACE_SPEC_ID,
  DEFAULT_WORKSPACE_TEMPLATE_ID,
  canonicalizeProjectId,
  isKnownSpecExample,
  isWorkspaceTemplateId,
  templateIdForSpec
} from '../spec-v2/ui/handoff-map.js?v=20261228c';

/**
 * @param {object} proposal
 * @param {object} workspace
 */
function withImpactAnalysis(proposal, workspace) {
  if (proposal.impactAnalysis && hasStructuredImpact(proposal.impactAnalysis)) {
    return proposal;
  }
  const reqId = proposal.requirementId;
  const linkedTasks = (workspace.tasks || []).filter(
    (t) => (t.requirementIds || []).includes(reqId) || t.requirementId === reqId
  );
  const existing = proposal.impactAnalysis || {};
  return {
    ...proposal,
    impactAnalysis: {
      risk: existing.risk || (proposal.source === 'cursor' ? 'medium' : 'low'),
      affectedRequirements: existing.affectedRequirements || (reqId ? [reqId] : []),
      affectedTasks: existing.affectedTasks || linkedTasks.map((t) => t.id),
      affectedFiles: existing.affectedFiles || proposal.filePaths || [],
      affectedScreens: existing.affectedScreens || [],
      summary:
        existing.summary ||
        proposal.summary ||
        `Proposed change touches ${reqId || 'a new requirement'} and ${linkedTasks.length} linked task(s).`,
      riskSummary:
        existing.riskSummary ||
        existing.summary ||
        `Risk ${existing.risk || 'medium'}: review acceptance criteria before approving.`,
      recommendedAction:
        existing.recommendedAction ||
        'Review acceptance criteria, then Approve to snapshot a version.'
    }
  };
}

function hasStructuredImpact(impact) {
  return Boolean(
    impact &&
      (impact.affectedFiles?.length ||
        impact.affectedScreens?.length ||
        impact.affectedRequirements?.length ||
        impact.affectedTasks?.length ||
        impact.riskSummary)
  );
}

/**
 * Avoid injecting demo proposals that duplicate drift alert copy.
 * @param {object[]} proposals
 * @param {object[]} drifts
 */
function dedupeProposalsAgainstDrift(proposals, drifts) {
  const driftKeys = new Set(
    (drifts || []).flatMap((d) => {
      const title = String(d.title || '').trim().toLowerCase();
      const reason = String(d.reason || d.summary || '').trim().toLowerCase();
      return [title, reason].filter(Boolean);
    })
  );
  return (proposals || []).filter((p) => {
    const title = String(p.title || '').trim().toLowerCase();
    const summary = String(p.summary || p.impactAnalysis?.summary || '').trim().toLowerCase();
    if (title && driftKeys.has(title)) return false;
    if (summary && driftKeys.has(summary)) return false;
    return true;
  });
}

/**
 * Normalize drift alerts so title ≠ body verbatim.
 * @param {object[]} alerts
 */
function normalizeDriftAlerts(alerts) {
  return (alerts || []).map((d) => {
    const reason = String(d.reason || d.summary || '').trim();
    const titleRaw = String(d.title || '').trim();
    const title =
      titleRaw && titleRaw.toLowerCase() !== reason.toLowerCase()
        ? titleRaw
        : d.requirementId
          ? `Drift on ${d.requirementId}`
          : 'Spec drift alert';
    return { ...d, title, reason: reason || 'Flagged drift' };
  });
}

/**
 * @param {string} [specId]
 * @returns {object}
 */
export function createDemoWorkspace(specId = DEFAULT_WORKSPACE_SPEC_ID) {
  const id = specId || DEFAULT_WORKSPACE_SPEC_ID;
  const canonical = canonicalizeProjectId(id) || id;

  if (isKnownSpecExample(canonical) || isKnownSpecExample(id)) {
    const fromSpec = getSpecExampleAsWorkspace(canonical) || getSpecExampleAsWorkspace(id);
    if (fromSpec) {
      return finalizeWorkspace({
        ...fromSpec,
        id: canonical,
        mode: 'demo'
      });
    }
  }

  const templateId = isWorkspaceTemplateId(canonical)
    ? canonical
    : templateIdForSpec(id) || DEFAULT_WORKSPACE_TEMPLATE_ID;

  if (isWorkspaceTemplateId(templateId)) {
    try {
      const workspace = adaptTemplateToWorkspace(templateId, {
        specId: id,
        title: undefined
      });
      return finalizeWorkspace({
        ...workspace,
        id,
        title: workspace.title,
        mode: 'demo'
      });
    } catch {
      /* fall through */
    }
  }

  return createEmptyWorkspace(id, 'Untitled Spec');
}

/**
 * @param {object} workspace
 */
function finalizeWorkspace(workspace) {
  const nowIso = new Date().toISOString();
  let proposals = (workspace.proposals || []).map((p) => withImpactAnalysis(p, workspace));
  const driftAlerts = normalizeDriftAlerts(workspace.driftAlerts || []);
  proposals = dedupeProposalsAgainstDrift(proposals, driftAlerts).map((p) => {
    // Ensure proposal title is not verbatim body.
    const summary = String(p.summary || p.impactAnalysis?.summary || '').trim();
    const title = String(p.title || '').trim();
    if (title && summary && title.toLowerCase() === summary.toLowerCase()) {
      return {
        ...p,
        title: p.requirementId ? `Proposal for ${p.requirementId}` : 'IDE proposal',
        summary
      };
    }
    return p;
  });

  // Ensure at least two distinct pending proposals for Mission Control demos.
  if (!proposals.some((p) => p.id === 'prop_demo_1')) {
    const req = workspace.requirements?.find((r) => r.id === 'REQ-004') || workspace.requirements?.[0];
    proposals.push(
      withImpactAnalysis(
        {
          id: 'prop_demo_1',
          source: 'cursor',
          createdAt: nowIso,
          status: 'pending',
          requirementId: req?.id || 'REQ-004',
          title: 'Clarify acceptance criteria',
          summary: 'IDE proposes tightening acceptance criteria before coding starts.',
          proposedChange: {
            title: `${req?.title || 'Requirement'} (clarified)`,
            description: req?.description || '',
            acceptanceCriteria: [
              ...(req?.acceptanceCriteria || []).slice(0, 2),
              'Edge cases documented for empty and error states'
            ],
            status: 'Approved'
          },
          impactAnalysis: {
            risk: 'medium',
            affectedRequirements: req?.id ? [req.id] : [],
            affectedTasks: (workspace.tasks || [])
              .filter((t) => (t.requirementIds || []).includes(req?.id))
              .map((t) => t.id),
            affectedFiles: ['docs/requirements.md'],
            affectedScreens: [],
            summary: 'Tightens acceptance criteria before implementation.',
            riskSummary: 'Medium risk: agents may overfit to incomplete criteria without this change.',
            recommendedAction: 'Approve to snapshot, then sync IDE agents.'
          }
        },
        workspace
      )
    );
  }
  if (!proposals.some((p) => p.id === 'prop_demo_2')) {
    const req = workspace.requirements?.find((r) => r.id === 'REQ-005') || workspace.requirements?.[1];
    proposals.push(
      withImpactAnalysis(
        {
          id: 'prop_demo_2',
          source: 'claude',
          createdAt: nowIso,
          status: 'pending',
          requirementId: req?.id || 'REQ-005',
          title: 'Document operator notes',
          summary: 'Claude proposes adding operator notes to the requirement description.',
          proposedChange: {
            description: `${req?.description || ''} Document required operator notes.`.trim(),
            status: 'Draft'
          },
          impactAnalysis: {
            risk: 'low',
            affectedRequirements: req?.id ? [req.id] : [],
            affectedTasks: (workspace.tasks || [])
              .filter((t) => (t.requirementIds || []).includes(req?.id))
              .map((t) => t.id),
            affectedFiles: [],
            affectedScreens: [],
            summary: 'Adds operator notes without changing acceptance criteria.',
            riskSummary: 'Low risk documentation clarification.',
            recommendedAction: 'Approve if the notes match the living board.'
          }
        },
        workspace
      )
    );
  }
  proposals = dedupeProposalsAgainstDrift(proposals, driftAlerts);

  return {
    ...workspace,
    mode: 'demo',
    proposals,
    driftAlerts,
    cursorRulesPreview: workspace.cursorRulesPreview || '',
    meta: {
      ...(workspace.meta || {}),
      reqStatuses: REQ_STATUSES.slice(),
      sourceTemplateId: workspace.templateId || workspace.meta?.sourceTemplateId || null
    }
  };
}

/**
 * Minimal empty workspace skeleton.
 * @param {string} specId
 * @param {string} [title]
 */
export function createEmptyWorkspace(specId, title = 'Untitled Spec') {
  return {
    id: specId,
    title,
    version: 2,
    mode: 'demo',
    templateId: null,
    overview: {
      ideaSummary: '',
      valueProposition: '',
      nonGoals: [],
      targetAudience: '',
      successMetrics: []
    },
    architecture: { summary: '', components: [], mermaid: '' },
    technical: {},
    requirements: [],
    tasks: [],
    chat: { threadId: null, messages: [], suggestedActions: [] },
    versions: [],
    proposals: [],
    driftAlerts: [],
    acknowledgedDriftIds: [],
    share: { enabled: false, token: null, url: null },
    tokens: [],
    cursorRulesPreview: '',
    meta: {
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      reqStatuses: REQ_STATUSES.slice(),
      sourceTemplateId: null,
      controlPlaneReady: false
    }
  };
}
