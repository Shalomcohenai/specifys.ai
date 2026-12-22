/**
 * Spec V2 AI — optional on-demand Go-To-Market add-on (fast model).
 * Never invoked by core-generator.js — Wave 2 / callers opt in explicitly.
 */

'use strict';

const {
  createStructuredResponse,
  resolveSpecV2FastModel,
  SPEC_V2_FAST_MODEL
} = require('./responses-client');

const GTM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'positioning',
    'icp',
    'competitorWedges',
    'messagingAngles',
    'launchChannels',
    'geoSeoPlan'
  ],
  properties: {
    positioning: { type: ['string', 'null'] },
    icp: { type: ['string', 'null'] },
    competitorWedges: {
      type: 'array',
      items: { type: 'string' }
    },
    messagingAngles: {
      type: 'array',
      items: { type: 'string' }
    },
    launchChannels: {
      type: 'array',
      items: { type: 'string' }
    },
    geoSeoPlan: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['primaryKeywords', 'geoTargets', 'contentPillars'],
      properties: {
        primaryKeywords: { type: 'array', items: { type: 'string' } },
        geoTargets: { type: 'array', items: { type: 'string' } },
        contentPillars: { type: 'array', items: { type: 'string' } }
      }
    }
  }
};

/**
 * @param {object} specV2
 * @returns {string}
 */
function extractProductLabel(specV2) {
  const brief = specV2 && specV2.brief;
  if (brief && brief.title) return String(brief.title);
  if (brief && brief.summary) return String(brief.summary).slice(0, 80);
  return 'the product';
}

/**
 * Deterministic GTM fallback respecting includeMarket / includeSeoGeo flags.
 * @param {object} opts
 * @returns {object}
 */
function buildHeuristicGtm(opts = {}) {
  const includeMarket = opts.includeMarket !== false;
  const includeSeoGeo = opts.includeSeoGeo !== false;
  const label = extractProductLabel(opts.specV2);

  if (!includeMarket && !includeSeoGeo) {
    return {
      positioning: null,
      icp: null,
      competitorWedges: [],
      messagingAngles: [],
      launchChannels: [],
      geoSeoPlan: null
    };
  }

  const market = includeMarket
    ? {
        positioning: `${label} helps teams ship clearer specs faster with less rework.`,
        icp: 'Early-stage product teams and indie builders who write specs for AI coding agents',
        competitorWedges: [
          'Leaner than enterprise PRD suites',
          'Structured for agent handoff, not slideware',
          'Optional GTM — not forced into every generation'
        ],
        messagingAngles: [
          'Spec once, implement with agents',
          'Cross-linked requirements → screens → APIs → tasks',
          'On-demand GTM when you need launch clarity'
        ],
        launchChannels: ['Product Hunt', 'X / Twitter builders', 'Indie Hackers', 'Dev Discord communities']
      }
    : {
        positioning: null,
        icp: null,
        competitorWedges: [],
        messagingAngles: [],
        launchChannels: []
      };

  const geoSeoPlan = includeSeoGeo
    ? {
        primaryKeywords: [
          `${label} alternative`,
          'AI product specification tool',
          'spec to agent handoff'
        ],
        geoTargets: ['United States', 'United Kingdom', 'English-speaking SaaS hubs'],
        contentPillars: [
          'How to write agent-ready specs',
          'Requirement → task cross-linking patterns',
          'Launch playbooks for MVP builders'
        ]
      }
    : null;

  return { ...market, geoSeoPlan };
}

/**
 * Apply include flags after model/heuristic output.
 * @param {object} data
 * @param {boolean} includeMarket
 * @param {boolean} includeSeoGeo
 * @returns {object}
 */
function applyIncludeFlags(data, includeMarket, includeSeoGeo) {
  const out = {
    positioning: includeMarket ? data.positioning || null : null,
    icp: includeMarket ? data.icp || null : null,
    competitorWedges: includeMarket
      ? Array.isArray(data.competitorWedges)
        ? data.competitorWedges
        : []
      : [],
    messagingAngles: includeMarket
      ? Array.isArray(data.messagingAngles)
        ? data.messagingAngles
        : []
      : [],
    launchChannels: includeMarket
      ? Array.isArray(data.launchChannels)
        ? data.launchChannels
        : []
      : [],
    geoSeoPlan: includeSeoGeo
      ? data.geoSeoPlan && typeof data.geoSeoPlan === 'object'
        ? {
            primaryKeywords: Array.isArray(data.geoSeoPlan.primaryKeywords)
              ? data.geoSeoPlan.primaryKeywords
              : [],
            geoTargets: Array.isArray(data.geoSeoPlan.geoTargets) ? data.geoSeoPlan.geoTargets : [],
            contentPillars: Array.isArray(data.geoSeoPlan.contentPillars)
              ? data.geoSeoPlan.contentPillars
              : []
          }
        : {
            primaryKeywords: [],
            geoTargets: [],
            contentPillars: []
          }
      : null
  };
  return out;
}

/**
 * Generate an optional Go-To-Market add-on for an existing Spec V2.
 *
 * @param {object} opts
 * @param {object} opts.specV2
 * @param {boolean} [opts.includeMarket=true]
 * @param {boolean} [opts.includeSeoGeo=true]
 * @param {object} [opts.client]
 * @param {Function} [opts.responsesCreate]
 * @param {boolean} [opts.offline]
 * @returns {Promise<object>}
 */
async function generateGoToMarketAddon(opts = {}) {
  const includeMarket = opts.includeMarket !== false;
  const includeSeoGeo = opts.includeSeoGeo !== false;
  const model = resolveSpecV2FastModel(opts.model);
  const specV2 = opts.specV2 || {};

  if (!includeMarket && !includeSeoGeo) {
    return {
      ...buildHeuristicGtm({ specV2, includeMarket: false, includeSeoGeo: false }),
      mode: 'fallback',
      source: 'heuristic',
      model,
      skipped: true
    };
  }

  const payload = {
    brief: specV2.brief || null,
    requirementTitles: Array.isArray(specV2.requirements)
      ? specV2.requirements.map((r) => r.title).filter(Boolean).slice(0, 12)
      : [],
    includeMarket,
    includeSeoGeo
  };

  const result = await createStructuredResponse({
    client: opts.client,
    responsesCreate: opts.responsesCreate,
    offline: opts.offline,
    model,
    schemaName: 'spec_v2_gtm_addon',
    schema: GTM_SCHEMA,
    strict: true,
    instructions:
      'Produce a concise, actionable Go-To-Market add-on. ' +
      'If includeMarket is false, set positioning/icp to null and empty the market arrays. ' +
      'If includeSeoGeo is false, set geoSeoPlan to null. Keep copy short and practical.',
    input: JSON.stringify(payload),
    fallback: () => buildHeuristicGtm({ specV2, includeMarket, includeSeoGeo })
  });

  const gtm = applyIncludeFlags(result.data, includeMarket, includeSeoGeo);
  gtm.mode = result.mode;
  gtm.source = result.source;
  gtm.model = result.model || model;

  return gtm;
}

module.exports = {
  generateGoToMarketAddon,
  buildHeuristicGtm,
  applyIncludeFlags,
  GTM_SCHEMA,
  SPEC_V2_FAST_MODEL
};
