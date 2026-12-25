'use strict';

/**
 * Sprint 8 Wave 1 — deterministic Spec 2.0 generator for the wizard.
 * Always returns a complete, rich, non-technical founder Spec 2.0 document.
 * Optional LLM enrichment when OPENAI_API_KEY is present; never throws on LLM failure.
 */

const INTEGRATION_CATALOG = Object.freeze({
  stripe: {
    name: 'Stripe Payments',
    role: 'Accept payments, trials, and subscriptions securely.'
  },
  'google-signin': {
    name: 'Google Sign-In',
    role: 'Let users sign in with their Google account.'
  },
  google: {
    name: 'Google Sign-In',
    role: 'Let users sign in with their Google account.'
  },
  openai: {
    name: 'OpenAI / AI',
    role: 'Power AI features like chat, summaries, or generation.'
  },
  sendgrid: {
    name: 'SendGrid Email',
    role: 'Send transactional and onboarding emails.'
  },
  email: {
    name: 'Email Delivery',
    role: 'Send welcome, reminder, and launch emails.'
  },
  slack: {
    name: 'Slack Alerts',
    role: 'Notify the team when important events happen.'
  },
  whatsapp: {
    name: 'WhatsApp',
    role: 'Reach users with WhatsApp messages and alerts.'
  },
  ga: {
    name: 'Google Analytics',
    role: 'Track product usage and launch funnel metrics.'
  },
  analytics: {
    name: 'Product Analytics',
    role: 'Understand which screens and features drive activation.'
  },
  auth0: {
    name: 'Auth0',
    role: 'Secure sign-in and account management.'
  },
  firebase: {
    name: 'Firebase Auth',
    role: 'Handle sign-in, sessions, and basic user accounts.'
  },
  custom: {
    name: 'Custom Service',
    role: 'Connect a third-party service your product needs.'
  }
});

function nowIso() {
  return new Date().toISOString();
}

function padId(prefix, n) {
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function asStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(typeof item === 'string' ? item : item?.name || item?.label || ''))
    .filter(Boolean);
}

function slugify(value) {
  return cleanString(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'app';
}

function resolveIntegration(raw, index) {
  const key = cleanString(raw).toLowerCase();
  const catalog = INTEGRATION_CATALOG[key] || INTEGRATION_CATALOG[slugify(raw)] || null;
  if (catalog) {
    return {
      id: padId('INT', index + 1),
      service: catalog.name,
      name: catalog.name,
      purpose: catalog.role,
      role: catalog.role,
      presetId: key in INTEGRATION_CATALOG ? key : 'custom'
    };
  }
  const name = cleanString(raw, `Integration ${index + 1}`);
  return {
    id: padId('INT', index + 1),
    service: name,
    name,
    purpose: `Connect ${name} so the product can use it in the core journey.`,
    role: `Connect ${name} so the product can use it in the core journey.`,
    presetId: 'custom'
  };
}

function buildWireframe(screenName, purpose, reqId) {
  return {
    layout: 'app-shell',
    components: [
      {
        id: `${slugify(screenName)}-bar`,
        type: 'app-bar',
        label: screenName,
        requirementIds: reqId ? [reqId] : []
      },
      {
        id: `${slugify(screenName)}-body`,
        type: 'card',
        label: purpose.slice(0, 72),
        requirementIds: reqId ? [reqId] : []
      },
      {
        id: `${slugify(screenName)}-cta`,
        type: 'primary-button',
        label: 'Primary action',
        requirementIds: reqId ? [reqId] : []
      }
    ],
    states: {
      default: { banner: null, rows: 3, cta: 'Continue' },
      loading: { banner: `Loading ${screenName}…`, rows: 0, cta: null },
      empty: { banner: `Nothing on ${screenName} yet — get started.`, rows: 0, cta: 'Get started' },
      error: { banner: `Could not load ${screenName}. Retry.`, rows: 0, cta: 'Retry' }
    }
  };
}

/**
 * Build a complete Spec 2.0 JSON from wizard input (deterministic, no LLM).
 * @param {{
 *   appName: string,
 *   ideaSummary: string,
 *   targetUsers?: string,
 *   mustHaveFeatures?: string[],
 *   selectedIntegrations?: string[],
 *   launchGoal?: string
 * }} input
 */
function buildDeterministicSpecV2(input = {}) {
  const appName = cleanString(input.appName, 'Untitled App');
  const ideaSummary = cleanString(input.ideaSummary, 'A new product idea');
  const targetUsers = cleanString(
    input.targetUsers,
    'Early adopters who feel the pain described in the idea'
  );
  const launchGoal = cleanString(
    input.launchGoal,
    'Ship a usable MVP and get the first 10 real users'
  );
  const features = asStringArray(input.mustHaveFeatures);
  const featureList =
    features.length > 0
      ? features
      : [
          'Core happy-path experience',
          'Account entry and first-run guidance',
          'Simple settings and preferences'
        ];

  const selectedIntegrations = asStringArray(input.selectedIntegrations);
  const integrations =
    selectedIntegrations.length > 0
      ? selectedIntegrations.map((item, i) => resolveIntegration(item, i))
      : [resolveIntegration('email', 0), resolveIntegration('analytics', 1)];

  const oneLiner = `${appName} helps ${targetUsers} ${ideaSummary
    .replace(/^helps?\s+/i, '')
    .slice(0, 140)}`.replace(/\s+/g, ' ')
    .trim();

  const requirements = featureList.map((title, index) => {
    const id = padId('REQ', index + 1);
    const screenId = padId('SCR', Math.min(index + 1, featureList.length + 2));
    const taskId = padId('TASK', index + 1);
    return {
      id,
      title: title.length > 72 ? `${title.slice(0, 69)}…` : title,
      description: `Users can complete: ${title}. This supports the idea: ${ideaSummary.slice(0, 160)}`,
      priority: 'must',
      status: 'approved',
      state: 'ready',
      acceptanceCriteria: [
        `Primary flow for “${title}” works end-to-end`,
        'Empty, loading, and error states are clear',
        'Success is visible without dead ends'
      ],
      screenIds: [screenId],
      apiIds: [],
      taskIds: [taskId],
      notes: `Linked to screen ${screenId} and build task ${taskId}`
    };
  });

  const baseScreens = [
    {
      name: 'Home',
      purpose: `Primary surface where users start with ${appName}`
    },
    {
      name: 'Core Flow',
      purpose: `Complete the main job described in the idea`
    },
    {
      name: 'Onboarding',
      purpose: 'Create or join an account and understand the product in one screen'
    },
    {
      name: 'Settings',
      purpose: 'Adjust basics without leaving the product'
    }
  ];

  // Ensure at least one screen per must-have feature (up to a sensible MVP set).
  const screenDefs = [...baseScreens];
  featureList.slice(0, 4).forEach((feat, i) => {
    if (i < 2) return; // Home + Core Flow already cover first features
    const name = feat.length > 28 ? `${feat.slice(0, 25)}…` : feat;
    if (!screenDefs.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      screenDefs.push({
        name,
        purpose: `Let users accomplish: ${feat}`
      });
    }
  });

  const screens = screenDefs.slice(0, 8).map((def, index) => {
    const id = padId('SCR', index + 1);
    const reqId = requirements[Math.min(index, requirements.length - 1)]?.id || 'REQ-001';
    const col = index % 3;
    const row = Math.floor(index / 3);
    return {
      id,
      name: def.name,
      purpose: def.purpose,
      description: def.purpose,
      requirementIds: [reqId],
      apiIds: [],
      taskIds: [padId('TASK', Math.min(index + 1, requirements.length))],
      userFlowNextIds:
        index < screenDefs.length - 1 ? [padId('SCR', index + 2)] : [],
      position: { x: 80 + col * 280, y: 80 + row * 160 },
      wireframe: buildWireframe(def.name, def.purpose, reqId)
    };
  });

  const tasks = requirements.map((req, index) => ({
    id: padId('TASK', index + 1),
    title: `Build: ${req.title}`,
    description: `Implement “${req.title}” for the MVP of ${appName}.`,
    status: 'todo',
    priority: index === 0 ? 'P0' : 'P1',
    order: index + 1,
    requirementIds: [req.id],
    screenIds: req.screenIds.slice(),
    agentBrief: `Ship the MVP slice for ${req.title}. Keep language non-technical in UI copy.`
  }));

  // Ordered MVP sequence: onboarding shell → core → remaining features.
  tasks.sort((a, b) => a.order - b.order);

  const architecture = {
    summary: `${appName} uses a simple web app, an API, a database, and selected third-party services.`,
    nodes: [
      {
        id: 'node-client',
        label: `${appName} App`,
        layer: 'client',
        tech: 'Web app',
        description: 'Screens users see and interact with.'
      },
      {
        id: 'node-api',
        label: `${appName} API`,
        layer: 'backend',
        tech: 'API server',
        description: 'Handles product logic and talks to services.'
      },
      {
        id: 'node-db',
        label: 'Primary Database',
        layer: 'data',
        tech: 'Database',
        description: 'Stores accounts, core records, and settings.'
      },
      ...integrations.map((integ) => ({
        id: `node-${slugify(integ.service)}-${integ.id.toLowerCase()}`,
        label: integ.name,
        layer: 'external',
        tech: '3rd-party',
        description: integ.role
      }))
    ],
    edges: [
      {
        id: 'edge-client-api',
        from: 'node-client',
        to: 'node-api',
        label: 'HTTPS',
        protocol: 'HTTPS'
      },
      {
        id: 'edge-api-db',
        from: 'node-api',
        to: 'node-db',
        label: 'Read/Write',
        protocol: 'SQL/API'
      },
      ...integrations.map((integ) => ({
        id: `edge-api-${integ.id.toLowerCase()}`,
        from: 'node-api',
        to: `node-${slugify(integ.service)}-${integ.id.toLowerCase()}`,
        label: integ.role.slice(0, 42),
        protocol: 'HTTPS'
      }))
    ]
  };

  const launchChecklist = [
    {
      id: 'check-positioning',
      phase: 'Pre-Launch',
      label: 'Write a one-sentence pitch and pick your first 10 target users',
      done: false
    },
    {
      id: 'check-demo',
      phase: 'Pre-Launch',
      label: 'Record a 60–90s walkthrough of the core happy path',
      done: false
    },
    {
      id: 'check-landing',
      phase: 'Pre-Launch',
      label: 'Publish a simple landing page with a clear call-to-action',
      done: false
    },
    {
      id: 'check-announce',
      phase: 'Launch Day',
      label: 'Announce launch to your warm audience (email, LinkedIn, or community)',
      done: false
    },
    {
      id: 'check-support',
      phase: 'Launch Day',
      label: 'Be available to answer questions from early users the same day',
      done: false
    },
    {
      id: 'check-feedback',
      phase: 'First 100 Users',
      label: 'Talk to 5 users and capture what confused them',
      done: false
    },
    {
      id: 'check-activation',
      phase: 'First 100 Users',
      label: 'Fix the #1 drop-off in the core flow based on feedback',
      done: false
    },
    {
      id: 'check-share',
      phase: 'First 100 Users',
      label: 'Ask happy users for an intro or a short testimonial',
      done: false
    }
  ];

  const ts = nowIso();
  const overview = {
    appName,
    ideaSummary,
    targetUsers,
    launchGoal,
    oneLiner,
    valueProposition: oneLiner,
    mustHaveFeatures: featureList.slice()
  };

  const gtm = {
    targetAudience: {
      title: targetUsers,
      buyerPersona: `Someone who feels the pain in: ${ideaSummary.slice(0, 120)}`,
      firmographics: ['Early adopters', 'Willing to try an MVP', 'Can give feedback in week one']
    },
    oneLiner,
    hooks: [
      oneLiner,
      `Built for ${targetUsers}`,
      launchGoal,
      `Must-haves: ${featureList.slice(0, 3).join(', ')}`
    ],
    acquisitionChannels: [
      `Share a builds-in-public post aimed at ${targetUsers}`,
      'Join one community where your buyers already hang out and offer a free pilot',
      'Ask 5 warm contacts for intros or feedback calls this week'
    ],
    launchChecklist
  };

  return {
    schemaVersion: '2.0',
    version: 1,
    title: appName,
    createdAt: ts,
    updatedAt: ts,
    overview,
    // Compatibility mirrors for existing Spec 2.0 consumers
    brief: {
      vision: oneLiner,
      problem: ideaSummary,
      targetUsers,
      coreValue: oneLiner,
      valueProposition: oneLiner,
      coreGoals: featureList.slice(),
      successMetrics: [
        'First user completes the core flow without help',
        'At least 3 feedback conversations in the first week',
        launchGoal
      ],
      constraints: ['Keep the MVP small', 'Prefer plain-English UX']
    },
    requirements,
    screens,
    integrations,
    architecture,
    tasks,
    gtm,
    goToMarket: {
      positioning: oneLiner,
      icp: gtm.targetAudience,
      acquisitionChannels: gtm.acquisitionChannels.slice(),
      launchPlan: [
        {
          phase: 'Pre-Launch',
          goals: ['Finalize positioning'],
          tactics: launchChecklist.filter((c) => c.phase === 'Pre-Launch').map((c) => c.label)
        },
        {
          phase: 'Launch Day',
          goals: ['Announce and support'],
          tactics: launchChecklist.filter((c) => c.phase === 'Launch Day').map((c) => c.label)
        },
        {
          phase: 'First 100 Users',
          goals: ['Learn and activate'],
          tactics: launchChecklist.filter((c) => c.phase === 'First 100 Users').map((c) => c.label)
        }
      ],
      launchChecklist: launchChecklist.map((c) => ({
        phase: c.phase,
        goals: [c.label],
        tactics: []
      }))
    }
  };
}

/**
 * Shallow-merge LLM enrichment onto a deterministic base without dropping required sections.
 * @param {object} base
 * @param {object} enrichment
 */
function mergeEnrichment(base, enrichment) {
  if (!enrichment || typeof enrichment !== 'object') return base;
  const out = structuredClone(base);

  if (enrichment.overview && typeof enrichment.overview === 'object') {
    out.overview = { ...out.overview, ...enrichment.overview };
    if (enrichment.overview.oneLiner) {
      out.overview.oneLiner = cleanString(enrichment.overview.oneLiner, out.overview.oneLiner);
      out.brief.vision = out.overview.oneLiner;
      out.brief.coreValue = out.overview.oneLiner;
      out.brief.valueProposition = out.overview.oneLiner;
      out.gtm.oneLiner = out.overview.oneLiner;
      out.goToMarket.positioning = out.overview.oneLiner;
    }
  }

  if (Array.isArray(enrichment.requirements) && enrichment.requirements.length) {
    // Keep IDs/links from base; enrich titles/descriptions where provided.
    enrichment.requirements.forEach((req, i) => {
      if (!out.requirements[i] || !req || typeof req !== 'object') return;
      if (req.title) out.requirements[i].title = cleanString(req.title, out.requirements[i].title);
      if (req.description) {
        out.requirements[i].description = cleanString(
          req.description,
          out.requirements[i].description
        );
      }
      if (Array.isArray(req.acceptanceCriteria) && req.acceptanceCriteria.length) {
        out.requirements[i].acceptanceCriteria = req.acceptanceCriteria
          .map((c) => cleanString(c))
          .filter(Boolean)
          .slice(0, 6);
      }
    });
  }

  if (Array.isArray(enrichment.screens) && enrichment.screens.length) {
    enrichment.screens.forEach((scr, i) => {
      if (!out.screens[i] || !scr || typeof scr !== 'object') return;
      if (scr.name) out.screens[i].name = cleanString(scr.name, out.screens[i].name);
      if (scr.purpose || scr.description) {
        const purpose = cleanString(scr.purpose || scr.description, out.screens[i].purpose);
        out.screens[i].purpose = purpose;
        out.screens[i].description = purpose;
      }
    });
  }

  if (enrichment.gtm && typeof enrichment.gtm === 'object') {
    if (Array.isArray(enrichment.gtm.hooks) && enrichment.gtm.hooks.length) {
      out.gtm.hooks = enrichment.gtm.hooks.map((h) => cleanString(h)).filter(Boolean).slice(0, 6);
    }
    if (
      Array.isArray(enrichment.gtm.acquisitionChannels) &&
      enrichment.gtm.acquisitionChannels.length
    ) {
      out.gtm.acquisitionChannels = enrichment.gtm.acquisitionChannels
        .map((c) => cleanString(c))
        .filter(Boolean)
        .slice(0, 3);
      out.goToMarket.acquisitionChannels = out.gtm.acquisitionChannels.slice();
    }
    if (enrichment.gtm.targetAudience && typeof enrichment.gtm.targetAudience === 'object') {
      out.gtm.targetAudience = { ...out.gtm.targetAudience, ...enrichment.gtm.targetAudience };
      out.goToMarket.icp = out.gtm.targetAudience;
    }
  }

  out.updatedAt = nowIso();
  return out;
}

async function defaultLlmEnrich(input, baseSpec, deps = {}) {
  const apiKey = deps.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const OpenAI = deps.OpenAI || require('openai');
  const client = deps.openaiClient || new OpenAI({ apiKey });
  const model = deps.model || process.env.OPENAI_SPEC_V2_FAST_MODEL || 'gpt-4o-mini';
  const timeoutMs = Number(deps.timeoutMs || process.env.SPEC_WIZARD_LLM_TIMEOUT_MS || 12000);

  const system = [
    'You enrich a founder-friendly Spec 2.0 JSON for non-technical builders.',
    'Return ONLY compact JSON with optional keys: overview, requirements, screens, gtm.',
    'Keep language plain English. Do not invent IDs. Do not remove sections.',
    'gtm must include targetAudience, oneLiner, hooks (array), acquisitionChannels (exactly 3 strings).'
  ].join(' ');

  const user = JSON.stringify({
    wizard: {
      appName: input.appName,
      ideaSummary: input.ideaSummary,
      targetUsers: input.targetUsers,
      mustHaveFeatures: input.mustHaveFeatures,
      selectedIntegrations: input.selectedIntegrations,
      launchGoal: input.launchGoal
    },
    base: {
      overview: baseSpec.overview,
      requirementTitles: baseSpec.requirements.map((r) => r.title),
      screenNames: baseSpec.screens.map((s) => s.name),
      integrations: baseSpec.integrations.map((i) => i.name),
      gtm: baseSpec.gtm
    }
  });

  const completionPromise = client.chat.completions.create({
    model,
    temperature: 0.4,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
  });

  const timed = await Promise.race([
    completionPromise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error('LLM enrichment timed out')), timeoutMs);
    })
  ]);

  const raw = timed?.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? parsed : null;
}

/**
 * Generate a complete Spec 2.0 document, optionally enriching via LLM.
 * Never throws due to LLM failures — always returns a rich deterministic spec.
 *
 * @param {object} input wizard fields
 * @param {{ enrichWithLlm?: Function, skipLlm?: boolean }} [deps]
 * @returns {Promise<{ specV2: object, source: 'llm'|'deterministic' }>}
 */
async function generateFounderSpecV2(input, deps = {}) {
  const base = buildDeterministicSpecV2(input);
  if (deps.skipLlm) {
    return { specV2: base, source: 'deterministic' };
  }

  const enrichFn = deps.enrichWithLlm || defaultLlmEnrich;
  try {
    const enrichment = await enrichFn(input, base, deps);
    if (enrichment) {
      return { specV2: mergeEnrichment(base, enrichment), source: 'llm' };
    }
  } catch (_err) {
    // Rock-solid fallback — never 500 because the model timed out.
  }
  return { specV2: base, source: 'deterministic' };
}

module.exports = {
  INTEGRATION_CATALOG,
  buildDeterministicSpecV2,
  mergeEnrichment,
  generateFounderSpecV2,
  buildWireframe,
  padId,
  resolveIntegration
};
