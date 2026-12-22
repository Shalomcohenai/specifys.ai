/**
 * Adapt Spec 2.0 example catalog entries into the interactive UI document shape.
 */

const REQ_STATE_TO_STATUS = Object.freeze({
  draft: 'draft',
  ready: 'approved',
  approved: 'approved',
  in_dev: 'in_dev',
  'in-dev': 'in_dev',
  done: 'done',
  verified: 'verified'
});

const FIELD_TYPE_HINTS = Object.freeze({
  id: 'uuid',
  uuid: 'uuid',
  email: 'string',
  name: 'string',
  title: 'string',
  body: 'text',
  description: 'text',
  amount: 'number',
  currency: 'string',
  status: 'enum',
  priority: 'enum',
  type: 'enum',
  createdat: 'datetime',
  updatedat: 'datetime',
  nextfollowupat: 'datetime',
  staledays: 'number',
  workspaceid: 'uuid',
  ownerid: 'uuid',
  stageid: 'uuid',
  dealid: 'uuid',
  actorid: 'uuid',
  userid: 'uuid'
});

/**
 * @param {unknown} field
 * @returns {{ name: string, type: string, required?: boolean }}
 */
export function normalizeDataModelField(field) {
  if (field && typeof field === 'object' && !Array.isArray(field)) {
    const name = String(field.name || field.key || field.id || '').trim() || 'field';
    const type = String(field.type || field.dataType || inferFieldType(name)).trim() || 'string';
    const out = { name, type };
    if (field.required != null) out.required = Boolean(field.required);
    return out;
  }
  const raw = String(field ?? '').trim();
  if (!raw) return { name: 'field', type: 'string' };
  const colon = raw.match(/^([^:]+)\s*:\s*(.+)$/);
  if (colon) {
    return { name: colon[1].trim(), type: colon[2].trim() };
  }
  return { name: raw, type: inferFieldType(raw) };
}

/**
 * @param {string} name
 */
function inferFieldType(name) {
  const key = String(name || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
  if (FIELD_TYPE_HINTS[key]) return FIELD_TYPE_HINTS[key];
  if (/id$/i.test(name)) return 'uuid';
  if (/at$/i.test(name) || /date|time/i.test(name)) return 'datetime';
  if (/count|amount|days|score|qty|quantity/i.test(name)) return 'number';
  if (/email/i.test(name)) return 'string';
  return 'string';
}

/**
 * @param {unknown} rel
 * @returns {{ type: string, to: string, label: string }}
 */
export function normalizeDataModelRelation(rel) {
  if (rel && typeof rel === 'object' && !Array.isArray(rel)) {
    const type = String(rel.type || rel.kind || 'rel').trim() || 'rel';
    const to = String(rel.to || rel.target || rel.name || '').trim();
    const label = String(rel.label || type).trim() || type;
    return { type, to, label };
  }
  const raw = String(rel ?? '').trim();
  if (!raw) return { type: 'rel', to: '', label: '' };
  const arrow = raw.match(/^(.+?)\s*→\s*(.+)$/);
  if (arrow) {
    const type = arrow[1].trim();
    const to = arrow[2].trim();
    return { type, to, label: type };
  }
  const words = raw.match(/^(has many|has one|belongs to|references|embeds)\s+(.+)$/i);
  if (words) {
    const type = words[1].toLowerCase();
    const to = words[2].trim();
    return { type, to, label: type };
  }
  return { type: 'rel', to: raw, label: 'rel' };
}

/**
 * @param {unknown} auth
 * @param {string} [path]
 * @param {string} [fallbackScheme]
 */
export function resolveEndpointAuth(auth, path = '', fallbackScheme = 'bearer') {
  const explicit = auth != null && String(auth).trim() !== '' ? String(auth).trim() : '';
  const pathStr = String(path || '');
  const isPublicPath = /(^|\/)public(\/|$)/i.test(pathStr);
  if (explicit) {
    const lower = explicit.toLowerCase();
    if (lower === 'none' || lower === 'public' || lower === 'no auth' || lower === 'public / no auth') {
      return 'Public / No Auth';
    }
    if (lower.includes('bearer') || lower === 'jwt') return 'Bearer JWT';
    return explicit;
  }
  if (isPublicPath) return 'Public / No Auth';
  const scheme = String(fallbackScheme || 'bearer');
  if (/bearer|jwt/i.test(scheme)) return 'Bearer JWT';
  if (/none|public/i.test(scheme)) return 'Public / No Auth';
  return scheme || 'Bearer JWT';
}

/**
 * Derive an honest task board status from explicit status or linked requirements.
 * @param {object} task
 * @param {Array<object>} requirements
 */
export function resolveTaskStatus(task, requirements = []) {
  const raw = String(task?.status || '').trim().toLowerCase();
  if (raw === 'todo' || raw === 'to_do' || raw === 'backlog') return 'todo';
  if (raw === 'in_progress' || raw === 'in-progress' || raw === 'doing' || raw === 'in_dev') {
    return 'in_progress';
  }
  if (raw === 'done' || raw === 'completed' || raw === 'verified') return 'done';

  const reqIds = new Set([
    ...(Array.isArray(task?.requirementIds) ? task.requirementIds : []),
    ...(Array.isArray(task?.reqIds) ? task.reqIds : [])
  ]);
  if (!reqIds.size) return 'todo';

  const linked = requirements.filter((r) => reqIds.has(r.id));
  if (!linked.length) return 'todo';

  const statuses = linked.map((r) =>
    String(REQ_STATE_TO_STATUS[String(r.status || r.state || '').toLowerCase()] || r.status || '')
      .toLowerCase()
  );
  if (statuses.every((s) => s === 'done' || s === 'verified')) return 'done';
  if (statuses.some((s) => s === 'in_dev' || s === 'done' || s === 'verified')) return 'in_progress';
  return 'todo';
}

/**
 * @param {unknown} icp
 */
export function normalizeIcp(icp) {
  if (!icp) return null;
  if (typeof icp === 'string') {
    const title = icp.trim();
    return title ? { title, buyerPersona: '', firmographics: [] } : null;
  }
  if (typeof icp !== 'object') return null;
  const firmographics = Array.isArray(icp.firmographics)
    ? icp.firmographics.map((f) => String(f))
    : Array.isArray(icp.traits)
      ? icp.traits.map((f) => String(f))
      : [];
  return {
    title: String(icp.title || icp.name || icp.segment || '').trim(),
    buyerPersona: String(icp.buyerPersona || icp.persona || icp.buyer || '').trim(),
    firmographics
  };
}

/**
 * Convert example wireframe.states[] into the UI object map.
 * @param {object} screen
 */
function adaptWireframeStates(screen) {
  const wf = screen?.wireframe || {};
  const existing = wf.states;
  if (existing && !Array.isArray(existing) && typeof existing === 'object') {
    return existing;
  }

  const cta =
    (wf.components || []).find((c) => /button|cta/i.test(String(c.type || '')))?.label ||
    (wf.components || []).slice(-1)[0]?.label ||
    'Continue';

  const defaults = {
    default: { banner: null, rows: Math.min(Math.max((wf.components || []).length, 2), 6), cta },
    loading: { banner: `Loading ${screen.name || 'screen'}…`, rows: 0, cta: null },
    empty: { banner: `Nothing here yet on ${screen.name || 'this screen'}.`, rows: 0, cta },
    error: { banner: `Could not load ${screen.name || 'screen'}. Retry.`, rows: 0, cta: 'Retry' }
  };

  if (!Array.isArray(existing)) return defaults;

  const out = {};
  for (const key of existing) {
    const name = String(key || '').toLowerCase();
    if (defaults[name]) out[name] = defaults[name];
  }
  return Object.keys(out).length ? out : defaults;
}

/**
 * @param {object|null|undefined} gtm
 */
export function adaptGoToMarket(gtm) {
  if (!gtm || typeof gtm !== 'object') return null;

  const channels = Array.isArray(gtm.acquisitionChannels)
    ? gtm.acquisitionChannels.map((c) => (typeof c === 'string' ? c : c?.name || c?.channel || String(c)))
    : Array.isArray(gtm.channels)
      ? gtm.channels
      : [];

  const queries = Array.isArray(gtm.seoGeoKeywordThemes)
    ? gtm.seoGeoKeywordThemes.map((q) => (typeof q === 'string' ? q : q?.theme || q?.query || String(q)))
    : Array.isArray(gtm.geoSeo?.primaryQueries)
      ? gtm.geoSeo.primaryQueries
      : [];

  const launchPlan = Array.isArray(gtm.launchPlan)
    ? gtm.launchPlan.map((phase, index) => normalizeLaunchPhase(phase, index))
    : Array.isArray(gtm.launchChecklist)
      ? gtm.launchChecklist.map((item, index) => normalizeLaunchPhase(item, index))
      : [];

  const rawPillars = Array.isArray(gtm.geoSeo?.contentPillars)
    ? gtm.geoSeo.contentPillars
    : Array.isArray(gtm.contentPillars)
      ? gtm.contentPillars
      : [];

  const querySet = new Set(queries.map((q) => String(q).trim().toLowerCase()));
  let contentPillars = rawPillars
    .map((p) => (typeof p === 'string' ? p : p?.title || p?.name || String(p)))
    .filter((p) => p && !querySet.has(String(p).trim().toLowerCase()));

  if (!contentPillars.length) {
    contentPillars = defaultContentPillars(gtm.positioning || channels[0] || 'product');
  }

  return {
    generatedAt: gtm.generatedAt || new Date().toISOString(),
    positioning: gtm.positioning || '',
    icp: normalizeIcp(gtm.icp),
    channels,
    geoSeo: {
      primaryQueries: queries,
      contentPillars
    },
    launchPlan
  };
}

/**
 * @param {unknown} item
 * @param {number} index
 */
function normalizeLaunchPhase(item, index) {
  if (typeof item === 'string') {
    return {
      phase: `Step ${index + 1}`,
      goals: [item],
      tactics: [`Execute: ${item}`]
    };
  }
  const goals = item?.goals || [item?.title || item?.item || item?.phase || `Step ${index + 1}`];
  const tactics = item?.tactics || item?.actions || [];
  return {
    phase: item?.phase || `Step ${index + 1}`,
    goals: Array.isArray(goals) ? goals : [String(goals)],
    tactics: Array.isArray(tactics) && tactics.length
      ? tactics
      : [`Ship deliverable for ${item?.phase || `Step ${index + 1}`}`]
  };
}

/**
 * @param {string} seed
 */
function defaultContentPillars(seed) {
  const label = String(seed || 'product').slice(0, 48);
  return [
    `Editorial: customer stories around ${label}`,
    `Playbooks: how teams adopt ${label}`,
    `Education: frameworks that complement ${label}`
  ];
}

/**
 * Normalize a Spec 2.0 example into the UI document schema.
 * @param {object} example
 * @param {{ keepId?: boolean }} [opts]
 */
export function adaptSpecV2Example(example, opts = {}) {
  if (!example || typeof example !== 'object') {
    throw new Error('adaptSpecV2Example requires an example object');
  }

  const brief = example.brief || {};
  const screens = Array.isArray(example.screens) ? example.screens : [];
  const requirements = Array.isArray(example.requirements) ? example.requirements : [];
  const tasks = Array.isArray(example.tasks) ? example.tasks : [];
  const architecture = example.architecture || {};
  const apiContract = example.apiContract || {};

  const adaptedScreens = screens.map((screen, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    return {
      ...screen,
      description: screen.description || screen.purpose || '',
      apiIds: screen.apiIds || [],
      taskIds: screen.taskIds || [],
      position: screen.position || { x: 80 + col * 280, y: 80 + row * 160 },
      wireframe: {
        ...(screen.wireframe || {}),
        layout: screen.wireframe?.layout || 'stack',
        components: Array.isArray(screen.wireframe?.components) ? screen.wireframe.components : [],
        states: adaptWireframeStates(screen)
      }
    };
  });

  const adaptedRequirements = requirements.map((req) => ({
    ...req,
    status: REQ_STATE_TO_STATUS[String(req.status || req.state || 'draft').toLowerCase()] || 'draft',
    priority: String(req.priority || '').toLowerCase() || null,
    screenIds: req.screenIds || [],
    apiIds: req.apiIds || [],
    taskIds: req.taskIds || []
  }));

  const adaptedTasks = tasks.map((task) => ({
    ...task,
    status: resolveTaskStatus(task, adaptedRequirements),
    estimate: task.estimate || task.effort || null,
    requirementIds: task.requirementIds || task.reqIds || [],
    agentBrief: task.agentBrief || task.agentPrompt || ''
  }));

  const apis = Array.isArray(example.apis)
    ? example.apis.map((ep) => ({
        ...ep,
        auth: resolveEndpointAuth(ep.auth, ep.path, apiContract.authScheme || 'bearer')
      }))
    : Array.isArray(apiContract.endpoints)
      ? apiContract.endpoints.map((ep) => ({
          ...ep,
          auth: resolveEndpointAuth(ep.auth, ep.path, apiContract.authScheme || 'bearer')
        }))
      : [];

  return {
    id: opts.keepId === false ? undefined : example.id,
    title: example.title,
    tagline: example.tagline || '',
    category: example.category || '',
    version: example.schemaVersion || example.version || '2.0',
    schemaVersion: example.schemaVersion || '2.0',
    legacyAvailable: Boolean(example.legacyAvailable),
    upgraded: example.upgraded !== false,
    exampleId: example.id,
    templateId: example.templateId || example.id,
    catalogKind: example.catalogKind || 'spec-example',
    brief: {
      problem: brief.problem || brief.vision || '',
      vision: brief.vision || '',
      targetUsers: brief.targetUsers || '',
      coreValue: brief.coreValue || brief.valueProposition || '',
      coreGoals: Array.isArray(brief.coreGoals) ? brief.coreGoals : [],
      nonGoals: Array.isArray(brief.nonGoals)
        ? brief.nonGoals
        : Array.isArray(brief.constraints)
          ? brief.constraints
          : [],
      constraints: Array.isArray(brief.constraints) ? brief.constraints : [],
      successMetrics: Array.isArray(brief.successMetrics) ? brief.successMetrics : [],
      valueProposition: brief.valueProposition || ''
    },
    screens: adaptedScreens,
    requirements: adaptedRequirements,
    architecture: {
      nodes: (Array.isArray(architecture.nodes) ? architecture.nodes : []).map((node) => ({
        ...node,
        type: node.type || node.layer || node.kind || 'service',
        label: node.label || node.id
      })),
      edges: Array.isArray(architecture.edges) ? architecture.edges : [],
      summary: architecture.summary || ''
    },
    dataModels: (
      Array.isArray(example.dataModels)
        ? example.dataModels
        : Array.isArray(architecture.dataModels)
          ? architecture.dataModels
          : []
    ).map((model, index) => ({
      ...model,
      id: model.id || model.name || `model-${index + 1}`,
      name: model.name || model.id || `Model ${index + 1}`,
      fields: Array.isArray(model.fields) ? model.fields.map(normalizeDataModelField) : [],
      relations: Array.isArray(model.relations)
        ? model.relations.map(normalizeDataModelRelation)
        : []
    })),
    apis,
    apiContract,
    tasks: adaptedTasks,
    goToMarket: adaptGoToMarket(example.goToMarket)
  };
}
