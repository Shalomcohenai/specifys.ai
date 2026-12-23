/**
 * Greenfield proposal impact evaluator (Sprint 3 Wave 1 — Workstream C).
 *
 * Evaluates a `workspace_propose_requirement_change` proposal from Cursor /
 * Claude Code / Codex against approved REQ-### requirements and TASK-### Dev
 * Tasks. Uses OpenAI Responses API (gpt-5-mini) with a deterministic heuristic
 * fallback so founders can approve/reject IDE proposals with full visibility.
 */

'use strict';

const { createStructuredJson, isOffline } = require('./responses-client');

const RISK_LEVELS = Object.freeze(['low', 'medium', 'high']);
const RECOMMENDATIONS = Object.freeze(['approve', 'approve_with_changes', 'reject']);

const IMPACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    affectedTaskIds: {
      type: 'array',
      items: { type: 'string' }
    },
    riskLevel: { type: 'string', enum: RISK_LEVELS },
    breakingChange: { type: 'boolean' },
    recommendation: { type: 'string' }
  },
  required: ['summary', 'affectedTaskIds', 'riskLevel', 'breakingChange', 'recommendation']
};

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function normalizeReqId(value) {
  const raw = asText(value).toUpperCase();
  if (!raw) return '';
  const match = raw.match(/REQ-?(\d+)/i);
  if (match) return `REQ-${String(Number(match[1])).padStart(3, '0')}`;
  return raw.startsWith('REQ-') ? raw : raw;
}

function normalizeTaskId(value) {
  const raw = asText(value).toUpperCase();
  if (!raw) return '';
  const match = raw.match(/TASK-?(\d+)/i);
  if (match) return `TASK-${String(Number(match[1])).padStart(3, '0')}`;
  return raw.startsWith('TASK-') ? raw : raw;
}

function normalizeRequirement(raw, index = 0) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: `REQ-${String(index + 1).padStart(3, '0')}`,
      title: '',
      description: '',
      acceptanceCriteria: []
    };
  }
  return {
    id: normalizeReqId(raw.id || raw.requirementId) || `REQ-${String(index + 1).padStart(3, '0')}`,
    title: asText(raw.title),
    description: asText(raw.description),
    acceptanceCriteria: Array.isArray(raw.acceptanceCriteria)
      ? raw.acceptanceCriteria.map(asText).filter(Boolean)
      : []
  };
}

function normalizeTask(raw, index = 0) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: `TASK-${String(index + 1).padStart(3, '0')}`,
      title: '',
      description: '',
      requirementIds: [],
      status: ''
    };
  }
  const requirementIds = Array.isArray(raw.requirementIds)
    ? raw.requirementIds.map(normalizeReqId).filter(Boolean)
    : raw.requirementId
      ? [normalizeReqId(raw.requirementId)]
      : [];
  return {
    id: normalizeTaskId(raw.id || raw.taskId) || `TASK-${String(index + 1).padStart(3, '0')}`,
    title: asText(raw.title),
    description: asText(raw.description),
    requirementIds,
    status: asText(raw.status).toLowerCase()
  };
}

/**
 * Normalize a workspace_propose_requirement_change proposal payload.
 */
function normalizeProposal(raw) {
  if (!raw) {
    return {
      type: 'workspace_propose_requirement_change',
      requirementId: '',
      action: 'update',
      title: '',
      description: '',
      acceptanceCriteria: [],
      rationale: '',
      breakingChange: false,
      sourceTool: ''
    };
  }
  if (typeof raw === 'string') {
    return {
      type: 'workspace_propose_requirement_change',
      requirementId: '',
      action: 'update',
      title: '',
      description: raw,
      acceptanceCriteria: [],
      rationale: raw,
      breakingChange: false,
      sourceTool: ''
    };
  }

  const proposal = raw.proposal && typeof raw.proposal === 'object' ? raw.proposal : raw;
  const action = asText(proposal.action || proposal.changeType || proposal.op || 'update').toLowerCase();
  const acceptanceCriteria = Array.isArray(proposal.acceptanceCriteria)
    ? proposal.acceptanceCriteria.map(asText).filter(Boolean)
    : Array.isArray(proposal.proposedAcceptanceCriteria)
      ? proposal.proposedAcceptanceCriteria.map(asText).filter(Boolean)
      : [];

  return {
    type: asText(proposal.type) || 'workspace_propose_requirement_change',
    requirementId: normalizeReqId(
      proposal.requirementId || proposal.reqId || proposal.targetRequirementId
    ),
    action: /add|create|new/.test(action)
      ? 'add'
      : /delete|remove|drop/.test(action)
        ? 'delete'
        : /replace|rewrite/.test(action)
          ? 'replace'
          : 'update',
    title: asText(proposal.title || proposal.proposedTitle),
    description: asText(proposal.description || proposal.proposedDescription || proposal.body),
    acceptanceCriteria,
    rationale: asText(proposal.rationale || proposal.reason || proposal.summary),
    breakingChange:
      proposal.breakingChange === true ||
      proposal.breaking === true ||
      asText(proposal.impact).toLowerCase() === 'breaking',
    sourceTool: asText(proposal.sourceTool || proposal.tool || raw.sourceTool)
  };
}

function tokenize(text) {
  return asText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function overlapScore(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;
  const setB = new Set(bTokens);
  let hits = 0;
  for (const t of aTokens) {
    if (setB.has(t)) hits += 1;
  }
  return hits / aTokens.length;
}

/**
 * Validate & normalize evaluator output.
 */
function normalizeImpactResult(raw, meta = {}) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  let riskLevel = asText(obj.riskLevel || obj.risk_level || obj.risk).toLowerCase();
  if (!RISK_LEVELS.includes(riskLevel)) {
    if (/critical|severe|blocker/.test(riskLevel)) riskLevel = 'high';
    else if (/warn|moderate/.test(riskLevel)) riskLevel = 'medium';
    else if (/safe|info|minor/.test(riskLevel)) riskLevel = 'low';
    else riskLevel = meta.fallbackRisk || 'medium';
  }

  let recommendation = asText(obj.recommendation || obj.decision).toLowerCase().replace(/\s+/g, '_');
  if (recommendation === 'approve_with_edits' || recommendation === 'approve-with-changes') {
    recommendation = 'approve_with_changes';
  }
  if (recommendation === 'deny' || recommendation === 'block') recommendation = 'reject';
  if (recommendation === 'accept') recommendation = 'approve';
  if (!RECOMMENDATIONS.includes(recommendation)) {
    // Allow freeform string recommendations but prefer canonical when close.
    if (!recommendation) {
      recommendation =
        riskLevel === 'high' ? 'reject' : riskLevel === 'medium' ? 'approve_with_changes' : 'approve';
    }
  }

  const affectedTaskIds = [];
  const seen = new Set();
  const list = Array.isArray(obj.affectedTaskIds)
    ? obj.affectedTaskIds
    : Array.isArray(obj.affected_tasks)
      ? obj.affected_tasks
      : Array.isArray(obj.tasks)
        ? obj.tasks
        : [];
  for (const item of list) {
    const id =
      typeof item === 'string'
        ? normalizeTaskId(item)
        : normalizeTaskId(item?.id || item?.taskId);
    if (id && !seen.has(id)) {
      seen.add(id);
      affectedTaskIds.push(id);
    }
  }

  const breakingChange =
    typeof obj.breakingChange === 'boolean'
      ? obj.breakingChange
      : typeof obj.breaking_change === 'boolean'
        ? obj.breaking_change
        : typeof obj.breaking === 'boolean'
          ? obj.breaking
          : Boolean(meta.fallbackBreaking);

  const summary =
    asText(obj.summary) ||
    asText(obj.message) ||
    meta.fallbackSummary ||
    'Proposal impact evaluated.';

  return {
    summary,
    affectedTaskIds,
    riskLevel,
    breakingChange,
    recommendation,
    source: meta.source || 'unknown'
  };
}

/**
 * Deterministic heuristic evaluation (no OpenAI).
 */
function evaluateProposalImpactHeuristic({
  proposal,
  requirements = [],
  tasks = [],
  architectureSummary = ''
} = {}) {
  const p = normalizeProposal(proposal);
  const reqs = (Array.isArray(requirements) ? requirements : []).map(normalizeRequirement);
  const taskList = (Array.isArray(tasks) ? tasks : []).map(normalizeTask);
  const arch = asText(architectureSummary);

  // Only fall back to the first requirement for update/replace/delete text diffs —
  // never for add (a new REQ should not inherit another REQ's task links).
  const target =
    reqs.find((r) => r.id === p.requirementId) ||
    (!p.requirementId && p.action !== 'add' ? reqs[0] : null) ||
    null;

  const proposalTokens = tokenize(
    `${p.title} ${p.description} ${p.acceptanceCriteria.join(' ')} ${p.rationale}`
  );

  const affected = taskList.filter((t) => {
    if (p.requirementId && t.requirementIds.includes(p.requirementId)) return true;
    if (p.action !== 'add' && target && t.requirementIds.includes(target.id)) return true;
    const blob = tokenize(`${t.title} ${t.description}`);
    return overlapScore(proposalTokens, blob) >= 0.3;
  });

  const affectedTaskIds = affected.map((t) => t.id);
  const archTokens = tokenize(arch);

  let breakingChange = p.breakingChange === true;
  let riskLevel = 'low';
  let recommendation = 'approve';
  const reasons = [];

  if (p.action === 'delete') {
    breakingChange = true;
    riskLevel = 'high';
    recommendation = affectedTaskIds.length ? 'reject' : 'approve_with_changes';
    reasons.push(`Deletes requirement ${p.requirementId || '(unspecified)'} which may orphan linked tasks.`);
  } else if (p.action === 'replace') {
    riskLevel = 'high';
    recommendation = 'approve_with_changes';
    reasons.push('Full requirement replace — review acceptance criteria and linked tasks carefully.');
    if (affectedTaskIds.length >= 2) breakingChange = true;
  } else if (p.action === 'add') {
    riskLevel = affectedTaskIds.length ? 'medium' : 'low';
    recommendation = 'approve';
    reasons.push('Adds a new requirement; ensure a TASK-### is planned to cover it.');
  } else {
    // update
    if (target) {
      const existingAc = new Set(target.acceptanceCriteria.map((c) => c.toLowerCase()));
      const removed = target.acceptanceCriteria.filter((c) => {
        if (!p.acceptanceCriteria.length) return false;
        return !p.acceptanceCriteria.some(
          (n) => n.toLowerCase() === c.toLowerCase() || tokenize(n).join(' ') === tokenize(c).join(' ')
        );
      });
      const added = p.acceptanceCriteria.filter((c) => !existingAc.has(c.toLowerCase()));
      if (removed.length) {
        breakingChange = true;
        riskLevel = 'high';
        recommendation = 'approve_with_changes';
        reasons.push(`Removes ${removed.length} existing acceptance criterion(s).`);
      } else if (added.length >= 3) {
        riskLevel = 'medium';
        recommendation = 'approve_with_changes';
        reasons.push(`Adds ${added.length} new acceptance criteria — may expand scope.`);
      } else if (added.length) {
        riskLevel = 'low';
        recommendation = 'approve';
        reasons.push(`Adds ${added.length} acceptance criterion refinement(s).`);
      } else {
        reasons.push('Updates requirement text with limited criteria churn.');
      }
    } else {
      riskLevel = 'medium';
      recommendation = 'approve_with_changes';
      reasons.push(
        p.requirementId
          ? `Target ${p.requirementId} was not found in approved requirements.`
          : 'Proposal did not specify a requirementId.'
      );
    }
  }

  // Architecture conflict signals
  if (archTokens.length && proposalTokens.length) {
    const archStack = archTokens.filter((t) =>
      /react|vue|angular|next|node|python|django|rails|postgres|mongo|graphql|firebase|supabase/.test(t)
    );
    const propStack = proposalTokens.filter((t) =>
      /react|vue|angular|next|node|python|django|rails|postgres|mongo|graphql|firebase|supabase/.test(t)
    );
    if (
      archStack.length &&
      propStack.length &&
      propStack.some((t) => !archStack.includes(t)) &&
      overlapScore(propStack, archStack) < 0.4
    ) {
      riskLevel = 'high';
      recommendation = recommendation === 'approve' ? 'approve_with_changes' : recommendation;
      reasons.push('Proposal appears to conflict with the approved architecture summary.');
      breakingChange = true;
    }
  }

  // In-progress / done tasks raise risk
  const hotTasks = affected.filter((t) =>
    ['in_progress', 'in-progress', 'active', 'done', 'completed', 'merged'].includes(t.status)
  );
  if (hotTasks.length && riskLevel === 'low') {
    riskLevel = 'medium';
    recommendation = 'approve_with_changes';
    reasons.push(`${hotTasks.length} affected task(s) are already in progress or completed.`);
  } else if (hotTasks.length && p.action === 'delete') {
    recommendation = 'reject';
    reasons.push('Rejecting delete because linked tasks are already underway or done.');
  }

  if (p.breakingChange) {
    breakingChange = true;
    if (riskLevel === 'low') riskLevel = 'high';
    if (recommendation === 'approve') recommendation = 'approve_with_changes';
    reasons.push('Proposal flagged itself as a breaking change.');
  }

  if (!reasons.length) {
    reasons.push('No major conflicts detected against approved requirements and tasks.');
  }

  const summary = [
    `Impact for ${p.type} (${p.action}) on ${p.requirementId || 'new requirement'}:`,
    ...reasons
  ].join(' ');

  return normalizeImpactResult(
    {
      summary,
      affectedTaskIds,
      riskLevel,
      breakingChange,
      recommendation
    },
    { source: 'heuristic' }
  );
}

/**
 * Evaluate a workspace requirement-change proposal.
 *
 * @param {{
 *   proposal: object|string,
 *   requirements?: Array<object>,
 *   tasks?: Array<object>,
 *   architectureSummary?: string,
 *   client?: object,
 *   fetchFn?: Function,
 *   apiKey?: string,
 *   offline?: boolean,
 *   disableOpenAI?: boolean,
 *   preferHeuristic?: boolean,
 *   model?: string
 * }} input
 * @returns {Promise<{
 *   summary: string,
 *   affectedTaskIds: string[],
 *   riskLevel: 'low'|'medium'|'high',
 *   breakingChange: boolean,
 *   recommendation: string,
 *   source: string
 * }>}
 */
async function evaluateProposalImpact(input = {}) {
  const proposal = normalizeProposal(input.proposal);
  const requirements = (Array.isArray(input.requirements) ? input.requirements : []).map(
    normalizeRequirement
  );
  const tasks = (Array.isArray(input.tasks) ? input.tasks : []).map(normalizeTask);
  const architectureSummary = asText(input.architectureSummary);

  const heuristic = () =>
    evaluateProposalImpactHeuristic({
      proposal,
      requirements,
      tasks,
      architectureSummary
    });

  if (input.preferHeuristic === true || isOffline(input)) {
    return heuristic();
  }

  try {
    const parsed = await createStructuredJson({
      instructions: [
        'You evaluate Specifys.AI workspace_propose_requirement_change proposals.',
        'Compare the proposal to approved REQ-### requirements and TASK-### Dev Tasks.',
        'Return ONLY JSON with: summary, affectedTaskIds, riskLevel (low|medium|high),',
        'breakingChange (boolean), recommendation (approve|approve_with_changes|reject).',
        'Be conservative: removing acceptance criteria or deleting requirements is high risk.'
      ].join(' '),
      input: JSON.stringify(
        {
          proposal,
          requirements,
          tasks,
          architectureSummary: architectureSummary.slice(0, 4000)
        },
        null,
        2
      ),
      schema: IMPACT_SCHEMA,
      schemaName: 'proposal_impact',
      model: input.model,
      client: input.client,
      fetchFn: input.fetchFn,
      apiKey: input.apiKey,
      offline: input.offline,
      disableOpenAI: input.disableOpenAI
    });

    if (!parsed || typeof parsed !== 'object') {
      return heuristic();
    }

    return normalizeImpactResult(parsed, { source: 'openai' });
  } catch (_) {
    return heuristic();
  }
}

module.exports = {
  RISK_LEVELS,
  RECOMMENDATIONS,
  IMPACT_SCHEMA,
  evaluateProposalImpact,
  evaluateProposalImpactHeuristic,
  normalizeProposal,
  normalizeImpactResult,
  normalizeRequirement,
  normalizeTask
};
