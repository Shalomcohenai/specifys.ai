/**
 * Sprint 3 Wave 1 — Control Plane starter templates loader.
 *
 * Dual-compatible with Vite ESM browser bundles and Node unit tests.
 * Optional global: globalThis.SpecifysControlPlaneTemplates
 *
 * Exposes:
 *   listControlPlaneTemplates()
 *   getControlPlaneTemplate(id)
 *   cloneTemplateToWorkspaceState(id, overrides)
 *   validateControlPlaneTemplate(template)
 *   getTemplateCursorRules(id)
 */

import templatesCatalog from '../../../data/workspace-v2-templates.json?v=20261228c' with { type: 'json' };

/** @type {readonly string[]} */
export const CONTROL_PLANE_LIFECYCLE_STATES = Object.freeze([
  'draft',
  'approved',
  'in_dev',
  'done',
  'verified'
]);

const REQ_ID_RE = /^REQ-\d{3}$/;
const TASK_ID_RE = /^TASK-\d{3}$/;
const DRIFT_ID_RE = /^DRIFT-\d{3}$/;
const PROP_ID_RE = /^PROP-\d{3}$/;
const VALID_IDE = new Set(['cursor', 'claude', 'codex']);
const VALID_SEVERITY = new Set(['low', 'medium', 'high']);
const VALID_ASSIGNEE = new Set(['agent', 'human']);
const VALID_TASK_STATUS = new Set(['todo', 'in_progress', 'done', 'blocked']);
const VALID_PROP_STATUS = new Set(['pending', 'approved', 'rejected']);

/** @type {object|null} */
let catalogCache = null;

function getCatalog() {
  if (catalogCache) return catalogCache;
  const raw =
    templatesCatalog && templatesCatalog.default ? templatesCatalog.default : templatesCatalog;
  catalogCache = raw && typeof raw === 'object' ? raw : { version: 1, templates: [] };
  return catalogCache;
}

/**
 * Deep clone via JSON (templates are plain data).
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * @returns {object[]}
 */
export function listControlPlaneTemplates() {
  const catalog = getCatalog();
  const list = Array.isArray(catalog.templates) ? catalog.templates : [];
  return list.map((t) => deepClone(t));
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getControlPlaneTemplate(id) {
  if (!id) return null;
  const needle = String(id).toLowerCase();
  const found = listControlPlaneTemplates().find((t) => {
    return (
      t &&
      (String(t.id).toLowerCase() === needle || String(t.slug || '').toLowerCase() === needle)
    );
  });
  return found || null;
}

/**
 * Validate Control Plane starter template schema integrity.
 * @param {object} template
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateControlPlaneTemplate(template) {
  const errors = [];
  if (!template || typeof template !== 'object') {
    return { ok: false, errors: ['template must be an object'] };
  }

  if (!template.id || typeof template.id !== 'string') errors.push('missing id');
  if (!template.name || typeof template.name !== 'string') errors.push('missing name');
  if (!template.title || typeof template.title !== 'string') errors.push('missing title');

  const overview = template.overview;
  if (!overview || typeof overview !== 'object') {
    errors.push('missing overview');
  } else {
    for (const key of ['problem', 'targetAudience', 'coreValueProp']) {
      if (!overview[key] || typeof overview[key] !== 'string') {
        errors.push(`overview.${key} required`);
      }
    }
    if (!Array.isArray(overview.successMetrics) || overview.successMetrics.length < 1) {
      errors.push('overview.successMetrics must be a non-empty array');
    }
  }

  if (!Array.isArray(template.requirements) || template.requirements.length < 1) {
    errors.push('requirements must be a non-empty array');
  } else {
    const statesSeen = new Set();
    const reqIds = new Set();
    template.requirements.forEach((req, i) => {
      if (!req || typeof req !== 'object') {
        errors.push(`requirements[${i}] invalid`);
        return;
      }
      if (!REQ_ID_RE.test(req.id || '')) errors.push(`requirements[${i}].id must match REQ-###`);
      if (reqIds.has(req.id)) errors.push(`duplicate requirement id ${req.id}`);
      reqIds.add(req.id);
      if (!req.title) errors.push(`${req.id || i}: missing title`);
      if (!req.description) errors.push(`${req.id || i}: missing description`);
      if (!CONTROL_PLANE_LIFECYCLE_STATES.includes(req.state)) {
        errors.push(`${req.id || i}: invalid state ${req.state}`);
      } else {
        statesSeen.add(req.state);
      }
      if (!req.priority) errors.push(`${req.id || i}: missing priority`);
      if (!Array.isArray(req.acceptanceCriteria) || req.acceptanceCriteria.length < 1) {
        errors.push(`${req.id || i}: acceptanceCriteria required`);
      }
      if (req.version == null) errors.push(`${req.id || i}: missing version`);
      if (!req.updatedAt) errors.push(`${req.id || i}: missing updatedAt`);
    });
    for (const state of CONTROL_PLANE_LIFECYCLE_STATES) {
      if (!statesSeen.has(state)) {
        errors.push(`lifecycle state "${state}" not represented in requirements`);
      }
    }
  }

  const reqIdSet = new Set(
    (Array.isArray(template.requirements) ? template.requirements : [])
      .map((r) => r && r.id)
      .filter(Boolean)
  );

  if (!Array.isArray(template.tasks) || template.tasks.length < 1) {
    errors.push('tasks must be a non-empty array');
  } else {
    const taskIds = new Set();
    template.tasks.forEach((task, i) => {
      if (!task || typeof task !== 'object') {
        errors.push(`tasks[${i}] invalid`);
        return;
      }
      if (!TASK_ID_RE.test(task.id || '')) errors.push(`tasks[${i}].id must match TASK-###`);
      if (taskIds.has(task.id)) errors.push(`duplicate task id ${task.id}`);
      taskIds.add(task.id);
      if (!task.title) errors.push(`${task.id || i}: missing title`);
      if (!Array.isArray(task.reqIds) || task.reqIds.length < 1) {
        errors.push(`${task.id || i}: reqIds required`);
      } else {
        for (const rid of task.reqIds) {
          if (!reqIdSet.has(rid)) {
            errors.push(`${task.id || i}: reqIds references unknown ${rid}`);
          }
        }
      }
      if (!VALID_TASK_STATUS.has(task.status)) {
        errors.push(`${task.id || i}: invalid status`);
      }
      if (!VALID_ASSIGNEE.has(task.assigneeType)) {
        errors.push(`${task.id || i}: invalid assigneeType`);
      }
      if (!task.agentPrompt || String(task.agentPrompt).length < 20) {
        errors.push(`${task.id || i}: agentPrompt required`);
      }
      if (!task.ideSync || typeof task.ideSync !== 'object') {
        errors.push(`${task.id || i}: ideSync required`);
      }
    });
  }

  if (!Array.isArray(template.driftAlerts) || template.driftAlerts.length < 1) {
    errors.push('driftAlerts must be a non-empty array');
  } else {
    template.driftAlerts.forEach((drift, i) => {
      if (!DRIFT_ID_RE.test(drift?.id || '')) {
        errors.push(`driftAlerts[${i}].id must match DRIFT-###`);
      }
      if (!reqIdSet.has(drift?.reqId)) {
        errors.push(`driftAlerts[${i}].reqId must reference a REQ-###`);
      }
      if (!VALID_SEVERITY.has(drift?.severity)) {
        errors.push(`driftAlerts[${i}].severity invalid`);
      }
      for (const key of ['summary', 'filePath', 'suggestedFix', 'detectedAt']) {
        if (!drift?.[key]) errors.push(`driftAlerts[${i}].${key} required`);
      }
    });
  }

  const prop = template.proposedChange;
  if (!prop || typeof prop !== 'object') {
    errors.push('proposedChange required');
  } else {
    if (!PROP_ID_RE.test(prop.id || '')) errors.push('proposedChange.id must match PROP-###');
    if (!VALID_IDE.has(prop.sourceIde)) errors.push('proposedChange.sourceIde invalid');
    if (!reqIdSet.has(prop.reqId)) errors.push('proposedChange.reqId must reference a REQ-###');
    if (!prop.summary) errors.push('proposedChange.summary required');
    if (!prop.diffPreview) errors.push('proposedChange.diffPreview required');
    if (!VALID_PROP_STATUS.has(prop.status)) errors.push('proposedChange.status invalid');
    if (prop.status !== 'pending') {
      // Starter templates should demonstrate an incoming pending proposal
      errors.push('proposedChange.status must be pending for starter templates');
    }
  }

  const rules = template.cursorRulesPreview;
  if (!rules || typeof rules !== 'string' || rules.trim().length < 40) {
    errors.push('cursorRulesPreview must be a non-empty MDC string');
  } else {
    if (!rules.trimStart().startsWith('---')) {
      errors.push('cursorRulesPreview must start with MDC frontmatter ---');
    }
    if (!/alwaysApply:\s*true/i.test(rules)) {
      errors.push('cursorRulesPreview frontmatter should set alwaysApply: true');
    }
    if (!/REQ-\d{3}/.test(rules)) {
      errors.push('cursorRulesPreview must reference at least one REQ-###');
    }
    if (!/Specifys|MCP|control plane/i.test(rules)) {
      errors.push('cursorRulesPreview must reference Specifys MCP control plane');
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Clone a template into a mutable workspace state object.
 * Source catalog entries remain unchanged (immutability).
 * @param {string} id
 * @param {object} [overrides]
 * @returns {object}
 */
export function cloneTemplateToWorkspaceState(id, overrides = {}) {
  const template = getControlPlaneTemplate(id);
  if (!template) {
    const err = new Error(`Unknown control-plane template id: ${id}`);
    err.code = 'TEMPLATE_NOT_FOUND';
    throw err;
  }

  const validation = validateControlPlaneTemplate(template);
  if (!validation.ok) {
    const err = new Error(
      `Control-plane template "${id}" failed validation: ${validation.errors.join('; ')}`
    );
    err.code = 'TEMPLATE_INVALID';
    err.errors = validation.errors;
    throw err;
  }

  const cloned = deepClone(template);
  const safeOverrides =
    overrides && typeof overrides === 'object' && !Array.isArray(overrides)
      ? deepClone(overrides)
      : {};

  const projectOverrides =
    safeOverrides.project && typeof safeOverrides.project === 'object'
      ? safeOverrides.project
      : {};

  const workspaceState = {
    templateId: cloned.id,
    clonedAt: new Date().toISOString(),
    project: {
      name: projectOverrides.name || safeOverrides.name || cloned.title || cloned.name,
      title: projectOverrides.title || safeOverrides.title || cloned.title,
      category: projectOverrides.category || cloned.category,
      tags: Array.isArray(projectOverrides.tags)
        ? projectOverrides.tags.slice()
        : Array.isArray(cloned.tags)
          ? cloned.tags.slice()
          : []
    },
    overview: deepClone(cloned.overview),
    requirements: deepClone(cloned.requirements),
    tasks: deepClone(cloned.tasks),
    driftAlerts: deepClone(cloned.driftAlerts),
    proposedChange: deepClone(cloned.proposedChange),
    cursorRulesPreview: cloned.cursorRulesPreview,
    meta: {
      sourceTemplateId: cloned.id,
      sourceTemplateVersion: getCatalog().version || 1,
      controlPlaneReady: true,
      ...(safeOverrides.meta && typeof safeOverrides.meta === 'object' ? safeOverrides.meta : {})
    }
  };

  // Apply optional top-level field overrides without clobbering template identity
  for (const key of ['overview', 'requirements', 'tasks', 'driftAlerts', 'proposedChange', 'cursorRulesPreview']) {
    if (safeOverrides[key] !== undefined) {
      workspaceState[key] = deepClone(safeOverrides[key]);
    }
  }
  if (safeOverrides.workspaceName) {
    workspaceState.workspaceName = safeOverrides.workspaceName;
  }

  return workspaceState;
}

/**
 * @param {string} id
 * @returns {string}
 */
export function getTemplateCursorRules(id) {
  const template = getControlPlaneTemplate(id);
  if (!template) {
    const err = new Error(`Unknown control-plane template id: ${id}`);
    err.code = 'TEMPLATE_NOT_FOUND';
    throw err;
  }
  const rules = template.cursorRulesPreview;
  if (!rules || typeof rules !== 'string') {
    const err = new Error(`Template "${id}" has no cursorRulesPreview`);
    err.code = 'CURSOR_RULES_MISSING';
    throw err;
  }
  return rules;
}

const api = {
  CONTROL_PLANE_LIFECYCLE_STATES,
  listControlPlaneTemplates,
  getControlPlaneTemplate,
  cloneTemplateToWorkspaceState,
  validateControlPlaneTemplate,
  getTemplateCursorRules
};

export default api;

try {
  if (typeof globalThis !== 'undefined') {
    globalThis.SpecifysControlPlaneTemplates = api;
  }
} catch (_) {
  /* ignore */
}
