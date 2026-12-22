/**
 * Spec V2 AI — deterministic cross-link graph healer.
 * Pure synchronous: zero network calls. Canonicalizes IDs, strips dangling
 * references, and recomputes bidirectional REQ ↔ SCR / API / TASK links.
 */

'use strict';

const ID_PREFIXES = {
  requirement: 'REQ',
  screen: 'SCR',
  api: 'API',
  task: 'TASK'
};

/**
 * @param {string} prefix
 * @param {number} n
 * @returns {string}
 */
function formatId(prefix, n) {
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

/**
 * Parse a loosely-formatted entity id into { prefix, num } or null.
 * Accepts: REQ-001, req-1, REQ1, req_001, SCR-12, etc.
 * @param {unknown} raw
 * @param {string} [expectedPrefix] - when set, only accept that prefix
 * @returns {{ prefix: string, num: number }|null}
 */
function parseLooseId(raw, expectedPrefix) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const match = s.match(/^(REQ|SCR|API|TASK)[\s_\-]*0*(\d+)$/i);
  if (!match) return null;
  const prefix = match[1].toUpperCase();
  const num = parseInt(match[2], 10);
  if (!Number.isFinite(num) || num < 1) return null;
  if (expectedPrefix && prefix !== expectedPrefix.toUpperCase()) return null;
  return { prefix, num };
}

/**
 * Canonicalize a single id to PREFIX-### or return null if invalid.
 * @param {unknown} raw
 * @param {string} [expectedPrefix]
 * @returns {string|null}
 */
function canonicalizeId(raw, expectedPrefix) {
  const parsed = parseLooseId(raw, expectedPrefix);
  if (!parsed) return null;
  return formatId(parsed.prefix, parsed.num);
}

/**
 * Deduplicate while preserving first-seen order.
 * @param {string[]} ids
 * @returns {string[]}
 */
function uniqueIds(ids) {
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Build a stable remapping from original (any-case) ids to canonical sequential ids.
 * Prefers keeping existing numbers when collision-free; otherwise reassigns.
 * @param {Array<{ id?: unknown }>} items
 * @param {string} prefix
 * @returns {{ items: object[], map: Record<string, string> }}
 */
function canonicalizeEntityList(items, prefix) {
  const list = Array.isArray(items) ? items.map((x) => (x && typeof x === 'object' ? { ...x } : {})) : [];
  const map = Object.create(null);
  const used = new Set();
  let next = 1;

  const assign = (originalKey, preferredNum) => {
    let num = preferredNum;
    if (!Number.isFinite(num) || num < 1 || used.has(num)) {
      while (used.has(next)) next += 1;
      num = next;
    }
    used.add(num);
    if (num >= next) next = num + 1;
    const canonical = formatId(prefix, num);
    if (originalKey) map[originalKey] = canonical;
    map[canonical] = canonical;
    return canonical;
  };

  for (const item of list) {
    const raw = item.id;
    const key = raw != null ? String(raw).trim() : '';
    const parsed = parseLooseId(raw, prefix);
    const preferred = parsed ? parsed.num : null;
    item.id = assign(key || null, preferred);
  }

  return { items: list, map };
}

/**
 * Remap an id list through a canonical map; drop unknowns.
 * @param {unknown} refs
 * @param {Record<string, string>} map
 * @param {string[]} removed
 * @param {string} bucket
 * @returns {string[]}
 */
function remapRefs(refs, map, removed, bucket) {
  if (!Array.isArray(refs)) return [];
  const out = [];
  for (const ref of refs) {
    const key = ref != null ? String(ref).trim() : '';
    if (!key) continue;
    const canonical =
      map[key] ||
      map[key.toUpperCase()] ||
      (() => {
        const c = canonicalizeId(key);
        return c && map[c] ? map[c] : null;
      })();
    if (canonical) {
      out.push(canonical);
    } else if (removed) {
      removed.push(`${bucket}:${key}`);
    }
  }
  return uniqueIds(out);
}

/**
 * Simple keyword relevance score between text haystack and requirement.
 * @param {string} haystack
 * @param {object} req
 * @returns {number}
 */
function relevanceScore(haystack, req) {
  const text = String(haystack || '').toLowerCase();
  if (!text) return 0;
  let score = 0;
  const tokens = []
    .concat(req.title || '', req.description || '', req.category || '')
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 3);
  for (const t of uniqueIds(tokens)) {
    if (text.includes(t)) score += 1;
  }
  return score;
}

/**
 * Pick the best requirement id for an orphan entity, or null.
 * @param {object} entity
 * @param {object[]} requirements
 * @returns {string|null}
 */
function pickBestRequirement(entity, requirements) {
  if (!requirements.length) return null;
  const haystack = [
    entity.name,
    entity.title,
    entity.purpose,
    entity.description,
    entity.summary,
    entity.path,
    entity.route
  ]
    .filter(Boolean)
    .join(' ');
  let best = requirements[0];
  let bestScore = -1;
  for (const req of requirements) {
    const score = relevanceScore(haystack, req);
    if (score > bestScore) {
      bestScore = score;
      best = req;
    }
  }
  return best.id;
}

/**
 * Validate cross-links without mutating (reports issues).
 * @param {object} specV2
 * @returns {{ valid: boolean, issues: string[] }}
 */
function validateCrossLinks(specV2) {
  const issues = [];
  const spec = specV2 && typeof specV2 === 'object' ? specV2 : {};
  const requirements = Array.isArray(spec.requirements) ? spec.requirements : [];
  const screens = Array.isArray(spec.screens) ? spec.screens : [];
  const tasks = Array.isArray(spec.tasks) ? spec.tasks : [];
  const endpoints =
    spec.apiContract && Array.isArray(spec.apiContract.endpoints) ? spec.apiContract.endpoints : [];

  const reqIds = new Set(requirements.map((r) => r && r.id).filter(Boolean));
  const scrIds = new Set(screens.map((s) => s && s.id).filter(Boolean));
  const apiIds = new Set(endpoints.map((e) => e && e.id).filter(Boolean));
  const taskIds = new Set(tasks.map((t) => t && t.id).filter(Boolean));

  const checkRefs = (owner, field, refs, allowed) => {
    if (!Array.isArray(refs)) return;
    for (const id of refs) {
      if (!allowed.has(id)) issues.push(`${owner}.${field} dangling:${id}`);
    }
  };

  for (const req of requirements) {
    if (!req || !/^REQ-\d{3}$/.test(String(req.id || ''))) {
      issues.push(`requirement non-canonical:${req && req.id}`);
    }
    checkRefs(req.id, 'linkedScreenIds', req.linkedScreenIds, scrIds);
    checkRefs(req.id, 'linkedApiIds', req.linkedApiIds, apiIds);
    checkRefs(req.id, 'linkedTaskIds', req.linkedTaskIds, taskIds);
  }

  for (const scr of screens) {
    if (!scr || !/^SCR-\d{3}$/.test(String(scr.id || ''))) {
      issues.push(`screen non-canonical:${scr && scr.id}`);
    }
    checkRefs(scr.id, 'requirementIds', scr.requirementIds, reqIds);
    checkRefs(scr.id, 'userFlowNextIds', scr.userFlowNextIds, scrIds);
    const comps = scr.wireframe && Array.isArray(scr.wireframe.components) ? scr.wireframe.components : [];
    for (const c of comps) {
      checkRefs(`${scr.id}.wireframe`, 'requirementIds', c && c.requirementIds, reqIds);
    }
  }

  for (const ep of endpoints) {
    if (!ep || !/^API-\d{3}$/.test(String(ep.id || ''))) {
      issues.push(`api non-canonical:${ep && ep.id}`);
    }
    checkRefs(ep.id, 'requirementIds', ep.requirementIds, reqIds);
  }

  for (const task of tasks) {
    if (!task || !/^TASK-\d{3}$/.test(String(task.id || ''))) {
      issues.push(`task non-canonical:${task && task.id}`);
    }
    checkRefs(task.id, 'requirementIds', task.requirementIds, reqIds);
    checkRefs(task.id, 'screenIds', task.screenIds, scrIds);
    checkRefs(task.id, 'apiIds', task.apiIds, apiIds);
    if (Array.isArray(task.dependsOnTaskIds)) {
      for (const dep of task.dependsOnTaskIds) {
        if (dep === task.id) issues.push(`${task.id}.dependsOnTaskIds self-loop`);
        else if (!taskIds.has(dep)) issues.push(`${task.id}.dependsOnTaskIds dangling:${dep}`);
      }
    }
  }

  // Bidirectional consistency
  for (const scr of screens) {
    for (const rid of scr.requirementIds || []) {
      const req = requirements.find((r) => r.id === rid);
      if (req && !(req.linkedScreenIds || []).includes(scr.id)) {
        issues.push(`bidirectional missing ${rid}.linkedScreenIds←${scr.id}`);
      }
    }
  }
  for (const ep of endpoints) {
    for (const rid of ep.requirementIds || []) {
      const req = requirements.find((r) => r.id === rid);
      if (req && !(req.linkedApiIds || []).includes(ep.id)) {
        issues.push(`bidirectional missing ${rid}.linkedApiIds←${ep.id}`);
      }
    }
  }
  for (const task of tasks) {
    for (const rid of task.requirementIds || []) {
      const req = requirements.find((r) => r.id === rid);
      if (req && !(req.linkedTaskIds || []).includes(task.id)) {
        issues.push(`bidirectional missing ${rid}.linkedTaskIds←${task.id}`);
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Normalize and heal a Spec V2 graph.
 * @param {object} specV2
 * @returns {{ specV2: object, report: object }}
 */
function normalizeCrossLinks(specV2) {
  const removedOrphans = [];
  const healedLinks = [];
  const canonicalIdMap = Object.create(null);

  const input = specV2 && typeof specV2 === 'object' ? specV2 : {};
  const brief =
    input.brief && typeof input.brief === 'object'
      ? { ...input.brief }
      : {
          title: 'Untitled Spec',
          summary: '',
          problem: '',
          targetUsers: [],
          goals: [],
          nonGoals: [],
          successMetrics: []
        };

  const reqCanon = canonicalizeEntityList(input.requirements, ID_PREFIXES.requirement);
  const scrCanon = canonicalizeEntityList(input.screens, ID_PREFIXES.screen);
  const taskCanon = canonicalizeEntityList(input.tasks, ID_PREFIXES.task);

  const architecture =
    input.architecture && typeof input.architecture === 'object'
      ? {
          summary: input.architecture.summary || '',
          stack: Array.isArray(input.architecture.stack) ? [...input.architecture.stack] : [],
          nodes: Array.isArray(input.architecture.nodes)
            ? input.architecture.nodes.map((n) => (n && typeof n === 'object' ? { ...n } : {}))
            : [],
          edges: Array.isArray(input.architecture.edges)
            ? input.architecture.edges.map((e) => (e && typeof e === 'object' ? { ...e } : {}))
            : [],
          dataModels: Array.isArray(input.architecture.dataModels)
            ? input.architecture.dataModels.map((d) => (d && typeof d === 'object' ? { ...d } : {}))
            : []
        }
      : { summary: '', stack: [], nodes: [], edges: [], dataModels: [] };

  const apiContract =
    input.apiContract && typeof input.apiContract === 'object'
      ? {
          basePath: input.apiContract.basePath || '/api',
          authStrategy: input.apiContract.authStrategy || 'bearer',
          endpoints: Array.isArray(input.apiContract.endpoints)
            ? input.apiContract.endpoints.map((e) => (e && typeof e === 'object' ? { ...e } : {}))
            : []
        }
      : { basePath: '/api', authStrategy: 'bearer', endpoints: [] };

  const apiCanon = canonicalizeEntityList(apiContract.endpoints, ID_PREFIXES.api);
  apiContract.endpoints = apiCanon.items;

  Object.assign(canonicalIdMap, reqCanon.map, scrCanon.map, apiCanon.map, taskCanon.map);

  const requirements = reqCanon.items;
  const screens = scrCanon.items;
  const tasks = taskCanon.items;

  const reqMap = reqCanon.map;
  const scrMap = scrCanon.map;
  const apiMap = apiCanon.map;
  const taskMap = taskCanon.map;

  const reqIdSet = new Set(requirements.map((r) => r.id));
  const scrIdSet = new Set(screens.map((s) => s.id));
  const apiIdSet = new Set(apiContract.endpoints.map((e) => e.id));
  const taskIdSet = new Set(tasks.map((t) => t.id));
  const nodeIdSet = new Set(
    architecture.nodes.map((n, i) => {
      const id = n.id != null && String(n.id).trim() ? String(n.id).trim() : `node-${i + 1}`;
      n.id = id;
      return id;
    })
  );

  // Heal screens
  for (const screen of screens) {
    screen.requirementIds = remapRefs(screen.requirementIds, reqMap, removedOrphans, `${screen.id}.requirementIds`);
    screen.userFlowNextIds = remapRefs(
      screen.userFlowNextIds,
      scrMap,
      removedOrphans,
      `${screen.id}.userFlowNextIds`
    ).filter((id) => id !== screen.id);

    if (!screen.wireframe || typeof screen.wireframe !== 'object') {
      screen.wireframe = { layout: 'single-column', components: [], states: ['default'] };
    } else {
      screen.wireframe = { ...screen.wireframe };
      screen.wireframe.components = Array.isArray(screen.wireframe.components)
        ? screen.wireframe.components.map((c) => (c && typeof c === 'object' ? { ...c } : {}))
        : [];
      screen.wireframe.states = Array.isArray(screen.wireframe.states)
        ? [...screen.wireframe.states]
        : ['default'];
    }

    for (const comp of screen.wireframe.components) {
      comp.requirementIds = remapRefs(
        comp.requirementIds,
        reqMap,
        removedOrphans,
        `${screen.id}.wireframe.requirementIds`
      );
    }

    if (screen.requirementIds.length === 0 && requirements.length > 0) {
      const best = pickBestRequirement(screen, requirements);
      if (best) {
        screen.requirementIds = [best];
        healedLinks.push(`attach ${screen.id}→${best}`);
      }
    }
  }

  // Heal architecture nodes / edges
  for (const node of architecture.nodes) {
    node.requirementIds = remapRefs(
      node.requirementIds,
      reqMap,
      removedOrphans,
      `architecture.nodes.${node.id}.requirementIds`
    );
    if (node.requirementIds.length === 0 && requirements.length > 0) {
      const best = pickBestRequirement(node, requirements);
      if (best) {
        node.requirementIds = [best];
        healedLinks.push(`attach arch:${node.id}→${best}`);
      }
    }
  }

  architecture.edges = architecture.edges.filter((edge) => {
    const from = edge.from != null ? String(edge.from).trim() : '';
    const to = edge.to != null ? String(edge.to).trim() : '';
    if (!nodeIdSet.has(from) || !nodeIdSet.has(to)) {
      removedOrphans.push(`architecture.edges:${from}->${to}`);
      return false;
    }
    edge.from = from;
    edge.to = to;
    return true;
  });

  // Heal API endpoints
  for (const ep of apiContract.endpoints) {
    ep.requirementIds = remapRefs(ep.requirementIds, reqMap, removedOrphans, `${ep.id}.requirementIds`);
    if (ep.requirementIds.length === 0 && requirements.length > 0) {
      const best = pickBestRequirement(ep, requirements);
      if (best) {
        ep.requirementIds = [best];
        healedLinks.push(`attach ${ep.id}→${best}`);
      }
    }
  }

  // Heal tasks
  for (const task of tasks) {
    task.requirementIds = remapRefs(task.requirementIds, reqMap, removedOrphans, `${task.id}.requirementIds`);
    task.screenIds = remapRefs(task.screenIds, scrMap, removedOrphans, `${task.id}.screenIds`);
    task.apiIds = remapRefs(task.apiIds, apiMap, removedOrphans, `${task.id}.apiIds`);
    task.dependsOnTaskIds = remapRefs(
      task.dependsOnTaskIds,
      taskMap,
      removedOrphans,
      `${task.id}.dependsOnTaskIds`
    ).filter((id) => {
      if (id === task.id) {
        removedOrphans.push(`${task.id}.dependsOnTaskIds:self`);
        return false;
      }
      return true;
    });

    if (task.requirementIds.length === 0 && requirements.length > 0) {
      const best = pickBestRequirement(task, requirements);
      if (best) {
        task.requirementIds = [best];
        healedLinks.push(`attach ${task.id}→${best}`);
      }
    }
  }

  // Recompute bidirectional REQ links from forward refs
  const linkedScreens = Object.create(null);
  const linkedApis = Object.create(null);
  const linkedTasks = Object.create(null);
  for (const id of reqIdSet) {
    linkedScreens[id] = [];
    linkedApis[id] = [];
    linkedTasks[id] = [];
  }

  for (const screen of screens) {
    for (const rid of screen.requirementIds || []) {
      if (linkedScreens[rid]) linkedScreens[rid].push(screen.id);
    }
  }
  for (const ep of apiContract.endpoints) {
    for (const rid of ep.requirementIds || []) {
      if (linkedApis[rid]) linkedApis[rid].push(ep.id);
    }
  }
  for (const task of tasks) {
    for (const rid of task.requirementIds || []) {
      if (linkedTasks[rid]) linkedTasks[rid].push(task.id);
    }
  }

  for (const req of requirements) {
    const prevScreens = Array.isArray(req.linkedScreenIds) ? req.linkedScreenIds : [];
    const prevApis = Array.isArray(req.linkedApiIds) ? req.linkedApiIds : [];
    const prevTasks = Array.isArray(req.linkedTaskIds) ? req.linkedTaskIds : [];

    req.linkedScreenIds = uniqueIds(linkedScreens[req.id] || []);
    req.linkedApiIds = uniqueIds(linkedApis[req.id] || []);
    req.linkedTaskIds = uniqueIds(linkedTasks[req.id] || []);

    // Drop previously claimed reverse links that had no forward source
    for (const id of prevScreens) {
      const c = scrMap[id] || canonicalizeId(id, 'SCR');
      if (c && !req.linkedScreenIds.includes(c) && !scrIdSet.has(c)) {
        removedOrphans.push(`${req.id}.linkedScreenIds:${id}`);
      }
    }
    for (const id of prevApis) {
      const c = apiMap[id] || canonicalizeId(id, 'API');
      if (c && !req.linkedApiIds.includes(c) && !apiIdSet.has(c)) {
        removedOrphans.push(`${req.id}.linkedApiIds:${id}`);
      }
    }
    for (const id of prevTasks) {
      const c = taskMap[id] || canonicalizeId(id, 'TASK');
      if (c && !req.linkedTaskIds.includes(c) && !taskIdSet.has(c)) {
        removedOrphans.push(`${req.id}.linkedTaskIds:${id}`);
      }
    }

    if (
      JSON.stringify(prevScreens.map((x) => scrMap[x] || x).sort()) !==
        JSON.stringify([...req.linkedScreenIds].sort()) ||
      JSON.stringify(prevApis.map((x) => apiMap[x] || x).sort()) !==
        JSON.stringify([...req.linkedApiIds].sort()) ||
      JSON.stringify(prevTasks.map((x) => taskMap[x] || x).sort()) !==
        JSON.stringify([...req.linkedTaskIds].sort())
    ) {
      healedLinks.push(`sync ${req.id} reverse links`);
    }

    // Ensure list fields exist
    if (!Array.isArray(req.acceptanceCriteria)) req.acceptanceCriteria = [];
  }

  const out = {
    schemaVersion: '2.0',
    brief,
    requirements,
    screens,
    architecture,
    apiContract,
    tasks,
    ...(input.meta && typeof input.meta === 'object' ? { meta: { ...input.meta } } : {}),
    ...(input.gtm != null ? { gtm: input.gtm } : {})
  };

  const validation = validateCrossLinks(out);
  const report = {
    valid: validation.valid,
    removedOrphans: uniqueIds(removedOrphans),
    healedLinks: uniqueIds(healedLinks),
    canonicalIdMap,
    stats: {
      requirements: requirements.length,
      screens: screens.length,
      endpoints: apiContract.endpoints.length,
      tasks: tasks.length,
      architectureNodes: architecture.nodes.length,
      architectureEdges: architecture.edges.length,
      issues: validation.issues.length
    },
    issues: validation.issues
  };

  out.normalizationReport = report;

  return { specV2: out, report };
}

module.exports = {
  normalizeCrossLinks,
  validateCrossLinks,
  canonicalizeId,
  formatId,
  parseLooseId
};
