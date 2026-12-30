'use strict';

/**
 * Sprint 8 Wave 1 — pure Quick-Add mutators for founder Spec 2.0 documents.
 * Sprint 10 Track 1 — checklist_toggle matches id OR title/text and mirrors
 * gtm + goToMarket (+ completedChecklistIds) for F5-safe persistence.
 * screen | integration | feature | checklist_toggle
 */

const { padId, resolveIntegration } = require('./founder-spec-generator');
const {
  buildFounderWireframe,
  buildPlainSummary
} = require('./screen-founder-copy');
const { renameAppInSpec } = require('./app-naming');

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function normalizeChecklistText(value) {
  return cleanString(value)
    .toLowerCase()
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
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

  const plainSummary = buildPlainSummary(name, purpose, spec?.overview?.ideaSummary || '');
  const screen = {
    id,
    name,
    purpose,
    description: purpose,
    plainSummary,
    requirementIds: [noteReqId],
    linkedRequirements: [noteReqId],
    linkedReqIds: [noteReqId],
    apiIds: [],
    taskIds: [],
    userFlowNextIds: [],
    position: { x: 80 + col * 280, y: 80 + row * 160 },
    wireframe: buildFounderWireframe(name, purpose, noteReqId, {
      plainSummary,
      ideaSummary: spec?.overview?.ideaSummary || '',
      appName: spec?.overview?.appName || spec?.title || ''
    })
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
    dataModels: [...(spec.architecture?.dataModels || [])],
    endpoints: [...(spec.architecture?.endpoints || [])],
    components: [...(spec.architecture?.components || [])]
  };

  architecture.nodes.push({
    id: nodeId,
    label: resolved.name,
    layer: 'external',
    tech: '3rd-party',
    description: resolved.role
  });

  architecture.components.push({
    id: `cmp-${resolved.id.toLowerCase()}`,
    name: resolved.name,
    role: resolved.role,
    layer: 'integration'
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
      label: String(resolved.role || resolved.name).slice(0, 22)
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
    acceptanceCriteria: [
      `User can complete “${title}” without help`,
      'Empty, loading, and error states are clear',
      'Success is visible with a clear next step'
    ],
    screenIds: [],
    apiIds: [],
    taskIds: [taskId]
  };

  const task = {
    id: taskId,
    title: `Ship ${requirement.title} for MVP`.slice(0, 72),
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

function checklistItemText(item) {
  if (!item || typeof item !== 'object') return '';
  return cleanString(item.label || item.text || item.title || item.goals?.[0] || '');
}

function findChecklistItemByText(checklist, itemId) {
  const needle = normalizeChecklistText(itemId);
  if (!needle) return null;
  return (
    checklist.find((item) => {
      const hay = normalizeChecklistText(checklistItemText(item));
      return hay && (hay === needle || hay.includes(needle) || needle.includes(hay));
    }) || null
  );
}

function phaseKeyForItem(checklist, item) {
  if (!item) return null;
  const phases = [];
  for (const row of checklist) {
    const phase = String(row?.phase || 'Custom');
    if (!phases.includes(phase)) phases.push(phase);
  }
  const phase = String(item.phase || 'Custom');
  const phaseIndex = phases.indexOf(phase);
  if (phaseIndex < 0) return null;
  const inPhase = checklist.filter((row) => String(row?.phase || 'Custom') === phase);
  const itemIndex = inPhase.indexOf(item);
  if (itemIndex < 0) return null;
  return `phase-${phaseIndex}-${itemIndex}`;
}

function ensureChecklistArray(source) {
  if (!Array.isArray(source)) return [];
  return source.map((item) => {
    if (typeof item === 'string') {
      return { id: '', label: item, text: item, title: item, phase: 'Custom', done: false };
    }
    return item && typeof item === 'object' ? { ...item } : null;
  }).filter(Boolean);
}

function applyDoneToChecklist(checklist, matcher, done) {
  let matched = null;
  for (const item of checklist) {
    if (!item) continue;
    if (matcher(item)) {
      item.done = done;
      matched = item;
      break;
    }
  }
  return matched;
}

/**
 * Toggle a launch checklist item by id, phase key, or normalized title/text.
 * Persists:
 *   - gtm.launchChecklist[].done / gtm.checklist[].done
 *   - goToMarket.launchChecklist / checklist mirrors
 *   - checklistState[itemId] (+ phase key + stable gtm-* id)
 *   - completedChecklistIds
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
  const launchChecklist = ensureChecklistArray(
    gtm.launchChecklist || gtm.checklist || spec.goToMarket?.launchChecklist || spec.goToMarket?.checklist
  );
  const flatChecklist = ensureChecklistArray(gtm.checklist || launchChecklist);

  const matchers = [
    (item) => item && cleanString(item.id) === itemId,
    (item) => findChecklistItemByPhaseKey(launchChecklist, itemId) === item,
    (item) => findChecklistItemByText(launchChecklist, itemId) === item
  ];

  let matched = null;
  for (const matcher of matchers) {
    matched = applyDoneToChecklist(launchChecklist, matcher, done);
    if (matched) break;
  }

  // Still persist the UI key even when no founder row matched.
  if (!matched) {
    matched = {
      id: itemId,
      label: itemId,
      text: itemId,
      title: itemId,
      phase: 'Custom',
      done
    };
    launchChecklist.push(matched);
  } else {
    matched.done = done;
  }

  // Mirror done onto flat checklist by id or text.
  const matchedText = normalizeChecklistText(checklistItemText(matched));
  for (const item of flatChecklist) {
    if (
      (matched.id && item.id === matched.id) ||
      (matchedText && normalizeChecklistText(checklistItemText(item)) === matchedText)
    ) {
      item.done = done;
      if (!item.id && matched.id) item.id = matched.id;
    }
  }
  if (!flatChecklist.some((item) => item.id === matched.id || normalizeChecklistText(checklistItemText(item)) === matchedText)) {
    flatChecklist.push({
      id: matched.id || itemId,
      label: checklistItemText(matched) || itemId,
      text: checklistItemText(matched) || itemId,
      title: checklistItemText(matched) || itemId,
      phase: matched.phase || 'Custom',
      done
    });
  }

  gtm.launchChecklist = launchChecklist;
  gtm.checklist = flatChecklist;
  gtm.source = gtm.source || 'generated';

  const phaseKey = phaseKeyForItem(launchChecklist, matched);
  const stableId = cleanString(matched.id, itemId);
  const checklistState = {
    ...(spec.checklistState && typeof spec.checklistState === 'object' ? spec.checklistState : {}),
    [itemId]: done
  };
  if (phaseKey) checklistState[phaseKey] = done;
  if (stableId) checklistState[stableId] = done;

  let completedChecklistIds = Array.isArray(spec.completedChecklistIds)
    ? spec.completedChecklistIds.map((id) => cleanString(id)).filter(Boolean)
    : Array.isArray(gtm.completedChecklistIds)
      ? gtm.completedChecklistIds.map((id) => cleanString(id)).filter(Boolean)
      : [];
  const idsToTrack = [itemId, stableId, phaseKey].filter(Boolean);
  if (done) {
    for (const id of idsToTrack) {
      if (!completedChecklistIds.includes(id)) completedChecklistIds.push(id);
    }
  } else {
    completedChecklistIds = completedChecklistIds.filter((id) => !idsToTrack.includes(id));
  }
  gtm.completedChecklistIds = completedChecklistIds.slice();

  // Keep goToMarket mirror in sync (share / Spec Viewer path).
  let goToMarket = spec.goToMarket && typeof spec.goToMarket === 'object' ? { ...spec.goToMarket } : {};
  goToMarket.source = goToMarket.source || gtm.source || 'generated';
  goToMarket.checklistState = {
    ...(goToMarket.checklistState && typeof goToMarket.checklistState === 'object'
      ? goToMarket.checklistState
      : {}),
    ...checklistState
  };
  goToMarket.launchChecklist = launchChecklist.map((item) => ({ ...item }));
  goToMarket.checklist = flatChecklist.map((item) => ({ ...item }));
  goToMarket.completedChecklistIds = completedChecklistIds.slice();

  // Keep launchPlan goals/tactics aligned with checklist labels for UI hydrate.
  if (Array.isArray(goToMarket.launchPlan) || launchChecklist.length) {
    const phases = ['Pre-Launch', 'Launch Day', 'First 100 Users'];
    goToMarket.launchPlan = phases.map((phase) => {
      const items = launchChecklist.filter((c) => String(c.phase || 'Custom') === phase);
      const labels = items.map((c) => checklistItemText(c)).filter(Boolean);
      return {
        phase,
        goals: labels.slice(),
        tactics: labels.slice()
      };
    });
  }

  const next = {
    ...spec,
    version: bumpVersion(spec),
    updatedAt: nowIso(),
    gtm,
    goToMarket,
    checklistState,
    completedChecklistIds
  };

  return {
    specV2: next,
    addedItem: { kind: 'checklist_toggle', itemId, done, matchedId: stableId, phaseKey }
  };
}

/**
 * Apply a Quick-Add mutation.
 * @param {object} spec
 * @param {{ kind: string } & Record<string, unknown>} body
 */
function renameApp(spec, input) {
  const newName = cleanString(input?.name || input?.appName || input?.newName);
  const { specV2, previousName, nameSuggested } = renameAppInSpec(spec, newName);
  return {
    specV2,
    addedItem: { kind: 'rename', previousName, name: newName, nameSuggested }
  };
}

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
    case 'rename':
      return renameApp(spec, body);
    default: {
      const err = new Error(
        'Unknown Quick-Add kind. Use screen, integration, feature, checklist_toggle, or rename.'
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
  renameApp,
  findChecklistItemByPhaseKey,
  findChecklistItemByText,
  nextId
};
