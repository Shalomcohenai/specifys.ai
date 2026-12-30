/**
 * Adapt Spec 2.0 catalog examples into Workspace v2 living-board shape.
 */

import { REQ_STATUSES } from './constants.js?v=20261228c';
import { getSpecV2Example } from '../spec-v2/telemetry/spec-v2-examples-loader.js?v=20261230m';
import { canonicalizeProjectId, isKnownSpecExample } from '../spec-v2/ui/handoff-map.js?v=20261228c';

const STATE_TO_STATUS = Object.freeze({
  draft: 'Draft',
  ready: 'Approved',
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
 * @param {object} example
 * @param {{ specId?: string }} [overrides]
 */
export function adaptSpecExampleToWorkspace(example, overrides = {}) {
  if (!example || typeof example !== 'object') {
    throw new Error('adaptSpecExampleToWorkspace requires an example');
  }

  const now = new Date().toISOString();
  const specId = overrides.specId || example.id;
  const brief = example.brief || {};
  const requirements = (example.requirements || []).map((req) => ({
    id: req.id,
    title: req.title,
    description: req.description || '',
    status: toReqStatus(req.state || req.status),
    priority: req.priority || 'P1',
    acceptanceCriteria: Array.isArray(req.acceptanceCriteria) ? req.acceptanceCriteria : [],
    updatedAt: req.updatedAt || now,
    version: req.version || 1,
    linkedTaskIds: (example.tasks || [])
      .filter((t) => (t.requirementIds || t.reqIds || []).includes(req.id))
      .map((t) => t.id)
  }));

  const tasks = (example.tasks || []).map((task) => {
    const status = task.status || 'todo';
    return {
      id: task.id,
      title: task.title,
      description: task.description || '',
      status,
      priority: task.priority || 1,
      estimate: task.estimate || null,
      requirementIds: task.requirementIds || task.reqIds || [],
      blockedBy: Array.isArray(task.blockedBy) ? task.blockedBy : [],
      assigneeType: task.assigneeType || 'agent',
      agentPrompt: task.agentPrompt || task.agentBrief || '',
      ideSync: task.ideSync || null,
      completedAt: status === 'done' ? task.completedAt || now : null,
      updatedAt: task.updatedAt || now
    };
  });

  return {
    id: specId,
    title: example.title,
    version: 2,
    mode: 'demo',
    templateId: example.id,
    overview: {
      ideaSummary: brief.problem || '',
      valueProposition: brief.valueProposition || brief.coreValue || '',
      nonGoals: Array.isArray(brief.nonGoals) ? brief.nonGoals : [],
      targetAudience: brief.targetUsers || '',
      successMetrics: Array.isArray(brief.successMetrics) ? brief.successMetrics : [],
      coreGoals: Array.isArray(brief.coreGoals) ? brief.coreGoals : []
    },
    architecture: {
      summary: example.architecture?.summary || `${example.title} system architecture`,
      components: (() => {
        const fromComponents = Array.isArray(example.architecture?.components)
          ? example.architecture.components
          : [];
        if (fromComponents.length) {
          return fromComponents.map((c, index) => ({
            id: c.id || `cmp-${index + 1}`,
            name: c.name || c.label || c.title || `Component ${index + 1}`,
            role: c.role || c.description || c.type || '',
            layer: c.layer || c.type || 'service'
          }));
        }
        return (example.architecture?.nodes || []).map((n, index) => ({
          id: n.id || `node-${index + 1}`,
          name: n.label || n.name || n.id || `Node ${index + 1}`,
          role: n.description || n.tech || n.layer || n.type || 'service',
          layer: n.layer || n.type || 'service'
        }));
      })(),
      mermaid: ''
    },
    technical: {
      dataModels: example.architecture?.dataModels || example.dataModels || [],
      apis: example.apiContract?.endpoints || example.apis || []
    },
    requirements,
    tasks,
    chat: { threadId: null, messages: [], suggestedActions: [] },
    versions: [
      {
        id: `ver_${example.id}_1`,
        timestamp: now,
        actor: 'spec-example',
        label: `Loaded ${example.title}`,
        snapshot: {
          requirements: structuredClone(requirements),
          tasks: structuredClone(tasks)
        }
      }
    ],
    proposals: [],
    driftAlerts: [],
    acknowledgedDriftIds: [],
    share: { enabled: false, token: null, url: null },
    tokens: [],
    cursorRulesPreview: `# Specifys Control Plane — ${example.title}\n\nImplement against Spec example \`${example.id}\`.\n`,
    meta: {
      createdAt: now,
      updatedAt: now,
      reqStatuses: REQ_STATUSES.slice(),
      sourceTemplateId: example.id,
      catalogKind: 'spec-example',
      controlPlaneReady: true
    }
  };
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getSpecExampleAsWorkspace(id) {
  const canonical = canonicalizeProjectId(id);
  if (!isKnownSpecExample(canonical) && !isKnownSpecExample(id)) return null;
  const example = getSpecV2Example(canonical) || getSpecV2Example(id);
  if (!example) return null;
  return adaptSpecExampleToWorkspace(example, { specId: canonical || id });
}
