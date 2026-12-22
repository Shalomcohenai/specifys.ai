'use strict';

/**
 * Adapt Spec V2 AI pipeline output into a document that passes validateSpecV2.
 *
 * The AI modules (core-generator / cross-link-normalizer) use a slightly richer
 * graph shape (requirementIds, brief.title/summary, agentBriefSeed object, …).
 * Persistence requires the canonical S4-A schema fields.
 */

const {
  SCHEMA_VERSION,
  DEFAULT_VIEW,
  REQUIREMENT_STATUSES,
  TASK_STATUSES,
  nowIso,
  validateSpecV2,
  createEmptySpecV2
} = require('./schema');

function asString(value, fallback = '') {
  if (value == null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((v) => asString(v)).filter(Boolean).join(', ');
  return fallback;
}

function asStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((v) => asString(v)).filter((s) => s.length > 0);
}

function parseJsonObject(value) {
  if (value == null) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      return { raw: trimmed };
    }
  }
  return null;
}

function mapPriority(raw) {
  const p = asString(raw).toLowerCase();
  if (!p) return 'medium';
  if (p === 'must' || p === 'p0' || p === 'critical') return 'high';
  if (p === 'should' || p === 'p1') return 'medium';
  if (p === 'could' || p === 'p2' || p === 'nice') return 'low';
  return asString(raw, 'medium');
}

function mapRequirementStatus(raw) {
  const s = asString(raw).toLowerCase().replace(/-/g, '_');
  if (REQUIREMENT_STATUSES.includes(s)) return s;
  return 'draft';
}

function mapTaskStatus(raw) {
  let s = asString(raw).toLowerCase().replace(/-/g, '_');
  if (s === 'inprogress') s = 'in_progress';
  if (TASK_STATUSES.includes(s)) return s;
  return 'todo';
}

function stringifyAgentBrief(seed) {
  if (seed == null) return '';
  if (typeof seed === 'string') return seed;
  try {
    return JSON.stringify(seed);
  } catch {
    return asString(seed);
  }
}

function canonicalizeBrief(brief) {
  const b = brief && typeof brief === 'object' ? brief : {};
  return {
    vision: asString(b.vision || b.summary || b.title),
    targetUsers: Array.isArray(b.targetUsers)
      ? b.targetUsers.map((t) => asString(t)).filter(Boolean).join(', ')
      : asString(b.targetUsers),
    problem: asString(b.problem),
    coreValue: asString(
      b.coreValue ||
        (Array.isArray(b.goals) && b.goals[0]) ||
        b.title ||
        b.summary
    ),
    successMetrics: asStringArray(b.successMetrics),
    constraints: asStringArray(
      b.constraints != null ? b.constraints : b.nonGoals
    )
  };
}

function canonicalizeRequirement(req, index = 0) {
  const r = req && typeof req === 'object' ? req : {};
  const id =
    typeof r.id === 'string' && /^REQ-\d{3,}$/.test(r.id)
      ? r.id
      : `REQ-${String(index + 1).padStart(3, '0')}`;
  return {
    id,
    title: asString(r.title) || `Requirement ${id}`,
    userStory: asString(r.userStory || r.description),
    acceptanceCriteria: asStringArray(r.acceptanceCriteria),
    priority: mapPriority(r.priority),
    status: mapRequirementStatus(r.status),
    linkedScreenIds: asStringArray(r.linkedScreenIds),
    linkedApiIds: asStringArray(r.linkedApiIds),
    linkedTaskIds: asStringArray(r.linkedTaskIds)
  };
}

function canonicalizeWireframe(wireframe) {
  const w = wireframe && typeof wireframe === 'object' ? { ...wireframe } : {};
  const components = Array.isArray(w.components)
    ? w.components.map((c) => (c && typeof c === 'object' ? { ...c } : c))
    : [];
  let states = Array.isArray(w.states) ? [...w.states] : ['default'];
  if (states.length === 0) states = ['default'];
  return {
    ...w,
    layout: asString(w.layout) || 'single-column',
    components,
    states
  };
}

function canonicalizeScreen(screen, index = 0) {
  const s = screen && typeof screen === 'object' ? screen : {};
  const id =
    typeof s.id === 'string' && /^SCR-\d{3,}$/.test(s.id)
      ? s.id
      : `SCR-${String(index + 1).padStart(3, '0')}`;
  const linkedReqIds = asStringArray(
    s.linkedReqIds != null ? s.linkedReqIds : s.requirementIds
  );
  return {
    id,
    name: asString(s.name) || `Screen ${id}`,
    route: asString(s.route),
    purpose: asString(s.purpose),
    userFlowNextIds: asStringArray(s.userFlowNextIds),
    linkedReqIds,
    wireframe: canonicalizeWireframe(s.wireframe)
  };
}

function canonicalizeEndpoint(ep, index = 0) {
  const e = ep && typeof ep === 'object' ? ep : {};
  const id =
    typeof e.id === 'string' && /^API-\d{3,}$/.test(e.id)
      ? e.id
      : `API-${String(index + 1).padStart(3, '0')}`;
  return {
    id,
    method: asString(e.method).toUpperCase() || 'GET',
    path: asString(e.path) || `/api/resource-${index + 1}`,
    auth: e.auth !== undefined ? e.auth : asString(e.authStrategy) || 'required',
    requestSchema: parseJsonObject(e.requestSchema),
    responseSchema: parseJsonObject(e.responseSchema),
    linkedReqIds: asStringArray(e.linkedReqIds != null ? e.linkedReqIds : e.requirementIds),
    summary: e.summary != null ? asString(e.summary) : undefined,
    errorCodes: Array.isArray(e.errorCodes) ? e.errorCodes : undefined
  };
}

function canonicalizeTask(task, index = 0) {
  const t = task && typeof task === 'object' ? task : {};
  const id =
    typeof t.id === 'string' && /^TASK-\d{3,}$/.test(t.id)
      ? t.id
      : `TASK-${String(index + 1).padStart(3, '0')}`;
  return {
    id,
    title: asString(t.title) || `Task ${id}`,
    description: asString(t.description),
    status: mapTaskStatus(t.status),
    linkedReqIds: asStringArray(t.linkedReqIds != null ? t.linkedReqIds : t.requirementIds),
    linkedScreenIds: asStringArray(t.linkedScreenIds != null ? t.linkedScreenIds : t.screenIds),
    linkedApiIds: asStringArray(t.linkedApiIds != null ? t.linkedApiIds : t.apiIds),
    agentBriefSeed: stringifyAgentBrief(t.agentBriefSeed),
    phase: t.phase != null ? asString(t.phase) : undefined,
    priority: t.priority != null ? asString(t.priority) : undefined,
    dependsOnTaskIds: Array.isArray(t.dependsOnTaskIds) ? asStringArray(t.dependsOnTaskIds) : undefined,
    acceptanceCriteria: Array.isArray(t.acceptanceCriteria)
      ? asStringArray(t.acceptanceCriteria)
      : undefined
  };
}

function canonicalizeArchitecture(architecture) {
  const a = architecture && typeof architecture === 'object' ? architecture : {};
  return {
    summary: asString(a.summary),
    stack: Array.isArray(a.stack) ? a.stack.slice() : [],
    nodes: Array.isArray(a.nodes)
      ? a.nodes.map((n, i) => {
          const node = n && typeof n === 'object' ? { ...n } : {};
          if (!node.id) node.id = `node-${i + 1}`;
          return node;
        })
      : [],
    edges: Array.isArray(a.edges)
      ? a.edges
          .filter((e) => e && typeof e === 'object')
          .map((e) => ({ ...e, from: asString(e.from), to: asString(e.to) }))
      : [],
    dataModels: Array.isArray(a.dataModels)
      ? a.dataModels
          .filter((m) => m && typeof m === 'object')
          .map((m) => ({
            ...m,
            name: asString(m.name) || 'Model',
            fields: Array.isArray(m.fields) ? m.fields : [],
            relations: Array.isArray(m.relations) ? m.relations : []
          }))
      : []
  };
}

/**
 * @param {object} generated — output of generateSpecV2Core (or similar)
 * @param {{ keepGenerationMeta?: boolean }} [opts]
 * @returns {object} valid specV2 document
 */
function canonicalizeGeneratedSpecV2(generated, opts = {}) {
  const raw = generated && typeof generated === 'object' ? generated : {};
  const ts = nowIso();

  const doc = createEmptySpecV2({
    schemaVersion: SCHEMA_VERSION,
    version: typeof raw.version === 'number' && raw.version >= 1 ? raw.version : 1,
    defaultView: DEFAULT_VIEW,
    createdAt: asString(raw.createdAt) || ts,
    updatedAt: ts,
    brief: canonicalizeBrief(raw.brief),
    requirements: Array.isArray(raw.requirements)
      ? raw.requirements.map((r, i) => canonicalizeRequirement(r, i))
      : [],
    screens: Array.isArray(raw.screens)
      ? raw.screens.map((s, i) => canonicalizeScreen(s, i))
      : [],
    architecture: canonicalizeArchitecture(raw.architecture),
    apiContract: {
      basePath: asString(raw.apiContract?.basePath) || '/api',
      authStrategy: asString(raw.apiContract?.authStrategy) || 'bearer',
      endpoints: Array.isArray(raw.apiContract?.endpoints)
        ? raw.apiContract.endpoints.map((e, i) => canonicalizeEndpoint(e, i))
        : []
    },
    tasks: Array.isArray(raw.tasks) ? raw.tasks.map((t, i) => canonicalizeTask(t, i)) : [],
    goToMarket: raw.goToMarket === undefined ? null : raw.goToMarket
  });

  if (opts.keepGenerationMeta !== false) {
    if (raw.meta) doc.generationMeta = raw.meta;
    if (raw.mode) doc.generationMode = raw.mode;
    if (raw.modelsUsed) doc.modelsUsed = raw.modelsUsed;
    if (raw.stageTimingsMs) doc.stageTimingsMs = raw.stageTimingsMs;
    if (raw.normalizationReport) doc.normalizationReport = raw.normalizationReport;
  }

  const validation = validateSpecV2(doc);
  if (!validation.valid) {
    const err = new Error('Generated spec failed canonical validation');
    err.statusCode = 500;
    err.code = 'INTERNAL_ERROR';
    err.details = { errors: validation.errors };
    throw err;
  }

  return doc;
}

/**
 * Normalize a wireframe payload from generateScreenWireframe for screen.wireframe.
 * @param {object} wireframe
 * @returns {object}
 */
function canonicalizeWireframeForScreen(wireframe) {
  const w = canonicalizeWireframe(wireframe);
  // Drop AI-only bookkeeping from the stored screen.wireframe tree when useful,
  // but keep linkedRequirementIds / viewport as harmless extras.
  return w;
}

/**
 * Shape GTM addon output into specV2.goToMarket.
 * @param {object} gtm
 * @param {{ includeMarket?: boolean, includeSeoGeo?: boolean }} [flags]
 */
function shapeGoToMarketAddon(gtm, flags = {}) {
  const includeMarket = flags.includeMarket !== false;
  const includeSeoGeo = flags.includeSeoGeo !== false;
  const raw = gtm && typeof gtm === 'object' ? gtm : {};
  const generatedAt = nowIso();

  const market = includeMarket
    ? {
        positioning: raw.positioning ?? null,
        icp: raw.icp ?? null,
        competitorWedges: Array.isArray(raw.competitorWedges) ? raw.competitorWedges : [],
        messagingAngles: Array.isArray(raw.messagingAngles) ? raw.messagingAngles : [],
        launchChannels: Array.isArray(raw.launchChannels) ? raw.launchChannels : []
      }
    : undefined;

  const seoGeo = includeSeoGeo
    ? raw.geoSeoPlan && typeof raw.geoSeoPlan === 'object'
      ? { ...raw.geoSeoPlan }
      : { primaryKeywords: [], geoTargets: [], contentPillars: [] }
    : undefined;

  const out = { generatedAt };
  if (market) out.market = market;
  if (seoGeo) out.seoGeo = seoGeo;
  if (raw.mode) out.mode = raw.mode;
  if (raw.source) out.source = raw.source;
  if (raw.model) out.model = raw.model;
  if (raw.skipped) out.skipped = true;
  return out;
}

module.exports = {
  canonicalizeGeneratedSpecV2,
  canonicalizeWireframeForScreen,
  shapeGoToMarketAddon,
  canonicalizeBrief,
  canonicalizeRequirement,
  canonicalizeScreen,
  canonicalizeTask,
  canonicalizeEndpoint,
  canonicalizeArchitecture
};
