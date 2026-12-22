/**
 * Bidirectional Spec 2.0 link index + highlight helpers.
 */

/**
 * @param {object} spec
 */
export function buildLinkIndex(spec) {
  const byId = {
    screens: new Map(),
    requirements: new Map(),
    apis: new Map(),
    tasks: new Map()
  };

  for (const screen of spec?.screens || []) byId.screens.set(screen.id, screen);
  for (const req of spec?.requirements || []) byId.requirements.set(req.id, req);
  for (const api of spec?.apis || []) byId.apis.set(api.id, api);
  for (const task of spec?.tasks || []) byId.tasks.set(task.id, task);

  return byId;
}

/**
 * Collect linked entity ids for a selected screen / requirement / api / task.
 * @param {object} spec
 * @param {{type: 'screen'|'requirement'|'api'|'task', id: string}|null} selection
 */
export function resolveLinkedIds(spec, selection) {
  const empty = {
    screenIds: new Set(),
    requirementIds: new Set(),
    apiIds: new Set(),
    taskIds: new Set()
  };
  if (!spec || !selection?.id) return empty;

  const index = buildLinkIndex(spec);

  if (selection.type === 'screen') {
    const screen = index.screens.get(selection.id);
    if (!screen) return empty;
    empty.screenIds.add(screen.id);
    for (const id of screen.requirementIds || []) empty.requirementIds.add(id);
    for (const id of screen.apiIds || []) empty.apiIds.add(id);
    for (const id of screen.taskIds || []) empty.taskIds.add(id);
    for (const reqId of screen.requirementIds || []) {
      const req = index.requirements.get(reqId);
      if (!req) continue;
      for (const id of req.apiIds || []) empty.apiIds.add(id);
      for (const id of req.taskIds || []) empty.taskIds.add(id);
    }
    return empty;
  }

  if (selection.type === 'requirement') {
    const req = index.requirements.get(selection.id);
    if (!req) return empty;
    empty.requirementIds.add(req.id);
    for (const id of req.screenIds || []) empty.screenIds.add(id);
    for (const id of req.apiIds || []) empty.apiIds.add(id);
    for (const id of req.taskIds || []) empty.taskIds.add(id);
    return empty;
  }

  if (selection.type === 'api') {
    const api = index.apis.get(selection.id);
    if (!api) return empty;
    empty.apiIds.add(api.id);
    for (const id of api.requirementIds || []) {
      empty.requirementIds.add(id);
      const req = index.requirements.get(id);
      if (!req) continue;
      for (const sid of req.screenIds || []) empty.screenIds.add(sid);
      for (const tid of req.taskIds || []) empty.taskIds.add(tid);
    }
    return empty;
  }

  if (selection.type === 'task') {
    const task = index.tasks.get(selection.id);
    if (!task) return empty;
    empty.taskIds.add(task.id);
    for (const id of task.requirementIds || []) {
      empty.requirementIds.add(id);
      const req = index.requirements.get(id);
      if (!req) continue;
      for (const sid of req.screenIds || []) empty.screenIds.add(sid);
      for (const aid of req.apiIds || []) empty.apiIds.add(aid);
    }
    return empty;
  }

  return empty;
}

/**
 * Apply / clear highlight classes on elements with data-entity-type + data-entity-id.
 * @param {ParentNode|Element} root
 * @param {ReturnType<typeof resolveLinkedIds>} linked
 * @param {string} [activeClass]
 */
export function applyHighlights(root, linked, activeClass = 'is-linked') {
  if (!root || typeof root.querySelectorAll !== 'function') return { highlighted: 0 };

  const nodes = root.querySelectorAll('[data-entity-type][data-entity-id]');
  let highlighted = 0;
  nodes.forEach((node) => {
    const type = node.getAttribute('data-entity-type');
    const id = node.getAttribute('data-entity-id');
    let on = false;
    if (type === 'screen') on = linked.screenIds.has(id);
    else if (type === 'requirement') on = linked.requirementIds.has(id);
    else if (type === 'api') on = linked.apiIds.has(id);
    else if (type === 'task') on = linked.taskIds.has(id);

    if (node.classList) {
      if (on) {
        node.classList.add(activeClass);
        highlighted += 1;
      } else {
        node.classList.remove(activeClass);
      }
    }
  });
  return { highlighted };
}

/**
 * @param {object} spec
 * @param {string} requirementId
 */
export function getRequirementNeighbors(spec, requirementId) {
  const req = (spec?.requirements || []).find((r) => r.id === requirementId);
  if (!req) {
    return { requirement: null, screens: [], apis: [], tasks: [] };
  }
  const screens = (spec.screens || []).filter((s) => (req.screenIds || []).includes(s.id));
  const apis = (spec.apis || []).filter((a) => (req.apiIds || []).includes(a.id));
  const tasks = (spec.tasks || []).filter((t) => (req.taskIds || []).includes(t.id));
  return { requirement: req, screens, apis, tasks };
}
