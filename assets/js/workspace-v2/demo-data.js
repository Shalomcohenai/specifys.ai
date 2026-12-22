/**
 * Offline / E2E demo workspace for Workspace v2 control plane.
 * Defaults to LaunchPad (saas-mvp) — never RelayDesk.
 */

import { REQ_STATUSES } from './constants.js';
import { adaptTemplateToWorkspace } from './template-adapter.js';
import {
  DEFAULT_WORKSPACE_SPEC_ID,
  DEFAULT_WORKSPACE_TEMPLATE_ID,
  templateIdForSpec
} from '../spec-v2/ui/handoff-map.js';

/**
 * @param {object} proposal
 * @param {object} workspace
 */
function withImpactAnalysis(proposal, workspace) {
  if (proposal.impactAnalysis) return proposal;
  const reqId = proposal.requirementId;
  const linkedTasks = (workspace.tasks || []).filter(
    (t) => (t.requirementIds || []).includes(reqId) || t.requirementId === reqId
  );
  return {
    ...proposal,
    impactAnalysis: {
      risk: proposal.source === 'cursor' ? 'medium' : 'low',
      affectedRequirements: reqId ? [reqId] : [],
      affectedTasks: linkedTasks.map((t) => t.id),
      summary:
        proposal.summary ||
        `Proposed change touches ${reqId || 'a new requirement'} and ${linkedTasks.length} linked task(s).`,
      recommendedAction: 'Review acceptance criteria, then Approve to snapshot a version.'
    }
  };
}

/**
 * @param {string} [specId]
 * @returns {object}
 */
export function createDemoWorkspace(specId = DEFAULT_WORKSPACE_SPEC_ID) {
  const id = specId || DEFAULT_WORKSPACE_SPEC_ID;
  const templateId = templateIdForSpec(id) || DEFAULT_WORKSPACE_TEMPLATE_ID;

  try {
    const workspace = adaptTemplateToWorkspace(templateId, { specId: id });
    const proposals = (workspace.proposals || []).map((p) => withImpactAnalysis(p, workspace));
    const nowIso = new Date().toISOString();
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
            }
          },
          workspace
        )
      );
    }
    return {
      ...workspace,
      id,
      mode: 'demo',
      proposals,
      cursorRulesPreview: workspace.cursorRulesPreview || '',
      meta: {
        ...(workspace.meta || {}),
        reqStatuses: REQ_STATUSES.slice(),
        sourceTemplateId: templateId
      }
    };
  } catch {
    return createEmptyWorkspace(id, 'LaunchPad');
  }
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
    mode: 'live',
    overview: { ideaSummary: '', valueProposition: '', nonGoals: [] },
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
    meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  };
}
