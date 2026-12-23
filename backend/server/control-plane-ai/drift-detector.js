/**
 * Greenfield AI drift detector (Sprint 3 Wave 1 — Workstream C).
 *
 * Compares workspace REQ-### requirements + acceptance criteria against
 * linked Dev Tasks (TASK-###), agent notes, and PR / changed-file evidence.
 * Uses OpenAI Responses API (gpt-5-mini) with a deterministic heuristic fallback.
 */

'use strict';

const {
  createStructuredJson,
  parseJsonLoose,
  isOffline
} = require('./responses-client');

const SEVERITIES = Object.freeze(['low', 'medium', 'high']);
const DRIFT_TYPES = Object.freeze([
  'scope_creep',
  'missing_criteria',
  'stale_task',
  'architecture_mismatch'
]);

const DRIFT_ALERT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    alerts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          requirementId: { type: 'string' },
          severity: { type: 'string', enum: SEVERITIES },
          driftType: { type: 'string', enum: DRIFT_TYPES },
          reason: { type: 'string' },
          suggestedAction: { type: 'string' }
        },
        required: ['requirementId', 'severity', 'driftType', 'reason', 'suggestedAction']
      }
    },
    summary: { type: 'string' }
  },
  required: ['alerts', 'summary']
};

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function normalizeId(value, prefix) {
  const raw = asText(value);
  if (!raw) return '';
  const upper = raw.toUpperCase();
  const match = upper.match(new RegExp(`${prefix}-?(\\d+)`, 'i'));
  if (match) {
    return `${prefix}-${String(Number(match[1])).padStart(3, '0')}`;
  }
  if (upper.startsWith(`${prefix}-`)) return upper;
  return raw;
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
  const criteria = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria.map(asText).filter(Boolean)
    : Array.isArray(raw.acceptance_criteria)
      ? raw.acceptance_criteria.map(asText).filter(Boolean)
      : [];
  return {
    id: normalizeId(raw.id || raw.requirementId, 'REQ') || `REQ-${String(index + 1).padStart(3, '0')}`,
    title: asText(raw.title) || asText(raw.name),
    description: asText(raw.description) || asText(raw.summary),
    acceptanceCriteria: criteria
  };
}

function normalizeTask(raw, index = 0) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: `TASK-${String(index + 1).padStart(3, '0')}`,
      title: '',
      description: '',
      requirementIds: [],
      status: '',
      acceptanceCriteria: [],
      updatedAt: null,
      staleDays: null
    };
  }
  const requirementIds = Array.isArray(raw.requirementIds)
    ? raw.requirementIds.map((id) => normalizeId(id, 'REQ')).filter(Boolean)
    : Array.isArray(raw.requirement_ids)
      ? raw.requirement_ids.map((id) => normalizeId(id, 'REQ')).filter(Boolean)
      : raw.requirementId
        ? [normalizeId(raw.requirementId, 'REQ')]
        : [];
  const criteria = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria.map(asText).filter(Boolean)
    : [];
  return {
    id: normalizeId(raw.id || raw.taskId, 'TASK') || `TASK-${String(index + 1).padStart(3, '0')}`,
    title: asText(raw.title) || asText(raw.name),
    description: asText(raw.description),
    requirementIds,
    status: asText(raw.status).toLowerCase(),
    acceptanceCriteria: criteria,
    updatedAt: raw.updatedAt || raw.updated_at || null,
    staleDays:
      typeof raw.staleDays === 'number'
        ? raw.staleDays
        : typeof raw.stale_days === 'number'
          ? raw.stale_days
          : null
  };
}

function collectEvidenceText(evidence) {
  if (!evidence) return '';
  if (typeof evidence === 'string') return evidence;
  const parts = [];
  if (Array.isArray(evidence)) {
    for (const item of evidence) {
      if (typeof item === 'string') parts.push(item);
      else if (item && typeof item === 'object') {
        parts.push(
          asText(item.summary) ||
            asText(item.notes) ||
            asText(item.text) ||
            asText(item.path) ||
            asText(item.filename) ||
            JSON.stringify(item)
        );
      }
    }
    return parts.join('\n');
  }
  if (typeof evidence === 'object') {
    if (evidence.agentNotes) parts.push(asText(evidence.agentNotes));
    if (evidence.devNotes) parts.push(asText(evidence.devNotes));
    if (evidence.prSummary) parts.push(asText(evidence.prSummary));
    if (evidence.prBody) parts.push(asText(evidence.prBody));
    if (Array.isArray(evidence.changedFiles)) {
      parts.push(evidence.changedFiles.map(asText).filter(Boolean).join('\n'));
    }
    if (Array.isArray(evidence.files)) {
      parts.push(evidence.files.map(asText).filter(Boolean).join('\n'));
    }
    if (evidence.notes) parts.push(asText(evidence.notes));
    return parts.filter(Boolean).join('\n');
  }
  return '';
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

function daysSince(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
}

/**
 * Normalize a single alert defensively.
 * @param {object} raw
 * @returns {object|null}
 */
function normalizeAlert(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const requirementId = normalizeId(raw.requirementId || raw.requirement_id, 'REQ');
  if (!requirementId) return null;

  let severity = asText(raw.severity).toLowerCase();
  if (!SEVERITIES.includes(severity)) {
    if (severity === 'critical' || severity === 'severe') severity = 'high';
    else if (severity === 'warn' || severity === 'warning') severity = 'medium';
    else severity = 'medium';
  }

  let driftType = asText(raw.driftType || raw.drift_type || raw.type).toLowerCase();
  if (!DRIFT_TYPES.includes(driftType)) {
    if (/scope|creep|extra/.test(driftType)) driftType = 'scope_creep';
    else if (/missing|criteria|ac\b/.test(driftType)) driftType = 'missing_criteria';
    else if (/stale|outdated|aging/.test(driftType)) driftType = 'stale_task';
    else if (/arch|mismatch|stack/.test(driftType)) driftType = 'architecture_mismatch';
    else driftType = 'missing_criteria';
  }

  const reason = asText(raw.reason) || asText(raw.message) || 'Potential drift detected.';
  const suggestedAction =
    asText(raw.suggestedAction) ||
    asText(raw.suggested_action) ||
    asText(raw.action) ||
    'Review linked tasks and update the requirement or implementation notes.';

  return {
    requirementId,
    severity,
    driftType,
    reason,
    suggestedAction
  };
}

/**
 * Normalize alerts + summary metadata.
 * @param {object|Array} payload
 * @param {{ requirementCount?: number, taskCount?: number, source?: string }} meta
 */
function normalizeDriftResult(payload, meta = {}) {
  let alertsRaw = [];
  let summaryText = '';

  if (Array.isArray(payload)) {
    alertsRaw = payload;
  } else if (payload && typeof payload === 'object') {
    alertsRaw = Array.isArray(payload.alerts) ? payload.alerts : [];
    summaryText = asText(payload.summary);
  }

  const alerts = [];
  const seen = new Set();
  for (const item of alertsRaw) {
    const alert = normalizeAlert(item);
    if (!alert) continue;
    const key = `${alert.requirementId}|${alert.driftType}|${alert.reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    alerts.push(alert);
  }

  const bySeverity = { low: 0, medium: 0, high: 0 };
  const byType = {
    scope_creep: 0,
    missing_criteria: 0,
    stale_task: 0,
    architecture_mismatch: 0
  };
  for (const a of alerts) {
    bySeverity[a.severity] += 1;
    byType[a.driftType] += 1;
  }

  if (!summaryText) {
    summaryText =
      alerts.length === 0
        ? 'No drift detected between requirements, tasks, and evidence.'
        : `Detected ${alerts.length} drift alert(s): ${bySeverity.high} high, ${bySeverity.medium} medium, ${bySeverity.low} low.`;
  }

  return {
    alerts,
    summary: {
      text: summaryText,
      alertCount: alerts.length,
      bySeverity,
      byType,
      requirementCount: meta.requirementCount ?? null,
      taskCount: meta.taskCount ?? null,
      source: meta.source || 'unknown'
    }
  };
}

/**
 * Deterministic heuristic drift analysis (no OpenAI).
 */
function detectDriftHeuristic({
  requirements = [],
  tasks = [],
  evidence = null,
  architectureSummary = ''
} = {}) {
  const reqs = (Array.isArray(requirements) ? requirements : []).map(normalizeRequirement);
  const taskList = (Array.isArray(tasks) ? tasks : []).map(normalizeTask);
  const evidenceText = collectEvidenceText(evidence);
  const evidenceTokens = tokenize(evidenceText);
  const architectureTokens = tokenize(architectureSummary);
  const alerts = [];

  const tasksByReq = new Map();
  for (const task of taskList) {
    for (const reqId of task.requirementIds) {
      if (!tasksByReq.has(reqId)) tasksByReq.set(reqId, []);
      tasksByReq.get(reqId).push(task);
    }
  }

  for (const req of reqs) {
    const linked = tasksByReq.get(req.id) || [];

    // Unlinked requirement with AC → missing coverage
    if (!linked.length && req.acceptanceCriteria.length) {
      alerts.push({
        requirementId: req.id,
        severity: 'high',
        driftType: 'missing_criteria',
        reason: `${req.id} has acceptance criteria but no linked Dev Tasks.`,
        suggestedAction: `Create or link a TASK-### covering ${req.id} acceptance criteria.`
      });
    }

    for (const criterion of req.acceptanceCriteria) {
      const cTokens = tokenize(criterion);
      const coveredByTask = linked.some((task) => {
        const blob = `${task.title} ${task.description} ${task.acceptanceCriteria.join(' ')}`;
        return overlapScore(cTokens, tokenize(blob)) >= 0.35;
      });
      const coveredByEvidence =
        evidenceTokens.length > 0 && overlapScore(cTokens, evidenceTokens) >= 0.35;
      if (!coveredByTask && !coveredByEvidence && linked.length) {
        alerts.push({
          requirementId: req.id,
          severity: 'medium',
          driftType: 'missing_criteria',
          reason: `Acceptance criterion not reflected in linked tasks or evidence: "${criterion}"`,
          suggestedAction: `Update linked tasks or implementation notes to cover this criterion for ${req.id}.`
        });
      }
    }

    for (const task of linked) {
      const stale =
        typeof task.staleDays === 'number'
          ? task.staleDays
          : daysSince(task.updatedAt);
      const incomplete = !task.status || !['done', 'completed', 'closed', 'merged'].includes(task.status);
      if (incomplete && stale != null && stale >= 14) {
        alerts.push({
          requirementId: req.id,
          severity: stale >= 30 ? 'high' : 'medium',
          driftType: 'stale_task',
          reason: `${task.id} linked to ${req.id} appears stale (${stale} days without completion).`,
          suggestedAction: `Refresh ${task.id} status or re-scope work for ${req.id}.`
        });
      }
    }
  }

  // Scope creep: evidence mentions substantial content with weak REQ overlap
  if (evidenceTokens.length >= 8 && reqs.length) {
    const allReqTokens = tokenize(
      reqs.map((r) => `${r.title} ${r.description} ${r.acceptanceCriteria.join(' ')}`).join(' ')
    );
    const coverage = overlapScore(evidenceTokens, allReqTokens);
    if (coverage < 0.2) {
      const anchorReq = reqs[0].id;
      alerts.push({
        requirementId: anchorReq,
        severity: 'high',
        driftType: 'scope_creep',
        reason: 'PR / agent evidence describes work that poorly matches approved requirements.',
        suggestedAction: 'Open a workspace_propose_requirement_change or trim out-of-scope changes.'
      });
    }
  }

  // Architecture mismatch: evidence contradicts architecture keywords
  if (architectureTokens.length && evidenceTokens.length) {
    const archKeywords = architectureTokens.filter((t) =>
      /react|vue|angular|next|node|python|django|rails|postgres|mongo|graphql|rest|redis|firebase|supabase|aws|gcp|azure|kubernetes|docker|serverless|websocket/.test(
        t
      )
    );
    const evidenceArch = evidenceTokens.filter((t) =>
      /react|vue|angular|next|node|python|django|rails|postgres|mongo|graphql|rest|redis|firebase|supabase|aws|gcp|azure|kubernetes|docker|serverless|websocket/.test(
        t
      )
    );
    const conflict =
      archKeywords.length > 0 &&
      evidenceArch.length > 0 &&
      evidenceArch.some((t) => !archKeywords.includes(t)) &&
      overlapScore(evidenceArch, archKeywords) < 0.4;
    if (conflict) {
      alerts.push({
        requirementId: reqs[0]?.id || 'REQ-001',
        severity: 'high',
        driftType: 'architecture_mismatch',
        reason: 'Evidence references stack/architecture choices that diverge from the approved architecture summary.',
        suggestedAction: 'Align implementation with the architecture summary or propose an architecture change.'
      });
    }
  }

  return normalizeDriftResult(
    {
      alerts,
      summary: `Heuristic drift scan across ${reqs.length} requirement(s) and ${taskList.length} task(s).`
    },
    {
      requirementCount: reqs.length,
      taskCount: taskList.length,
      source: 'heuristic'
    }
  );
}

function buildDriftPrompt({ requirements, tasks, evidence, architectureSummary }) {
  return JSON.stringify(
    {
      requirements,
      tasks,
      evidence: collectEvidenceText(evidence).slice(0, 12000),
      architectureSummary: asText(architectureSummary).slice(0, 4000)
    },
    null,
    2
  );
}

/**
 * Detect drift between requirements, tasks, and implementation evidence.
 *
 * @param {{
 *   requirements?: Array<object>,
 *   tasks?: Array<object>,
 *   evidence?: object|string|Array,
 *   architectureSummary?: string,
 *   client?: object,
 *   fetchFn?: Function,
 *   apiKey?: string,
 *   offline?: boolean,
 *   disableOpenAI?: boolean,
 *   model?: string,
 *   preferHeuristic?: boolean
 * }} input
 * @returns {Promise<{ alerts: Array, summary: object }>}
 */
async function detectDrift(input = {}) {
  const requirements = (Array.isArray(input.requirements) ? input.requirements : []).map(
    normalizeRequirement
  );
  const tasks = (Array.isArray(input.tasks) ? input.tasks : []).map(normalizeTask);
  const architectureSummary = asText(input.architectureSummary);
  const evidence = input.evidence;

  const heuristic = () =>
    detectDriftHeuristic({
      requirements,
      tasks,
      evidence,
      architectureSummary
    });

  if (input.preferHeuristic === true || isOffline(input)) {
    return heuristic();
  }

  try {
    const parsed = await createStructuredJson({
      instructions: [
        'You are a software delivery drift detector for Specifys.AI workspaces.',
        'Compare REQ-### requirements and acceptance criteria against linked TASK-### items,',
        'agent/dev notes, and PR summaries / changed files.',
        'Return ONLY JSON matching the schema. Use driftType values:',
        'scope_creep | missing_criteria | stale_task | architecture_mismatch.',
        'severity must be low | medium | high.',
        'Every alert must include requirementId, severity, driftType, reason, suggestedAction.',
        'If nothing is wrong, return an empty alerts array.'
      ].join(' '),
      input: buildDriftPrompt({
        requirements,
        tasks,
        evidence,
        architectureSummary
      }),
      schema: DRIFT_ALERT_SCHEMA,
      schemaName: 'drift_alerts',
      model: input.model,
      client: input.client,
      fetchFn: input.fetchFn,
      apiKey: input.apiKey,
      offline: input.offline,
      disableOpenAI: input.disableOpenAI
    });

    const normalized = normalizeDriftResult(parsed, {
      requirementCount: requirements.length,
      taskCount: tasks.length,
      source: 'openai'
    });

    // Malformed / empty-but-suspicious: if OpenAI returned nothing usable and
    // inputs exist, still accept empty alerts; invalid severities already normalized.
    if (!Array.isArray(parsed?.alerts) && !Array.isArray(parsed)) {
      return heuristic();
    }
    return normalized;
  } catch (_) {
    return heuristic();
  }
}

module.exports = {
  SEVERITIES,
  DRIFT_TYPES,
  DRIFT_ALERT_SCHEMA,
  detectDrift,
  detectDriftHeuristic,
  normalizeAlert,
  normalizeDriftResult,
  normalizeRequirement,
  normalizeTask,
  collectEvidenceText
};
