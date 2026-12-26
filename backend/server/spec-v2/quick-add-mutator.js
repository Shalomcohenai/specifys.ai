'use strict';

/**
 * Sprint 8 Wave 1 — pure Quick-Add mutators for founder Spec 2.0 documents.
 * screen | integration | feature | checklist_toggle
 */

const { buildWireframe, padId, resolveIntegration } = require('./founder-spec-generator');

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function nextId(items, prefix) {
  const re = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  const nums = (Array.isArray(items) ? items : [])
    .map((item) => {
      const m = String(item?.id || '').match(re);
      return m ? Number(m[1]) : 0;
    })
    .filter((n) => n > 0);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return padId(prefix, next);
}

function bumpVersion(spec) {
  const current = Number(spec?.version) || 1;
  return current + 1;
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * @param {object} spec
 * @param {{ name: string, purpose: string }} input
 */
function addScreen(spec, input) {
  const name = cleanString(input?.name);
  const purpose = cleanString(input?.purpose);
  if (!name) {
    const err = new Error('Please provide a screen name (for example, “Checkout Page”).');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  if (!purpose) {
    const err = new Error('Please describe what users should do on this screen.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const screens = Array.isArray(spec.screens) ? [...spec.screens] : [];
  const id = nextId(screens, 'SCR');
  const index = screens.length;
  const col = index % 3;
  const row = Math.floor(index / 3);
  const noteReqId = nextId(spec.requirements || [], 'REQ');

  const linkedNote = {
    id: noteReqId,
    title: `Support screen: ${name}`,
    description: purpose,
    priority: 'must',
    status: 'draft',
    state: 'draft',
    acceptanceCriteria: [`Users can complete the purpose of ${name}: ${purpose}`],
    screenIds: [id],
    apiIds: [],
    taskIds: [],
    notes: `Auto-linked when screen ${id} was added via Quick-Add`
  };

  const screen = {
    id,
    name,
    purpose,
    description: purpose,
    requirementIds: [noteReqId],
    apiIds: [],
    taskIds: [],
    userFlowNextIds: [],
    position: { x: 80 + col * 280, y: 80 + row * 160 },
    wireframe: buildWireframe(name, purpose, noteReqId)
  };

  const next = {
    ...spec,
    version: bumpVersion(spec),
    updatedAt: nowIso(),
    screens: [...screens, screen],
    requirements: [...(Array.isArray(spec.requirements) ? spec.requirements : []), linkedNote]
  };

  return { specV2: next, addedItem: { kind: 'screen', screen, linkedRequirement: linkedNote } };
}

/**
 * @param {object} spec
 * @param {{ service: string, purpose?: string }} input
 */
function addIntegration(spec, input) {
  const service = cleanString(input?.service);
  const purpose = cleanString(input?.purpose);
  if (!service) {
    const err = new Error('Please name the service to connect (for example, “Stripe”).');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const integrations = Array.isArray(spec.integrations) ? [...spec.integrations] : [];
  const resolved = resolveIntegration(service, integrations.length);
  if (purpose) {
    resolved.purpose = purpose;
    resolved.role = purpose;
  }

  const nodeId = `node-${String(resolved.presetId || 'custom')}-${resolved.id.toLowerCase()}`;
  const architecture = {
    summary: spec.architecture?.summary || '',
    nodes: [...(spec.architecture?.nodes || [])],
    edges: [...(spec.architecture?.edges || [])],
    dataModels: [...(spec.architecture?.dataModels || [])]
  };

  architecture.nodes.push({
    id: nodeId,
    label: resolved.name,
    layer: 'external',
    tech: '3rd-party',
    description: resolved.role
  });

  const apiNode = architecture.nodes.find((n) =>
    /api|backend|server/i.test(`${n.id} ${n.label} ${n.layer}`)
  );
  if (apiNode) {
    architecture.edges.push({
      id: `edge-${apiNode.id}-${resolved.id.toLowerCase()}`,
      from: apiNode.id,
      to: nodeId,
      protocol: 'HTTPS',
      label: resolved.role.slice(0, 42)
    });
  }

  const next = {
    ...spec,
    version: bumpVersion(spec),
    updatedAt: nowIso(),
    integrations: [...integrations, resolved],
    architecture
  };

  return { specV2: next, addedItem: { kind: 'integration', integration: resolved, nodeId } };
}

/**
 * @param {object} spec
 * @param {{ title: string, priority?: 'must'|'nice', details?: string }} input
 */
function addFeature(spec, input) {
  const title = cleanString(input?.title);
  if (!title) {
    const err = new Error('Please describe the feature or goal you want to add.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  const priority = /nice/i.test(String(input?.priority || '')) ? 'nice' : 'must';
  const details = cleanString(input?.details, title);

  const requirements = Array.isArray(spec.requirements) ? [...spec.requirements] : [];
  const tasks = Array.isArray(spec.tasks) ? [...spec.tasks] : [];
  const reqId = nextId(requirements, 'REQ');
  const taskId = nextId(tasks, 'TASK');

  const requirement = {
    id: reqId,
    title: title.length > 72 ? `${title.slice(0, 69)}…` : title,
    description: details,
    priority,
    status: 'draft',
    state: 'draft',
    acceptanceCriteria: [`User can complete: ${title}`],
    screenIds: [],
    apiIds: [],
    taskIds: [taskId]
  };

  const task = {
    id: taskId,
    title: `Build: ${requirement.title}`,
    description: details,
    status: 'todo',
    priority: priority === 'must' ? 'P0' : 'P2',
    order: tasks.length + 1,
    requirementIds: [reqId],
    screenIds: [],
    agentBrief: `Implement “${requirement.title}” for the MVP.`
  };

  const overview = { ...(spec.overview || {}) };
  const musts = Array.isArray(overview.mustHaveFeatures) ? [...overview.mustHaveFeatures] : [];
  if (priority === 'must') musts.push(title);
  overview.mustHaveFeatures = musts;

  const brief = { ...(spec.brief || {}) };
  const goals = Array.isArray(brief.coreGoals) ? [...brief.coreGoals] : [];
  if (priority === 'must') goals.push(title);
  brief.coreGoals = goals;

  const next = {
    ...spec,
    version: bumpVersion(spec),
    updatedAt: nowIso(),
    overview,
    brief,
    requirements: [...requirements, requirement],
    tasks: [...tasks, task]
  };

  return { specV2: next, addedItem: { kind: 'feature', requirement, task } };
}

/**
 * Map UI keys like "phase-0-1" onto founder gtm.launchChecklist items by phase order.
 * @param {object[]} checklist
 * @param {string} itemId
 * @returns {object|null}
 */
function findChecklistItemByPhaseKey(checklist, itemId) {
  const match = String(itemId || '').match(/^phase-(\d+)-(\d+)$/i);
  if (!match) return null;
  const phaseIndex = Number(match[1]);
  const itemIndex = Number(match[2]);
  if (!Number.isFinite(phaseIndex) || !Number.isFinite(itemIndex)) return null;

  const phases = [];
  for (const item of checklist) {
    const phase = String(item?.phase || 'Custom');
    if (!phases.includes(phase)) phases.push(phase);
  }
  const phaseName = phases[phaseIndex];
  if (!phaseName) return null;
  const inPhase = checklist.filter((item) => String(item?.phase || 'Custom') === phaseName);
  return inPhase[itemIndex] || null;
}

/**
 * Toggle a launch checklist item by id.
 * Accepts founder ids (`check-positioning`) and UI keys (`phase-0-1`).
 * Persists both `gtm.launchChecklist[].done` and `checklistState[itemId]`.
 * @param {object} spec
 * @param {{ itemId: string, done: boolean }} input
 */
function toggleChecklist(spec, input) {
  const itemId = cleanString(input?.itemId);
  if (!itemId) {
    const err = new Error('Please provide the checklist item id to update.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  const done = Boolean(input?.done);

  const gtm = { ...(spec.gtm || {}) };
  const checklist = Array.isArray(gtm.launchChecklist)
    ? gtm.launchChecklist.map((item) => ({ ...item }))
    : [];

  let found = false;
  for (const item of checklist) {
    if (item && item.id === itemId) {
      item.done = done;
      found = true;
      break;
    }
  }

  // UI Launch & Marketing checklist uses phase-index keys (phase-0-0).
  if (!found) {
    const byPhase = findChecklistItemByPhaseKey(checklist, itemId);
    if (byPhase) {
      byPhase.done = done;
      found = true;
    }
  }

  // Still persist the UI key even when no founder row matched.
  if (!found) {
    checklist.push({
      id: itemId,
      label: itemId,
      phase: 'Custom',
      done
    });
    found = true;
  }

  gtm.launchChecklist = checklist;
  const checklistState = {
    ...(spec.checklistState && typeof spec.checklistState === 'object' ? spec.checklistState : {}),
    [itemId]: done
  };

  // Keep goToMarket mirror in sync when present (share / Spec Viewer path).
  let goToMarket = spec.goToMarket;
  if (goToMarket && typeof goToMarket === 'object') {
    goToMarket = {
      ...goToMarket,
      checklistState: {
        ...(goToMarket.checklistState && typeof goToMarket.checklistState === 'object'
          ? goToMarket.checklistState
          : {}),
        [itemId]: done
      }
    };
  }

  const next = {
    ...spec,
    version: bumpVersion(spec),
    updatedAt: nowIso(),
    gtm,
    checklistState,
    ...(goToMarket ? { goToMarket } : {})
  };

  return {
    specV2: next,
    addedItem: { kind: 'checklist_toggle', itemId, done }
  };
}

/**
 * Apply a Quick-Add mutation.
 * @param {object} spec
 * @param {{ kind: string } & Record<string, unknown>} body
 */
function applyQuickAdd(spec, body = {}) {
  if (!spec || typeof spec !== 'object') {
    const err = new Error('Spec document is missing');
    err.statusCode = 404;
    err.code = 'RESOURCE_NOT_FOUND';
    throw err;
  }

  const kind = cleanString(body.kind).toLowerCase();
  switch (kind) {
    case 'screen':
      return addScreen(spec, body);
    case 'integration':
      return addIntegration(spec, body);
    case 'feature':
      return addFeature(spec, body);
    case 'checklist_toggle':
      return toggleChecklist(spec, body);
    default: {
      const err = new Error(
        'Unknown Quick-Add kind. Use screen, integration, feature, or checklist_toggle.'
      );
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }
}

module.exports = {
  applyQuickAdd,
  addScreen,
  addIntegration,
  addFeature,
  toggleChecklist,
  findChecklistItemByPhaseKey,
  nextId
};
