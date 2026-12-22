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
    icp: gtm.icp || '',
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
    screenIds: req.screenIds || [],
    apiIds: req.apiIds || [],
    taskIds: req.taskIds || []
  }));

  const adaptedTasks = tasks.map((task, index) => ({
    ...task,
    status: task.status || (index === 0 ? 'in_progress' : index === tasks.length - 1 ? 'done' : 'todo'),
    requirementIds: task.requirementIds || task.reqIds || [],
    agentBrief: task.agentBrief || task.agentPrompt || ''
  }));

  const apis = Array.isArray(example.apis)
    ? example.apis
    : Array.isArray(apiContract.endpoints)
      ? apiContract.endpoints.map((ep) => ({
          ...ep,
          auth: ep.auth || apiContract.authScheme || 'bearer'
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
    brief: {
      vision: brief.vision || brief.problem || '',
      targetUsers: brief.targetUsers || '',
      coreValue: brief.coreValue || brief.valueProposition || '',
      constraints: Array.isArray(brief.constraints)
        ? brief.constraints
        : Array.isArray(brief.nonGoals)
          ? brief.nonGoals
          : Array.isArray(brief.coreGoals)
            ? brief.coreGoals
            : [],
      successMetrics: Array.isArray(brief.successMetrics) ? brief.successMetrics : [],
      coreGoals: Array.isArray(brief.coreGoals) ? brief.coreGoals : [],
      nonGoals: Array.isArray(brief.nonGoals) ? brief.nonGoals : [],
      problem: brief.problem || '',
      valueProposition: brief.valueProposition || ''
    },
    screens: adaptedScreens,
    requirements: adaptedRequirements,
    architecture: {
      nodes: (Array.isArray(architecture.nodes) ? architecture.nodes : []).map((node) => ({
        ...node,
        type: node.type || node.layer || 'service',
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
      fields: Array.isArray(model.fields)
        ? model.fields.map((field) =>
            typeof field === 'string'
              ? field
              : field?.name
                ? `${field.name}${field.type ? `: ${field.type}` : ''}`
                : String(field)
          )
        : [],
      relations: Array.isArray(model.relations)
        ? model.relations.map((rel) =>
            typeof rel === 'string'
              ? rel
              : rel?.to || rel?.name
                ? `${rel.type || 'rel'} → ${rel.to || rel.name}`
                : String(rel)
          )
        : []
    })),
    apis,
    apiContract,
    tasks: adaptedTasks,
    goToMarket: adaptGoToMarket(example.goToMarket)
  };
}
