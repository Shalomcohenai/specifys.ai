/**
 * Spec V2 AI — greenfield lean 6-entity specV2 core generator.
 * Stage 1 (core model): brief + requirements
 * Stage 2 (parallel, core model): screens + architecture + apiContract
 * Stage 3 (core model): tasks with agentBriefSeed
 * Always normalizes cross-links before return.
 */

'use strict';

const {
  createStructuredResponse,
  resolveSpecV2CoreModel,
  SPEC_V2_CORE_MODEL
} = require('./responses-client');
const { normalizeCrossLinks } = require('./cross-link-normalizer');

// ─── JSON Schemas (strict Structured Outputs) ────────────────────────────────

const BRIEF_REQUIREMENTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['brief', 'requirements'],
  properties: {
    brief: {
      type: 'object',
      additionalProperties: false,
      required: [
        'title',
        'summary',
        'problem',
        'targetUsers',
        'goals',
        'nonGoals',
        'successMetrics'
      ],
      properties: {
        title: { type: 'string' },
        summary: { type: 'string' },
        problem: { type: 'string' },
        targetUsers: { type: 'array', items: { type: 'string' } },
        goals: { type: 'array', items: { type: 'string' } },
        nonGoals: { type: 'array', items: { type: 'string' } },
        successMetrics: { type: 'array', items: { type: 'string' } }
      }
    },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'title',
          'description',
          'priority',
          'category',
          'acceptanceCriteria',
          'linkedScreenIds',
          'linkedApiIds',
          'linkedTaskIds'
        ],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['must', 'should', 'could'] },
          category: { type: 'string' },
          acceptanceCriteria: { type: 'array', items: { type: 'string' } },
          linkedScreenIds: { type: 'array', items: { type: 'string' } },
          linkedApiIds: { type: 'array', items: { type: 'string' } },
          linkedTaskIds: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  }
};

const SCREENS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['screens'],
  properties: {
    screens: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'name',
          'purpose',
          'route',
          'requirementIds',
          'userFlowNextIds',
          'wireframe'
        ],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          purpose: { type: 'string' },
          route: { type: 'string' },
          requirementIds: { type: 'array', items: { type: 'string' } },
          userFlowNextIds: { type: 'array', items: { type: 'string' } },
          wireframe: {
            type: 'object',
            additionalProperties: false,
            required: ['layout', 'components', 'states'],
            properties: {
              layout: { type: 'string' },
              components: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['id', 'type', 'label', 'requirementIds', 'notes'],
                  properties: {
                    id: { type: 'string' },
                    type: { type: 'string' },
                    label: { type: 'string' },
                    requirementIds: { type: 'array', items: { type: 'string' } },
                    notes: { type: 'string' }
                  }
                }
              },
              states: {
                type: 'array',
                items: { type: 'string' }
              }
            }
          }
        }
      }
    }
  }
};

const ARCHITECTURE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'stack', 'nodes', 'edges', 'dataModels'],
  properties: {
    summary: { type: 'string' },
    stack: { type: 'array', items: { type: 'string' } },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'kind', 'description', 'requirementIds'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          kind: { type: 'string' },
          description: { type: 'string' },
          requirementIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['from', 'to', 'protocol', 'label'],
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          protocol: { type: 'string' },
          label: { type: 'string' }
        }
      }
    },
    dataModels: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'fields', 'relationships'],
        properties: {
          name: { type: 'string' },
          fields: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'type', 'required'],
              properties: {
                name: { type: 'string' },
                type: { type: 'string' },
                required: { type: 'boolean' }
              }
            }
          },
          relationships: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  }
};

const API_CONTRACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['basePath', 'authStrategy', 'endpoints'],
  properties: {
    basePath: { type: 'string' },
    authStrategy: { type: 'string' },
    endpoints: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'method',
          'path',
          'summary',
          'requirementIds',
          'requestSchema',
          'responseSchema',
          'errorCodes'
        ],
        properties: {
          id: { type: 'string' },
          method: { type: 'string' },
          path: { type: 'string' },
          summary: { type: 'string' },
          requirementIds: { type: 'array', items: { type: 'string' } },
          requestSchema: { type: 'string' },
          responseSchema: { type: 'string' },
          errorCodes: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  }
};

const TASKS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tasks'],
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'title',
          'description',
          'phase',
          'priority',
          'requirementIds',
          'screenIds',
          'apiIds',
          'dependsOnTaskIds',
          'acceptanceCriteria',
          'agentBriefSeed'
        ],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          phase: { type: 'string' },
          priority: { type: 'string' },
          requirementIds: { type: 'array', items: { type: 'string' } },
          screenIds: { type: 'array', items: { type: 'string' } },
          apiIds: { type: 'array', items: { type: 'string' } },
          dependsOnTaskIds: { type: 'array', items: { type: 'string' } },
          acceptanceCriteria: { type: 'array', items: { type: 'string' } },
          agentBriefSeed: {
            type: 'object',
            additionalProperties: false,
            required: ['goal', 'targetFilesHint', 'constraints', 'verificationSteps', 'toolHints'],
            properties: {
              goal: { type: 'string' },
              targetFilesHint: { type: 'array', items: { type: 'string' } },
              constraints: { type: 'array', items: { type: 'string' } },
              verificationSteps: { type: 'array', items: { type: 'string' } },
              toolHints: {
                type: 'object',
                additionalProperties: false,
                required: ['cursor', 'claudeCode', 'codex'],
                properties: {
                  cursor: { type: 'string' },
                  claudeCode: { type: 'string' },
                  codex: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  }
};

// ─── Heuristic fallbacks ─────────────────────────────────────────────────────

function slugify(text) {
  return String(text || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'app';
}

function buildHeuristicBriefAndRequirements({ idea, title, context, constraints }) {
  const productTitle = (title && String(title).trim()) || deriveTitle(idea);
  const summary = String(idea || '').trim().slice(0, 400) || `${productTitle} product concept`;
  const constraintNote = constraints ? ` Constraints: ${String(constraints).slice(0, 200)}` : '';
  const contextNote = context ? ` Context: ${String(context).slice(0, 200)}` : '';

  const brief = {
    title: productTitle,
    summary: `${summary}${contextNote}${constraintNote}`.trim(),
    problem: `Users need a clearer way to achieve outcomes described by: ${summary}`,
    targetUsers: ['Primary end users', 'Operators / admins'],
    goals: [
      `Deliver a working MVP for ${productTitle}`,
      'Ship a clear information architecture and API surface'
    ],
    nonGoals: ['Full marketplace / multi-tenant enterprise suite in v1'],
    successMetrics: ['MVP walkthrough completes without blockers', 'Core REQ acceptance criteria pass']
  };

  const requirements = [
    {
      id: 'REQ-001',
      title: 'Core user journey',
      description: `Enable the primary workflow for ${productTitle}.`,
      priority: 'must',
      category: 'functional',
      acceptanceCriteria: [
        'User can complete the primary happy-path without errors',
        'Empty and error states are defined for the primary screen'
      ],
      linkedScreenIds: [],
      linkedApiIds: [],
      linkedTaskIds: []
    },
    {
      id: 'REQ-002',
      title: 'Account access',
      description: 'Authenticate users and protect private data.',
      priority: 'must',
      category: 'security',
      acceptanceCriteria: [
        'Unauthenticated users cannot access protected routes',
        'Auth errors return actionable messages'
      ],
      linkedScreenIds: [],
      linkedApiIds: [],
      linkedTaskIds: []
    },
    {
      id: 'REQ-003',
      title: 'Data persistence',
      description: 'Persist core entities reliably with clear schemas.',
      priority: 'should',
      category: 'data',
      acceptanceCriteria: [
        'Create/read paths succeed for the primary entity',
        'Schema fields match the architecture data model'
      ],
      linkedScreenIds: [],
      linkedApiIds: [],
      linkedTaskIds: []
    }
  ];

  return { brief, requirements };
}

function deriveTitle(idea) {
  const raw = String(idea || '').trim();
  if (!raw) return 'Untitled Product';
  const first = raw.split(/[.!\n]/)[0].trim();
  if (first.length <= 60) return first.replace(/^(build|create|make)\s+/i, '') || 'Untitled Product';
  return `${first.slice(0, 57)}...`;
}

function buildHeuristicScreens({ brief, requirements }) {
  const slug = slugify(brief.title);
  const reqIds = requirements.map((r) => r.id);
  const screens = [
    {
      id: 'SCR-001',
      name: 'Home',
      purpose: `Entry point for ${brief.title}`,
      route: `/${slug}`,
      requirementIds: reqIds.slice(0, 1),
      userFlowNextIds: ['SCR-002'],
      wireframe: {
        layout: 'single-column',
        components: [
          {
            id: 'cmp-hero',
            type: 'hero',
            label: brief.title,
            requirementIds: reqIds.slice(0, 1),
            notes: 'Primary CTA into core journey'
          },
          {
            id: 'cmp-cta',
            type: 'button',
            label: 'Get started',
            requirementIds: reqIds.slice(0, 1),
            notes: ''
          }
        ],
        states: ['default', 'loading', 'empty', 'error']
      }
    },
    {
      id: 'SCR-002',
      name: 'Workspace',
      purpose: 'Primary working surface for the core journey',
      route: `/${slug}/workspace`,
      requirementIds: reqIds.slice(0, 2),
      userFlowNextIds: ['SCR-003'],
      wireframe: {
        layout: 'sidebar-main',
        components: [
          {
            id: 'cmp-nav',
            type: 'nav',
            label: 'Sidebar',
            requirementIds: reqIds.slice(0, 1),
            notes: ''
          },
          {
            id: 'cmp-list',
            type: 'list',
            label: 'Items',
            requirementIds: reqIds.slice(0, 2),
            notes: ''
          }
        ],
        states: ['default', 'loading', 'empty', 'error']
      }
    },
    {
      id: 'SCR-003',
      name: 'Settings',
      purpose: 'Account and preferences',
      route: `/${slug}/settings`,
      requirementIds: reqIds.filter((id) => id === 'REQ-002').concat(reqIds.slice(0, 1)).slice(0, 2),
      userFlowNextIds: [],
      wireframe: {
        layout: 'form',
        components: [
          {
            id: 'cmp-profile',
            type: 'form',
            label: 'Profile',
            requirementIds: ['REQ-002'].filter((id) => reqIds.includes(id)),
            notes: ''
          }
        ],
        states: ['default', 'loading', 'error']
      }
    }
  ];
  return { screens };
}

function buildHeuristicArchitecture({ brief, requirements }) {
  const reqIds = requirements.map((r) => r.id);
  return {
    summary: `${brief.title} uses a lean web client, API, and datastore.`,
    stack: ['Web client', 'Node API', 'Postgres'],
    nodes: [
      {
        id: 'web',
        name: 'Web Client',
        kind: 'frontend',
        description: 'User-facing UI',
        requirementIds: reqIds.slice(0, 2)
      },
      {
        id: 'api',
        name: 'API Service',
        kind: 'backend',
        description: 'REST/JSON API',
        requirementIds: reqIds
      },
      {
        id: 'db',
        name: 'Database',
        kind: 'datastore',
        description: 'Primary persistence',
        requirementIds: reqIds.filter((id) => id === 'REQ-003').concat(reqIds.slice(0, 1)).slice(0, 2)
      }
    ],
    edges: [
      { from: 'web', to: 'api', protocol: 'https', label: 'JSON' },
      { from: 'api', to: 'db', protocol: 'sql', label: 'queries' }
    ],
    dataModels: [
      {
        name: 'User',
        fields: [
          { name: 'id', type: 'uuid', required: true },
          { name: 'email', type: 'string', required: true }
        ],
        relationships: ['has many Project']
      },
      {
        name: 'Project',
        fields: [
          { name: 'id', type: 'uuid', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'ownerId', type: 'uuid', required: true }
        ],
        relationships: ['belongs to User']
      }
    ]
  };
}

function buildHeuristicApiContract({ brief, requirements }) {
  const reqIds = requirements.map((r) => r.id);
  const base = `/api/${slugify(brief.title)}`;
  return {
    basePath: base,
    authStrategy: 'bearer',
    endpoints: [
      {
        id: 'API-001',
        method: 'POST',
        path: `${base}/auth/login`,
        summary: 'Authenticate user',
        requirementIds: reqIds.filter((id) => id === 'REQ-002'),
        requestSchema: JSON.stringify({
          type: 'object',
          properties: { email: { type: 'string' }, password: { type: 'string' } }
        }),
        responseSchema: JSON.stringify({ type: 'object', properties: { token: { type: 'string' } } }),
        errorCodes: ['401', '429']
      },
      {
        id: 'API-002',
        method: 'GET',
        path: `${base}/items`,
        summary: 'List primary items',
        requirementIds: reqIds.slice(0, 1),
        requestSchema: JSON.stringify({ type: 'object', properties: {} }),
        responseSchema: JSON.stringify({ type: 'object', properties: { items: { type: 'array' } } }),
        errorCodes: ['401', '500']
      },
      {
        id: 'API-003',
        method: 'POST',
        path: `${base}/items`,
        summary: 'Create primary item',
        requirementIds: reqIds.filter((id) => id === 'REQ-003').concat(reqIds.slice(0, 1)).slice(0, 2),
        requestSchema: JSON.stringify({ type: 'object', properties: { title: { type: 'string' } } }),
        responseSchema: JSON.stringify({ type: 'object', properties: { id: { type: 'string' } } }),
        errorCodes: ['400', '401']
      }
    ]
  };
}

function buildHeuristicTasks({ brief, requirements, screens, apiContract }) {
  const reqIds = requirements.map((r) => r.id);
  const scrIds = (screens || []).map((s) => s.id);
  const apiIds = (apiContract?.endpoints || []).map((e) => e.id);
  return {
    tasks: [
      {
        id: 'TASK-001',
        title: 'Scaffold app shell',
        description: `Create routes and layout for ${brief.title}`,
        phase: 'foundation',
        priority: 'must',
        requirementIds: reqIds.slice(0, 1),
        screenIds: scrIds.slice(0, 2),
        apiIds: [],
        dependsOnTaskIds: [],
        acceptanceCriteria: ['Home and workspace routes render', 'Nav links work'],
        agentBriefSeed: {
          goal: 'Scaffold routes and shell layout',
          targetFilesHint: ['src/App.tsx', 'src/routes.tsx'],
          constraints: ['Keep layout lean', 'No marketplace features'],
          verificationSteps: ['Open / and /workspace', 'Confirm nav'],
          toolHints: {
            cursor: 'Use Composer to scaffold routes',
            claudeCode: 'Generate route modules',
            codex: 'Fill in shell components'
          }
        }
      },
      {
        id: 'TASK-002',
        title: 'Implement auth API',
        description: 'Login endpoint and session guard',
        phase: 'foundation',
        priority: 'must',
        requirementIds: reqIds.filter((id) => id === 'REQ-002'),
        screenIds: scrIds.filter((id) => id === 'SCR-003'),
        apiIds: apiIds.filter((id) => id === 'API-001'),
        dependsOnTaskIds: ['TASK-001'],
        acceptanceCriteria: ['Login returns token', 'Protected routes redirect'],
        agentBriefSeed: {
          goal: 'Ship bearer auth login',
          targetFilesHint: ['server/auth.js', 'src/auth/'],
          constraints: ['Bearer tokens only in v1'],
          verificationSteps: ['POST login', 'Hit protected GET'],
          toolHints: {
            cursor: 'Implement auth middleware',
            claudeCode: 'Add login handler tests',
            codex: 'Wire client auth store'
          }
        }
      },
      {
        id: 'TASK-003',
        title: 'Persist primary entity',
        description: 'CRUD for the core item model',
        phase: 'mvp',
        priority: 'should',
        requirementIds: reqIds.filter((id) => id === 'REQ-003').concat(reqIds.slice(0, 1)).slice(0, 2),
        screenIds: scrIds.filter((id) => id === 'SCR-002'),
        apiIds: apiIds.filter((id) => id === 'API-002' || id === 'API-003'),
        dependsOnTaskIds: ['TASK-002'],
        acceptanceCriteria: ['POST creates item', 'GET lists items'],
        agentBriefSeed: {
          goal: 'Implement item persistence',
          targetFilesHint: ['server/items.js', 'db/migrations/'],
          constraints: ['Match architecture data model'],
          verificationSteps: ['Create then list items'],
          toolHints: {
            cursor: 'Add migration + handlers',
            claudeCode: 'Write API tests',
            codex: 'Connect workspace list UI'
          }
        }
      }
    ]
  };
}

// ─── Stage helpers ───────────────────────────────────────────────────────────

function buildSharedCallOpts(opts) {
  return {
    client: opts.client,
    responsesCreate: opts.responsesCreate,
    offline: opts.offline,
    signal: opts.signal
  };
}

/**
 * Stage 1 — brief + requirements (core model).
 */
async function generateBriefAndRequirements(opts = {}) {
  const model = resolveSpecV2CoreModel(opts.model);
  const idea = String(opts.idea || '').trim();
  const input = {
    idea,
    title: opts.title || null,
    context: opts.context || null,
    constraints: opts.constraints || null,
    targetTools: opts.targetTools || null
  };

  const result = await createStructuredResponse({
    ...buildSharedCallOpts(opts),
    model,
    schemaName: 'spec_v2_brief_requirements',
    schema: BRIEF_REQUIREMENTS_SCHEMA,
    strict: true,
    instructions:
      'You are a product specification engine. Produce a lean Spec V2 brief and concrete requirements. ' +
      'Use ids REQ-001, REQ-002, ... Priorities must be must|should|could. ' +
      'Acceptance criteria must be concrete and testable. Leave linkedScreenIds/linkedApiIds/linkedTaskIds empty for now. ' +
      'Do NOT invent market research, SEO, or redundant screen repetition.',
    input: JSON.stringify(input),
    fallback: () => buildHeuristicBriefAndRequirements(opts)
  });

  return { ...result.data, mode: result.mode, source: result.source, model: result.model };
}

/**
 * Stage 2a — screens with REQ-linked wireframes.
 */
async function generateScreens(opts = {}) {
  const model = resolveSpecV2CoreModel(opts.model);
  const payload = {
    brief: opts.brief,
    requirements: opts.requirements,
    idea: opts.idea,
    targetTools: opts.targetTools || null
  };

  const result = await createStructuredResponse({
    ...buildSharedCallOpts(opts),
    model,
    schemaName: 'spec_v2_screens',
    schema: SCREENS_SCHEMA,
    strict: true,
    instructions:
      'Generate a lean set of screens for Spec V2. Use ids SCR-001+. ' +
      'Each screen must link requirementIds to existing REQ-### only. ' +
      'Wireframes must be structured component trees (never raw HTML). ' +
      'Include states such as default, loading, empty, error. Avoid redundant screen triplication.',
    input: JSON.stringify(payload),
    fallback: () => buildHeuristicScreens({ brief: opts.brief, requirements: opts.requirements })
  });

  return { ...result.data, mode: result.mode, source: result.source, model: result.model };
}

/**
 * Stage 2b — architecture graph.
 */
async function generateArchitecture(opts = {}) {
  const model = resolveSpecV2CoreModel(opts.model);
  const payload = {
    brief: opts.brief,
    requirements: opts.requirements,
    idea: opts.idea
  };

  const result = await createStructuredResponse({
    ...buildSharedCallOpts(opts),
    model,
    schemaName: 'spec_v2_architecture',
    schema: ARCHITECTURE_SCHEMA,
    strict: true,
    instructions:
      'Generate a lean architecture for Spec V2: summary, stack, nodes, edges, dataModels. ' +
      'Node requirementIds must reference existing REQ-### only. No Mermaid diagrams.',
    input: JSON.stringify(payload),
    fallback: () => buildHeuristicArchitecture({ brief: opts.brief, requirements: opts.requirements })
  });

  return { ...result.data, mode: result.mode, source: result.source, model: result.model };
}

/**
 * Stage 2c — API contract.
 */
async function generateApiContract(opts = {}) {
  const model = resolveSpecV2CoreModel(opts.model);
  const payload = {
    brief: opts.brief,
    requirements: opts.requirements,
    idea: opts.idea
  };

  const result = await createStructuredResponse({
    ...buildSharedCallOpts(opts),
    model,
    schemaName: 'spec_v2_api_contract',
    schema: API_CONTRACT_SCHEMA,
    strict: true,
    instructions:
      'Generate a lean API contract for Spec V2. Endpoint ids API-001+. ' +
      'requirementIds must reference existing REQ-### only. Include request/response schemas and errorCodes.',
    input: JSON.stringify(payload),
    fallback: () => buildHeuristicApiContract({ brief: opts.brief, requirements: opts.requirements })
  });

  return { ...result.data, mode: result.mode, source: result.source, model: result.model };
}

/**
 * Stage 3 — implementation tasks with agentBriefSeed.
 */
async function generateTasks(opts = {}) {
  const model = resolveSpecV2CoreModel(opts.model);
  const payload = {
    brief: opts.brief,
    requirements: opts.requirements,
    screens: opts.screens,
    architecture: opts.architecture,
    apiContract: opts.apiContract,
    targetTools: opts.targetTools || null
  };

  const result = await createStructuredResponse({
    ...buildSharedCallOpts(opts),
    model,
    schemaName: 'spec_v2_tasks',
    schema: TASKS_SCHEMA,
    strict: true,
    instructions:
      'Generate lean implementation tasks for Spec V2. Ids TASK-001+. ' +
      'Link requirementIds/screenIds/apiIds to existing entities only. ' +
      'Include agentBriefSeed with goal, targetFilesHint, constraints, verificationSteps, and toolHints for cursor/claudeCode/codex. ' +
      'Avoid self-referential dependsOnTaskIds.',
    input: JSON.stringify(payload),
    fallback: () =>
      buildHeuristicTasks({
        brief: opts.brief,
        requirements: opts.requirements,
        screens: opts.screens,
        apiContract: opts.apiContract
      })
  });

  return { ...result.data, mode: result.mode, source: result.source, model: result.model };
}

/**
 * Full Spec V2 core pipeline (3 stages). Never invokes GTM add-on.
 *
 * @param {object} opts
 * @param {string} opts.idea
 * @param {string} [opts.title]
 * @param {string} [opts.context]
 * @param {string} [opts.constraints]
 * @param {string[]} [opts.targetTools]
 * @param {object} [opts.client]
 * @param {Function} [opts.responsesCreate]
 * @param {boolean} [opts.offline]
 * @param {AbortSignal} [opts.signal]
 * @returns {Promise<object>}
 */
async function generateSpecV2Core(opts = {}) {
  const stageTimingsMs = {};
  const modelsUsed = [];
  const modes = [];
  const coreModel = resolveSpecV2CoreModel(opts.model);

  const t1 = Date.now();
  const stage1 = await generateBriefAndRequirements(opts);
  stageTimingsMs.stage1BriefRequirements = Date.now() - t1;
  modelsUsed.push(stage1.model || coreModel);
  modes.push(stage1.mode);

  const brief = stage1.brief;
  const requirements = stage1.requirements;

  const t2 = Date.now();
  const [screensResult, architectureResult, apiResult] = await Promise.all([
    generateScreens({ ...opts, brief, requirements }),
    generateArchitecture({ ...opts, brief, requirements }),
    generateApiContract({ ...opts, brief, requirements })
  ]);
  stageTimingsMs.stage2Parallel = Date.now() - t2;
  modelsUsed.push(screensResult.model, architectureResult.model, apiResult.model);
  modes.push(screensResult.mode, architectureResult.mode, apiResult.mode);

  const screens = screensResult.screens;
  const architecture = {
    summary: architectureResult.summary,
    stack: architectureResult.stack,
    nodes: architectureResult.nodes,
    edges: architectureResult.edges,
    dataModels: architectureResult.dataModels
  };
  const apiContract = {
    basePath: apiResult.basePath,
    authStrategy: apiResult.authStrategy,
    endpoints: apiResult.endpoints
  };

  const t3 = Date.now();
  const stage3 = await generateTasks({
    ...opts,
    brief,
    requirements,
    screens,
    architecture,
    apiContract
  });
  stageTimingsMs.stage3Tasks = Date.now() - t3;
  modelsUsed.push(stage3.model || coreModel);
  modes.push(stage3.mode);

  const draft = {
    schemaVersion: '2.0',
    brief,
    requirements,
    screens,
    architecture,
    apiContract,
    tasks: stage3.tasks
  };

  const { specV2, report } = normalizeCrossLinks(draft);
  const mode = modes.every((m) => m === 'ai') ? 'ai' : modes.every((m) => m === 'fallback') ? 'fallback' : 'mixed';

  specV2.meta = {
    mode,
    source: mode === 'ai' ? 'openai' : mode === 'fallback' ? 'heuristic' : 'mixed',
    modelsUsed: [...new Set(modelsUsed.filter(Boolean))],
    stageTimingsMs,
    generatedAt: new Date().toISOString(),
    pipeline: 'spec-v2-ai/core-generator'
  };
  specV2.mode = mode;
  specV2.modelsUsed = specV2.meta.modelsUsed;
  specV2.stageTimingsMs = stageTimingsMs;
  specV2.normalizationReport = report;

  return specV2;
}

module.exports = {
  generateSpecV2Core,
  generateBriefAndRequirements,
  generateScreens,
  generateArchitecture,
  generateApiContract,
  generateTasks,
  BRIEF_REQUIREMENTS_SCHEMA,
  SCREENS_SCHEMA,
  ARCHITECTURE_SCHEMA,
  API_CONTRACT_SCHEMA,
  TASKS_SCHEMA,
  SPEC_V2_CORE_MODEL
};
