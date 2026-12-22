/**
 * Spec V2 AI — on-demand REQ-linked wireframe synthesizer (fast model).
 * Outputs structured component trees only — never raw HTML mockups.
 */

'use strict';

const {
  createStructuredResponse,
  resolveSpecV2FastModel,
  SPEC_V2_FAST_MODEL
} = require('./responses-client');

const WIREFRAME_SCHEMA = {
  type: 'object',
  additionalProperties: false,
    required: [
    'screenId',
    'layout',
    'viewport',
    'components',
    'states',
    'linkedRequirementIds'
  ],
  properties: {
    screenId: { type: 'string' },
    layout: { type: 'string' },
    viewport: { type: 'string' },
    components: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'type', 'label', 'requirementIds', 'propsJson', 'children', 'interactiveAction'],
        properties: {
          id: { type: 'string' },
          type: { type: 'string' },
          label: { type: 'string' },
          propsJson: { type: 'string' },
          children: {
            type: 'array',
            items: { type: 'string' }
          },
          requirementIds: { type: 'array', items: { type: 'string' } },
          interactiveAction: { type: 'string' }
        }
      }
    },
    states: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'description', 'visibleComponentIds'],
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          visibleComponentIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    linkedRequirementIds: { type: 'array', items: { type: 'string' } }
  }
};

const HTML_PATTERN = /<\/?[a-z][\s\S]*>/i;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function looksLikeHtml(value) {
  if (typeof value !== 'string') return false;
  return HTML_PATTERN.test(value);
}

/**
 * Strip / sanitize any raw HTML strings from a wireframe tree.
 * @param {object} wireframe
 * @returns {object}
 */
function sanitizeWireframe(wireframe) {
  const out = wireframe && typeof wireframe === 'object' ? { ...wireframe } : {};
  if (looksLikeHtml(out.layout)) {
    out.layout = 'single-column';
  }
  out.components = Array.isArray(out.components)
    ? out.components
        .filter((c) => c && typeof c === 'object' && !looksLikeHtml(c.type) && !looksLikeHtml(c.label))
        .map((c) => {
          const clean = {
            id: String(c.id || `cmp-${Math.random().toString(36).slice(2, 7)}`),
            type: String(c.type || 'box').replace(/<[^>]+>/g, '').slice(0, 64),
            label: String(c.label || 'Component').replace(/<[^>]+>/g, '').slice(0, 120),
            requirementIds: Array.isArray(c.requirementIds) ? [...c.requirementIds] : []
          };
          let props = null;
          if (c.props && typeof c.props === 'object' && !Array.isArray(c.props)) {
            props = c.props;
          } else if (typeof c.propsJson === 'string' && c.propsJson.trim()) {
            try {
              const parsed = JSON.parse(c.propsJson);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) props = parsed;
            } catch (_) {
              props = null;
            }
          }
          if (props) {
            const safe = {};
            for (const [k, v] of Object.entries(props)) {
              if (typeof v === 'string' && looksLikeHtml(v)) continue;
              safe[k] = v;
            }
            clean.props = safe;
          }
          if (Array.isArray(c.children)) {
            clean.children = c.children
              .filter((x) => typeof x === 'string' && !looksLikeHtml(x))
              .map((x) => String(x));
          }
          if (typeof c.interactiveAction === 'string' && !looksLikeHtml(c.interactiveAction)) {
            clean.interactiveAction = c.interactiveAction;
          }
          return clean;
        })
    : [];

  out.states = Array.isArray(out.states)
    ? out.states
        .filter((s) => s && typeof s === 'object' && !looksLikeHtml(s.name))
        .map((s) => ({
          name: String(s.name || 'default').replace(/<[^>]+>/g, ''),
          description: String(s.description || '').replace(/<[^>]+>/g, ''),
          visibleComponentIds: Array.isArray(s.visibleComponentIds)
            ? s.visibleComponentIds.filter((id) => typeof id === 'string' && !looksLikeHtml(id))
            : []
        }))
    : [];

  return out;
}

/**
 * Filter requirement ids to those present in the provided requirements list.
 * @param {string[]} ids
 * @param {Set<string>} allowed
 * @returns {string[]}
 */
function filterReqIds(ids, allowed) {
  if (!Array.isArray(ids)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of ids) {
    const m = String(raw || '')
      .trim()
      .match(/^REQ[\s_\-]*0*(\d+)$/i);
    if (!m) continue;
    const canonical = `REQ-${String(parseInt(m[1], 10)).padStart(3, '0')}`;
    if (!allowed.has(canonical) || seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
  }
  return out;
}

/**
 * Deterministic heuristic wireframe for offline mode.
 * @param {object} opts
 * @returns {object}
 */
function buildHeuristicWireframe(opts) {
  const screen = opts.screen || {};
  const requirements = Array.isArray(opts.requirements) ? opts.requirements : [];
  const allowed = new Set(requirements.map((r) => r && r.id).filter(Boolean));
  const existing = opts.existingWireframe && typeof opts.existingWireframe === 'object'
    ? opts.existingWireframe
    : null;

  const linked =
    filterReqIds(screen.requirementIds || [], allowed).length > 0
      ? filterReqIds(screen.requirementIds || [], allowed)
      : requirements.slice(0, 1).map((r) => r.id);

  const baseComponents =
    existing && Array.isArray(existing.components) && existing.components.length
      ? existing.components
      : [
          {
            id: 'cmp-header',
            type: 'header',
            label: screen.name || 'Screen',
            requirementIds: linked.slice(0, 1),
            interactiveAction: null
          },
          {
            id: 'cmp-body',
            type: 'section',
            label: screen.purpose || 'Main content',
            requirementIds: linked,
            children: ['cmp-primary-action']
          },
          {
            id: 'cmp-primary-action',
            type: 'button',
            label: 'Primary action',
            requirementIds: linked.slice(0, 1),
            interactiveAction: 'navigate-next'
          }
        ];

  const components = baseComponents.map((c, i) => ({
    id: String(c.id || `cmp-${i + 1}`),
    type: String(c.type || 'box'),
    label: String(c.label || `Component ${i + 1}`),
    requirementIds: filterReqIds(c.requirementIds || linked, allowed),
    ...(c.props ? { props: c.props } : {}),
    ...(Array.isArray(c.children) ? { children: c.children } : {}),
    ...(c.interactiveAction ? { interactiveAction: String(c.interactiveAction) } : {})
  }));

  const componentIds = components.map((c) => c.id);

  return sanitizeWireframe({
    screenId: screen.id || 'SCR-001',
    layout: (existing && existing.layout) || 'single-column',
    viewport: (existing && existing.viewport) || 'desktop',
    components,
    states: [
      {
        name: 'default',
        description: 'Happy path',
        visibleComponentIds: componentIds
      },
      {
        name: 'loading',
        description: 'Awaiting data',
        visibleComponentIds: componentIds.filter((id) => id.includes('header')).concat(['cmp-header']).slice(0, 1)
      },
      {
        name: 'empty',
        description: 'No data yet',
        visibleComponentIds: componentIds.slice(0, 2)
      },
      {
        name: 'error',
        description: 'Recoverable error',
        visibleComponentIds: componentIds.slice(0, 1)
      }
    ],
    linkedRequirementIds: linked
  });
}

/**
 * Generate or update a structured wireframe for a single screen.
 *
 * @param {object} opts
 * @param {object} opts.screen
 * @param {object[]} opts.requirements
 * @param {object} [opts.brief]
 * @param {string} [opts.instructions]
 * @param {object} [opts.existingWireframe]
 * @param {object} [opts.client]
 * @param {Function} [opts.responsesCreate]
 * @param {boolean} [opts.offline]
 * @returns {Promise<object>}
 */
async function generateScreenWireframe(opts = {}) {
  const model = resolveSpecV2FastModel(opts.model);
  const requirements = Array.isArray(opts.requirements) ? opts.requirements : [];
  const allowed = new Set(requirements.map((r) => r && r.id).filter(Boolean));
  const screen = opts.screen || {};

  const payload = {
    screen,
    brief: opts.brief || null,
    requirements: requirements.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      priority: r.priority
    })),
    instructions: opts.instructions || null,
    existingWireframe: opts.existingWireframe || null
  };

  const result = await createStructuredResponse({
    client: opts.client,
    responsesCreate: opts.responsesCreate,
    offline: opts.offline,
    model,
    schemaName: 'spec_v2_screen_wireframe',
    schema: WIREFRAME_SCHEMA,
    strict: true,
    instructions:
      'Produce a structured wireframe component tree for the screen. ' +
      'NEVER return raw HTML, JSX, or markup strings — only typed components with id/type/label. ' +
      'requirementIds on components MUST be subset of provided REQ-### ids. ' +
      'Include named states with visibleComponentIds.',
    input: JSON.stringify(payload),
    fallback: () => buildHeuristicWireframe(opts)
  });

  let wireframe = sanitizeWireframe({
    screenId: result.data.screenId || screen.id || 'SCR-001',
    layout: result.data.layout || 'single-column',
    viewport: result.data.viewport || 'desktop',
    components: result.data.components || [],
    states: result.data.states || [],
    linkedRequirementIds: result.data.linkedRequirementIds || screen.requirementIds || []
  });

  // Enforce REQ id allow-list (no hallucinated IDs)
  wireframe.linkedRequirementIds = filterReqIds(wireframe.linkedRequirementIds, allowed);
  wireframe.components = wireframe.components.map((c) => ({
    ...c,
    requirementIds: filterReqIds(c.requirementIds, allowed)
  }));

  if (wireframe.linkedRequirementIds.length === 0 && allowed.size > 0) {
    const fromScreen = filterReqIds(screen.requirementIds || [], allowed);
    wireframe.linkedRequirementIds =
      fromScreen.length > 0 ? fromScreen : [requirements[0].id];
  }

  wireframe.mode = result.mode;
  wireframe.source = result.source;
  wireframe.model = result.model || model;

  return wireframe;
}

module.exports = {
  generateScreenWireframe,
  sanitizeWireframe,
  looksLikeHtml,
  filterReqIds,
  WIREFRAME_SCHEMA,
  SPEC_V2_FAST_MODEL
};
