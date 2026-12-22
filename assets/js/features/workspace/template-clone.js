/**
 * Materialize a Workspace Template clone into a Firestore spec + living local state.
 */

import { saveWorkspaceState, emptyWorkspaceState } from '../spec-viewer/modules/workspace/WorkspaceState.js';
import { normalizeRequirement } from '../spec-viewer/modules/workspace/LivingRequirements.js';
import { normalizeTask } from '../spec-viewer/modules/workspace/DevTasks.js';
import { clearClonePayload, loadClonePayload } from './workspace-templates.js';

const STATUS_MAP = Object.freeze({
  ready: 'Approved',
  approved: 'Approved',
  draft: 'Draft',
  'in progress': 'In Progress',
  in_progress: 'In Progress',
  done: 'Done'
});

const PRIORITY_MAP = Object.freeze({
  P0: 'Critical',
  CRITICAL: 'Critical',
  P1: 'High',
  HIGH: 'High',
  P2: 'Medium',
  MEDIUM: 'Medium',
  LOW: 'Low'
});

export function mapTemplateStatus(value) {
  const key = String(value || '').trim().toLowerCase();
  return STATUS_MAP[key] || 'Draft';
}

export function mapTemplatePriority(value) {
  const key = String(value || '').trim().toUpperCase();
  return PRIORITY_MAP[key] || 'Medium';
}

/**
 * Convert a WP5 template into living requirements + tasks for Workspace Hub storage.
 * @param {object} template
 */
export function templateToLivingState(template) {
  const requirements = (template?.requirements || []).map((req, index) =>
    normalizeRequirement(
      {
        title: req.title,
        description: req.description || '',
        status: mapTemplateStatus(req.status),
        priority: mapTemplatePriority(req.priority),
        acceptanceCriteria: Array.isArray(req.acceptance_criteria)
          ? req.acceptance_criteria
          : Array.isArray(req.acceptanceCriteria)
            ? req.acceptanceCriteria
            : [],
        source: 'template',
        sourceRef: template?.id || null
      },
      req.id || `REQ-${String(index + 1).padStart(3, '0')}`
    )
  );

  const tasks = (template?.dev_tasks || []).map((task, index) => {
    const linked = Array.isArray(task.linked_requirements) ? task.linked_requirements : [];
    return normalizeTask(
      {
        title: task.title,
        description: [task.description || '', task.agent_prompt ? `Agent prompt:\n${task.agent_prompt}` : '']
          .filter(Boolean)
          .join('\n\n'),
        status: 'todo',
        priority: mapTemplatePriority(task.priority) || 'Medium',
        requirementId: linked[0] || null,
        agentPrompt: task.agent_prompt || null
      },
      task.id || `TASK-${String(index + 1).padStart(3, '0')}`
    );
  });

  // Preserve multi-link requirementIds for Agent Pack while Hub uses requirementId.
  const enrichedTasks = tasks.map((task, index) => {
    const raw = (template?.dev_tasks || [])[index];
    const linked = Array.isArray(raw?.linked_requirements) ? raw.linked_requirements : [];
    return {
      ...task,
      requirementIds: linked,
      agentPrompt: raw?.agent_prompt || null
    };
  });

  return { requirements, tasks: enrichedTasks };
}

/**
 * Build a Firestore-friendly overview object from a template.
 * @param {object} template
 */
export function templateToOverview(template) {
  const overview = template?.overview || {};
  const architecture = template?.architecture || {};
  return {
    shortTitle: template?.name || 'Workspace template',
    ideaSummary: overview.problem || template?.shortDesc || template?.name || '',
    problemStatement: overview.problem || '',
    valueProposition: overview.core_value_prop || '',
    targetAudience: {
      needs: overview.target_audience ? [overview.target_audience] : []
    },
    successMetrics: Array.isArray(overview.success_metrics) ? overview.success_metrics : [],
    coreFeaturesOverview: (template?.requirements || []).slice(0, 6).map((r) => r.title),
    architectureSummary: architecture.summary || '',
    techHints: Array.isArray(architecture.stack) ? architecture.stack : [],
    templateId: template?.id || null,
    templateName: template?.name || null
  };
}

/**
 * Persist living board state for a newly created cloned spec.
 * @param {string} specId
 * @param {object} template
 * @param {Storage} [storage]
 */
export function seedLivingWorkspaceFromTemplate(specId, template, storage) {
  if (!specId || !template) return null;
  const store =
    storage ||
    (typeof localStorage !== 'undefined' ? localStorage : null);
  const living = templateToLivingState(template);
  const state = {
    ...emptyWorkspaceState(),
    upgradedAt: new Date().toISOString(),
    requirements: living.requirements,
    tasks: living.tasks,
    meta: {
      ...emptyWorkspaceState().meta,
      requirementsDerived: false,
      tasksSeeded: true,
      lastUpdatedAt: new Date().toISOString(),
      clonedFromTemplate: template.id
    }
  };
  saveWorkspaceState(store, specId, state);
  return state;
}

/**
 * Create a Firestore specs document from a template (uses modular or compat SDK).
 * @param {object} template
 * @param {{ user: object, db?: object, addDoc?: Function, collection?: Function, serverTimestamp?: Function }} deps
 * @returns {Promise<string>} new spec id
 */
export async function createSpecFromTemplate(template, deps = {}) {
  const user = deps.user;
  if (!user?.uid) {
    throw new Error('Sign in to clone a template into your workspace');
  }
  const overview = templateToOverview(template);
  const living = templateToLivingState(template);
  const architecture = template?.architecture || {};
  const architectureText = [
    architecture.summary || '',
    Array.isArray(architecture.stack) && architecture.stack.length
      ? `Stack: ${architecture.stack.join(', ')}`
      : '',
    Array.isArray(architecture.key_decisions) && architecture.key_decisions.length
      ? `Decisions:\n- ${architecture.key_decisions.join('\n- ')}`
      : ''
  ]
    .filter(Boolean)
    .join('\n\n');

  const docData = {
    title: template.name || 'Cloned workspace',
    overview,
    architecture: architectureText || null,
    requirements: living.requirements,
    technical: null,
    market: null,
    design: null,
    status: {
      overview: 'ready',
      technical: 'pending',
      market: 'pending',
      design: 'pending',
      architecture: architectureText ? 'ready' : 'pending'
    },
    overviewApproved: true,
    answers: [],
    userId: user.uid,
    userName: user.displayName || user.email || 'Anonymous User',
    clonedFromTemplate: template.id || null,
    templateId: template.id || null
  };

  // Modular Firebase (profile page)
  if (typeof deps.addDoc === 'function' && typeof deps.collection === 'function' && deps.db) {
    const stamp = typeof deps.serverTimestamp === 'function' ? deps.serverTimestamp() : new Date();
    const ref = await deps.addDoc(deps.collection(deps.db, 'specs'), {
      ...docData,
      createdAt: stamp,
      updatedAt: stamp
    });
    return ref.id;
  }

  // Compat Firebase (spec-viewer / window.firebase)
  const firestore =
    deps.firestore ||
    (typeof window !== 'undefined' && window.firebase?.firestore ? window.firebase.firestore() : null);
  if (!firestore) {
    throw new Error('Firestore is unavailable');
  }
  const stamp =
    window.firebase?.firestore?.FieldValue?.serverTimestamp?.() || new Date();
  const ref = await firestore.collection('specs').add({
    ...docData,
    createdAt: stamp,
    updatedAt: stamp
  });
  return ref.id;
}

/**
 * If sessionStorage has a pending clone payload, materialize it and clear storage.
 * @param {{ user: object, db?: object, addDoc?: Function, collection?: Function, serverTimestamp?: Function, navigate?: Function }} deps
 * @returns {Promise<{ specId: string, templateId: string }|null>}
 */
export async function consumePendingTemplateClone(deps = {}) {
  const payload = loadClonePayload();
  if (!payload?.template) return null;
  const template = payload.template;
  const specId = await createSpecFromTemplate(template, deps);
  seedLivingWorkspaceFromTemplate(specId, template, deps.storage);
  clearClonePayload();
  if (typeof deps.navigate === 'function') {
    deps.navigate(specId, template);
  } else if (typeof window !== 'undefined' && window.location) {
    window.location.assign(`/pages/spec-viewer.html?id=${encodeURIComponent(specId)}`);
  }
  return { specId, templateId: template.id };
}

export default {
  mapTemplateStatus,
  mapTemplatePriority,
  templateToLivingState,
  templateToOverview,
  seedLivingWorkspaceFromTemplate,
  createSpecFromTemplate,
  consumePendingTemplateClone
};
