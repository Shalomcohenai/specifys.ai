'use strict';

/**
 * Deterministic, non-destructive 1-click converter:
 *   legacy 7-section Firestore spec → canonical specV2 document.
 *
 * Never mutates the input legacy object. Output always passes validateSpecV2
 * (empty arrays / placeholders when sections are missing).
 *
 * Legacy section shapes come from backend/schemas/spec-schemas.js
 * (overview, technical, market, design, architecture, visibility, prompts).
 * Sections may be JSON strings or already-parsed objects.
 */

const {
  SCHEMA_VERSION,
  DEFAULT_VIEW,
  createEmptySpecV2,
  validateSpecV2,
  padId,
  nowIso
} = require('./schema');

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Parse a section that may be a JSON string, a payload envelope `{ overview: {...} }`,
 * or the bare section object.
 * @param {unknown} value
 * @param {string} [rootKey] e.g. 'overview' | 'technical' | 'market' | ...
 * @returns {object|null}
 */
function parseSection(value, rootKey) {
  if (value == null || value === '') return null;

  let parsed = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Non-JSON string (e.g. architecture markdown) — return sentinel.
      return { __rawMarkdown: trimmed };
    }
  }

  if (!isPlainObject(parsed)) return null;

  if (rootKey && isPlainObject(parsed[rootKey])) {
    return parsed[rootKey];
  }
  return parsed;
}

function slugifyRoute(name, index) {
  const base = asText(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `/${base || `screen-${index + 1}`}`;
}

function extractBrief(overview, legacySpec) {
  const successMetrics = [];
  if (overview?.successMetrics) {
    if (asText(overview.successMetrics.northStar)) {
      successMetrics.push(asText(overview.successMetrics.northStar));
    }
    if (Array.isArray(overview.successMetrics.leading)) {
      for (const m of overview.successMetrics.leading) {
        const t = asText(m);
        if (t) successMetrics.push(t);
      }
    }
  }

  const constraints = [];
  if (Array.isArray(overview?.nonGoals)) {
    for (const g of overview.nonGoals) {
      const t = asText(g);
      if (t) constraints.push(t);
    }
  }

  let targetUsers = '';
  if (overview?.targetAudience) {
    const ta = overview.targetAudience;
    const parts = [
      asText(ta.sector),
      asText(ta.ageRange),
      Array.isArray(ta.interests) ? ta.interests.map(asText).filter(Boolean).join(', ') : '',
      Array.isArray(ta.needs) ? ta.needs.map(asText).filter(Boolean).join(', ') : ''
    ].filter(Boolean);
    targetUsers = parts.join(' · ');
  }

  return {
    vision:
      asText(overview?.ideaSummary) ||
      asText(overview?.shortTitle) ||
      asText(legacySpec?.title) ||
      '',
    targetUsers,
    problem: asText(overview?.problemStatement),
    coreValue: asText(overview?.valueProposition),
    successMetrics,
    constraints
  };
}

function extractRequirements(overview) {
  const requirements = [];
  let n = 1;

  if (Array.isArray(overview?.epics)) {
    for (const epic of overview.epics) {
      if (!epic) continue;
      const stories = Array.isArray(epic.stories) ? epic.stories : [];
      if (stories.length) {
        for (const story of stories) {
          if (!story) continue;
          const title = asText(story.title) || `Requirement ${n}`;
          const userStory = asText(story.description) || title;
          const acceptanceCriteria = Array.isArray(story.acceptanceCriteria)
            ? story.acceptanceCriteria.map(asText).filter(Boolean)
            : [];
          requirements.push({
            id: padId('REQ', n++),
            title,
            userStory,
            acceptanceCriteria,
            priority: 'medium',
            status: 'draft',
            linkedScreenIds: [],
            linkedApiIds: [],
            linkedTaskIds: []
          });
        }
      } else {
        const title = asText(epic.name) || asText(epic.title) || `Epic ${n}`;
        requirements.push({
          id: padId('REQ', n++),
          title,
          userStory: asText(epic.description) || title,
          acceptanceCriteria: [],
          priority: 'medium',
          status: 'draft',
          linkedScreenIds: [],
          linkedApiIds: [],
          linkedTaskIds: []
        });
      }
    }
  }

  if (!requirements.length && Array.isArray(overview?.coreFeaturesOverview)) {
    for (const feature of overview.coreFeaturesOverview) {
      const title = asText(feature);
      if (!title) continue;
      requirements.push({
        id: padId('REQ', n++),
        title,
        userStory: `As a user, I want ${title}`,
        acceptanceCriteria: [`Feature is implemented and verified: ${title}`],
        priority: 'medium',
        status: 'draft',
        linkedScreenIds: [],
        linkedApiIds: [],
        linkedTaskIds: []
      });
    }
  }

  return requirements;
}

function extractScreens(overview, design, requirements) {
  const screens = [];
  const overviewScreens = overview?.screenDescriptions?.screens;
  const designLayouts = Array.isArray(design?.screenLayouts) ? design.screenLayouts : [];
  const layoutByName = new Map();
  for (const layout of designLayouts) {
    const name = asText(layout?.screenName);
    if (name) layoutByName.set(name.toLowerCase(), layout);
  }

  const sourceScreens = Array.isArray(overviewScreens) ? overviewScreens : [];
  sourceScreens.forEach((screen, index) => {
    const name = asText(screen?.name) || `Screen ${index + 1}`;
    const layoutMatch = layoutByName.get(name.toLowerCase());
    const components = Array.isArray(screen?.uiComponents)
      ? screen.uiComponents.map((c) => ({ type: 'component', name: asText(c) })).filter((c) => c.name)
      : [];

    const states = [];
    if (asText(screen?.emptyState) || asText(layoutMatch?.empty)) {
      states.push({ name: 'empty', description: asText(screen?.emptyState) || asText(layoutMatch?.empty) });
    }
    if (asText(screen?.errorState) || asText(layoutMatch?.error)) {
      states.push({ name: 'error', description: asText(screen?.errorState) || asText(layoutMatch?.error) });
    }
    if (asText(layoutMatch?.loading)) {
      states.push({ name: 'loading', description: asText(layoutMatch.loading) });
    }
    if (asText(layoutMatch?.success)) {
      states.push({ name: 'success', description: asText(layoutMatch.success) });
    }
    if (Array.isArray(screen?.edgeCases)) {
      for (const edge of screen.edgeCases) {
        const t = asText(edge);
        if (t) states.push({ name: 'edge', description: t });
      }
    }

    // Round-robin link to a requirement when available (deterministic cross-ref).
    const linkedReqIds =
      requirements.length > 0 ? [requirements[index % requirements.length].id] : [];

    screens.push({
      id: padId('SCR', index + 1),
      name,
      route: slugifyRoute(name, index),
      purpose: asText(screen?.description) || `Screen: ${name}`,
      userFlowNextIds: [],
      linkedReqIds,
      wireframe: {
        layout: asText(layoutMatch?.layout) || 'stacked',
        components,
        states
      }
    });
  });

  // Wire sequential user flow for deterministic navigation.
  for (let i = 0; i < screens.length - 1; i++) {
    screens[i].userFlowNextIds = [screens[i + 1].id];
  }

  // Back-link screens onto requirements.
  for (const req of requirements) {
    req.linkedScreenIds = screens
      .filter((s) => s.linkedReqIds.includes(req.id))
      .map((s) => s.id);
  }

  return screens;
}

function extractArchitecture(technical, architectureSection) {
  const nodes = [];
  const edges = [];
  const dataModels = [];
  const nodeIds = new Set();

  function addNode(id, label, type) {
    if (!id || nodeIds.has(id)) return;
    nodeIds.add(id);
    nodes.push({ id, label: label || id, type: type || 'component' });
  }

  const stack = technical?.techStack;
  if (stack && isPlainObject(stack)) {
    for (const [key, value] of Object.entries(stack)) {
      const label = asText(value);
      if (!label) continue;
      const id = `tech-${key}`;
      addNode(id, `${key}: ${label}`, 'tech');
    }
    const keys = Object.keys(stack).filter((k) => asText(stack[k]));
    for (let i = 0; i < keys.length - 1; i++) {
      edges.push({
        from: `tech-${keys[i]}`,
        to: `tech-${keys[i + 1]}`,
        label: 'uses'
      });
    }
  }

  // Architecture mermaid / narrative → lightweight context node when present.
  const archMarkdown =
    (architectureSection && architectureSection.__rawMarkdown) ||
    asText(architectureSection?.executiveSummary) ||
    asText(architectureSection?.logicalSystemArchitecture?.narrative);
  if (archMarkdown) {
    addNode('arch-context', 'System architecture', 'architecture');
  }

  const tables =
    technical?.databaseSchema?.tablesSupplement ||
    technical?.databaseSchema?.tables ||
    [];
  if (Array.isArray(tables)) {
    tables.forEach((table, index) => {
      const name = asText(table?.name) || `Table ${index + 1}`;
      const fields = Array.isArray(table?.fields)
        ? table.fields.map((f) => ({
            name: asText(f?.name),
            type: asText(f?.type) || 'string',
            required: Boolean(f?.required),
            description: asText(f?.description) || asText(f?.constraints)
          })).filter((f) => f.name)
        : [];
      const relations = [];
      const relText = asText(table?.relationships);
      if (relText) relations.push({ description: relText });

      dataModels.push({ name, fields, relations });
      addNode(`model-${name}`, name, 'dataModel');
    });
  }

  return { nodes, edges, dataModels };
}

function extractApiContract(technical, requirements) {
  const endpoints = [];
  const list =
    (technical?.apiDesign && technical.apiDesign.endpoints) ||
    technical?.apiEndpoints ||
    [];

  if (!Array.isArray(list)) return { endpoints };

  list.forEach((ep, index) => {
    const method = asText(ep?.method) || 'GET';
    const path = asText(ep?.path) || asText(ep?.url) || `/api/resource-${index + 1}`;
    const linkedReqIds =
      requirements.length > 0 ? [requirements[index % requirements.length].id] : [];

    let requestSchema = null;
    let responseSchema = null;
    if (asText(ep?.requestBody)) {
      requestSchema = { description: asText(ep.requestBody) };
    }
    if (asText(ep?.responseBody)) {
      responseSchema = { description: asText(ep.responseBody) };
    }

    endpoints.push({
      id: padId('API', index + 1),
      method: method.toUpperCase(),
      path,
      auth: asText(ep?.authScope) || asText(ep?.auth) || 'required',
      requestSchema,
      responseSchema,
      linkedReqIds
    });
  });

  // Back-link APIs onto requirements.
  for (const req of requirements) {
    req.linkedApiIds = endpoints
      .filter((e) => e.linkedReqIds.includes(req.id))
      .map((e) => e.id);
  }

  return { endpoints };
}

function extractTasks(requirements, screens, apiContract) {
  const tasks = [];
  const endpoints = apiContract?.endpoints || [];

  if (requirements.length) {
    requirements.forEach((req, index) => {
      const linkedScreenIds = Array.isArray(req.linkedScreenIds) ? req.linkedScreenIds.slice() : [];
      const linkedApiIds = Array.isArray(req.linkedApiIds) ? req.linkedApiIds.slice() : [];
      const task = {
        id: padId('TASK', index + 1),
        title: req.title,
        description: req.userStory || req.title,
        status: 'todo',
        linkedReqIds: [req.id],
        linkedScreenIds,
        linkedApiIds,
        agentBriefSeed: [
          `Implement ${req.id}: ${req.title}`,
          req.acceptanceCriteria?.length
            ? `Acceptance: ${req.acceptanceCriteria.join('; ')}`
            : null
        ]
          .filter(Boolean)
          .join('\n')
      };
      tasks.push(task);
      req.linkedTaskIds = [task.id];
    });
    return tasks;
  }

  // Fallback: one task per screen, or a bootstrap task.
  if (screens.length) {
    screens.forEach((screen, index) => {
      tasks.push({
        id: padId('TASK', index + 1),
        title: `Build ${screen.name}`,
        description: screen.purpose || `Implement ${screen.name}`,
        status: 'todo',
        linkedReqIds: screen.linkedReqIds.slice(),
        linkedScreenIds: [screen.id],
        linkedApiIds: [],
        agentBriefSeed: `Implement screen ${screen.id} (${screen.name}) at ${screen.route}`
      });
    });
    return tasks;
  }

  if (endpoints.length) {
    endpoints.forEach((ep, index) => {
      tasks.push({
        id: padId('TASK', index + 1),
        title: `Implement ${ep.method} ${ep.path}`,
        description: `Build API endpoint ${ep.id}`,
        status: 'todo',
        linkedReqIds: ep.linkedReqIds.slice(),
        linkedScreenIds: [],
        linkedApiIds: [ep.id],
        agentBriefSeed: `Implement ${ep.id}: ${ep.method} ${ep.path}`
      });
    });
    return tasks;
  }

  tasks.push({
    id: padId('TASK', 1),
    title: 'Bootstrap project from upgraded spec',
    description: 'Scaffold and implement the core product described in this specV2 document.',
    status: 'todo',
    linkedReqIds: [],
    linkedScreenIds: [],
    linkedApiIds: [],
    agentBriefSeed: 'Bootstrap the project from the upgraded specV2 brief and architecture.'
  });

  return tasks;
}

function extractGoToMarket(market, visibility) {
  const hasMarket = market && isPlainObject(market) && Object.keys(market).length > 0;
  const hasVisibility =
    visibility && isPlainObject(visibility) && !visibility.__rawMarkdown && Object.keys(visibility).length > 0;

  if (!hasMarket && !hasVisibility) return null;

  const goToMarket = { generatedAt: nowIso() };
  if (hasMarket) goToMarket.market = structuredClone(market);
  if (hasVisibility) goToMarket.seoGeo = structuredClone(visibility);
  return goToMarket;
}

/**
 * Convert a legacy Firestore spec document into a valid specV2 document.
 * Pure / deterministic / non-destructive (does not mutate `legacySpec`).
 *
 * @param {object} legacySpec
 * @returns {object} specV2 document that passes validateSpecV2
 */
function upgradeLegacySpecToV2(legacySpec) {
  const raw = legacySpec && typeof legacySpec === 'object' ? legacySpec : {};

  const overview = parseSection(raw.overview, 'overview') || {};
  const technical = parseSection(raw.technical, 'technical') || {};
  const market = parseSection(raw.market, 'market');
  const design = parseSection(raw.design, 'design') || {};
  const architectureSection = parseSection(raw.architecture, 'architecture');
  const visibility = parseSection(raw.visibility, 'visibility');
  // prompts intentionally unused in core entities (kept on legacy doc).

  const brief = extractBrief(overview.__rawMarkdown ? {} : overview, raw);
  const requirements = extractRequirements(overview.__rawMarkdown ? {} : overview);
  const screens = extractScreens(
    overview.__rawMarkdown ? {} : overview,
    design.__rawMarkdown ? {} : design,
    requirements
  );
  const architecture = extractArchitecture(
    technical.__rawMarkdown ? {} : technical,
    architectureSection
  );
  const apiContract = extractApiContract(
    technical.__rawMarkdown ? {} : technical,
    requirements
  );
  const tasks = extractTasks(requirements, screens, apiContract);
  const goToMarket = extractGoToMarket(
    market && !market.__rawMarkdown ? market : null,
    visibility && !visibility.__rawMarkdown ? visibility : null
  );

  const ts = nowIso();
  const doc = createEmptySpecV2({
    schemaVersion: SCHEMA_VERSION,
    version: 1,
    defaultView: DEFAULT_VIEW,
    createdAt: asText(raw.createdAt) || ts,
    updatedAt: ts,
    brief,
    requirements,
    screens,
    architecture,
    apiContract,
    tasks,
    goToMarket,
    // Helpful provenance (ignored by validator as long as core fields are valid).
    upgradedFrom: {
      legacyTitle: asText(raw.title) || null,
      legacySpecId: asText(raw.id) || null,
      upgradedAt: ts
    }
  });

  // Strip unknown top-level keys that could confuse strict consumers later —
  // keep upgradedFrom only if validation still passes (validator ignores extras).
  const result = validateSpecV2(doc);
  if (!result.valid) {
    // Guaranteed recovery: return a minimal valid shell with whatever we can keep.
    const fallback = createEmptySpecV2({
      brief,
      goToMarket,
      createdAt: doc.createdAt,
      updatedAt: ts
    });
    const recheck = validateSpecV2(fallback);
    if (!recheck.valid) {
      throw new Error(
        `upgradeLegacySpecToV2 failed to produce a valid document: ${JSON.stringify(recheck.errors)}`
      );
    }
    return fallback;
  }

  return doc;
}

module.exports = {
  upgradeLegacySpecToV2,
  parseSection,
  extractBrief,
  extractRequirements,
  extractScreens,
  extractArchitecture,
  extractApiContract,
  extractTasks,
  extractGoToMarket
};
