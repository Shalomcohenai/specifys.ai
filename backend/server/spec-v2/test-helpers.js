'use strict';

/**
 * In-memory Firestore + Express harness for spec-v2 tests.
 * Mirrors patterns in control-plane/test-helpers.js and share-routes.test.js.
 */

const express = require('express');
const http = require('http');

function deepMerge(target, source) {
  const out = { ...(target || {}) };
  for (const [k, v] of Object.entries(source || {})) {
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      out[k] &&
      typeof out[k] === 'object' &&
      !Array.isArray(out[k])
    ) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * @param {Record<string, object>} [seed] path → data, e.g. 'specs/spec-1'
 */
function createMemoryDb(seed = {}) {
  const store = new Map();
  for (const [path, value] of Object.entries(seed)) {
    store.set(path, structuredClone(value));
  }

  function makeDoc(path, id) {
    return {
      id,
      async get() {
        if (!store.has(path)) {
          return { exists: false, id, data: () => undefined };
        }
        return {
          exists: true,
          id,
          data: () => structuredClone(store.get(path))
        };
      },
      async set(data, opts = {}) {
        const prev = store.has(path) ? store.get(path) : {};
        const next = opts.merge ? deepMerge(prev, data) : structuredClone(data);
        store.set(path, next);
      },
      async update(data) {
        if (!store.has(path)) {
          const err = new Error('NOT_FOUND');
          err.code = 5;
          throw err;
        }
        store.set(path, deepMerge(store.get(path), data));
      },
      async delete() {
        store.delete(path);
        const prefix = `${path}/`;
        for (const key of [...store.keys()]) {
          if (key.startsWith(prefix)) store.delete(key);
        }
      },
      collection(subName) {
        return makeCollection(`${path}/${subName}`);
      }
    };
  }

  function makeCollection(collectionPath) {
    return {
      doc(id) {
        const docId = id || `auto_${Math.random().toString(36).slice(2, 10)}`;
        return makeDoc(`${collectionPath}/${docId}`, docId);
      },
      async add(data) {
        const id = `auto_${Math.random().toString(36).slice(2, 10)}`;
        const path = `${collectionPath}/${id}`;
        store.set(path, structuredClone(data));
        return { id };
      },
      where(field, op, value) {
        const filters = [{ field, op, value }];
        const chain = {
          where(f, o, v) {
            filters.push({ field: f, op: o, value: v });
            return chain;
          },
          limit(n) {
            chain._limit = n;
            return chain;
          },
          orderBy() {
            return chain;
          },
          async get() {
            const prefix = `${collectionPath}/`;
            const docs = [];
            for (const [path, data] of store.entries()) {
              if (!path.startsWith(prefix)) continue;
              const rest = path.slice(prefix.length);
              if (rest.includes('/')) continue;
              let ok = true;
              for (const f of filters) {
                if (f.op === '==' && data[f.field] !== f.value) ok = false;
                else if (f.op === '!=' && data[f.field] === f.value) ok = false;
              }
              if (ok) {
                docs.push({
                  id: rest,
                  data: () => structuredClone(data),
                  exists: true
                });
              }
            }
            const sliced =
              typeof chain._limit === 'number' ? docs.slice(0, chain._limit) : docs;
            return { empty: sliced.length === 0, docs: sliced, size: sliced.length };
          }
        };
        return chain;
      },
      orderBy() {
        return {
          limit(n) {
            return {
              async get() {
                const prefix = `${collectionPath}/`;
                const docs = [];
                for (const [path, data] of store.entries()) {
                  if (!path.startsWith(prefix)) continue;
                  const rest = path.slice(prefix.length);
                  if (rest.includes('/')) continue;
                  docs.push({
                    id: rest,
                    data: () => structuredClone(data),
                    exists: true
                  });
                }
                docs.sort((a, b) =>
                  String(b.data().createdAt || '').localeCompare(String(a.data().createdAt || ''))
                );
                const sliced = docs.slice(0, n);
                return { empty: sliced.length === 0, docs: sliced, size: sliced.length };
              }
            };
          },
          async get() {
            return this.limit(1000).get();
          }
        };
      },
      async get() {
        const prefix = `${collectionPath}/`;
        const docs = [];
        for (const [path, data] of store.entries()) {
          if (!path.startsWith(prefix)) continue;
          const rest = path.slice(prefix.length);
          if (rest.includes('/')) continue;
          docs.push({
            id: rest,
            data: () => structuredClone(data),
            exists: true
          });
        }
        return { empty: docs.length === 0, docs, size: docs.length };
      }
    };
  }

  return {
    _store: store,
    collection(name) {
      return makeCollection(name);
    }
  };
}

function authAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      const err = new Error('No valid authorization header');
      err.statusCode = 401;
      err.code = 'UNAUTHORIZED';
      return next(err);
    }
    if (req.headers.authorization === 'Bearer bad') {
      const err = new Error('Invalid token');
      err.statusCode = 401;
      err.code = 'INVALID_TOKEN';
      return next(err);
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v2/specs', router);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: err.message,
      code: err.code || err.errorCode || 'ERROR',
      details: err.details
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { token, body, headers: extra } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json, text };
}

/**
 * Build a minimal valid linked specV2 fixture.
 */
function buildValidSpecV2(overrides = {}) {
  const { createEmptySpecV2 } = require('./schema');
  const base = createEmptySpecV2({
    brief: {
      vision: 'Ship a focused planning product',
      targetUsers: 'Founders and PMs',
      problem: 'Specs drift from implementation',
      coreValue: 'One canonical living spec',
      successMetrics: ['Time-to-first-task < 10m'],
      constraints: ['No destructive legacy migration']
    },
    requirements: [
      {
        id: 'REQ-001',
        title: 'Canonical brief',
        userStory: 'As a PM, I want a single brief so the team shares one vision',
        acceptanceCriteria: ['Brief fields are editable', 'Brief is the default view'],
        priority: 'high',
        status: 'approved',
        linkedScreenIds: ['SCR-001'],
        linkedApiIds: ['API-001'],
        linkedTaskIds: ['TASK-001']
      }
    ],
    screens: [
      {
        id: 'SCR-001',
        name: 'Brief',
        route: '/brief',
        purpose: 'Edit product brief',
        userFlowNextIds: [],
        linkedReqIds: ['REQ-001'],
        wireframe: {
          layout: 'stacked',
          components: [{ type: 'form', name: 'BriefForm' }],
          states: [{ name: 'empty', description: 'Prompt to start' }]
        }
      }
    ],
    architecture: {
      nodes: [
        { id: 'web', label: 'Web app', type: 'frontend' },
        { id: 'api', label: 'API', type: 'backend' }
      ],
      edges: [{ from: 'web', to: 'api', label: 'HTTPS' }],
      dataModels: [
        {
          name: 'Spec',
          fields: [{ name: 'id', type: 'string', required: true }],
          relations: [{ description: 'has many versions' }]
        }
      ]
    },
    apiContract: {
      endpoints: [
        {
          id: 'API-001',
          method: 'GET',
          path: '/api/v2/specs/:specId',
          auth: 'required',
          requestSchema: null,
          responseSchema: { type: 'object' },
          linkedReqIds: ['REQ-001']
        }
      ]
    },
    tasks: [
      {
        id: 'TASK-001',
        title: 'Implement brief screen',
        description: 'Build SCR-001 against REQ-001',
        status: 'todo',
        linkedReqIds: ['REQ-001'],
        linkedScreenIds: ['SCR-001'],
        linkedApiIds: ['API-001'],
        agentBriefSeed: 'Implement Brief screen wired to GET specV2'
      }
    ],
    goToMarket: null,
    ...overrides
  });
  return base;
}

function buildLegacySpec(overrides = {}) {
  const overview = {
    shortTitle: 'TaskFlow',
    ideaSummary: 'A focused task planner for small teams',
    problemStatement: 'Teams lose track of priorities',
    targetAudience: {
      ageRange: '25-45',
      sector: 'SaaS',
      interests: ['productivity'],
      needs: ['clarity']
    },
    valueProposition: 'One board that stays honest',
    coreFeaturesOverview: ['Kanban board', 'Priority scoring', 'Daily digest'],
    userJourneySummary: 'Sign up → create board → ship',
    detailedUserFlow: { steps: ['Sign up', 'Create board', 'Invite team', 'Track tasks'] },
    screenDescriptions: {
      screens: [
        {
          name: 'Board',
          description: 'Kanban board of tasks',
          uiComponents: ['Column', 'Card', 'Filter'],
          emptyState: 'Create your first card',
          errorState: 'Failed to load board',
          edgeCases: ['Offline sync']
        },
        {
          name: 'Settings',
          description: 'Workspace settings',
          uiComponents: ['Form', 'Toggle'],
          emptyState: null,
          errorState: null,
          edgeCases: null
        }
      ],
      navigationStructure: 'Sidebar'
    },
    complexityScore: { architecture: 3, integrations: 2, functionality: 4, userSystem: 3 },
    suggestionsIdeaSummary: { toInclude: ['Digest'], notToInclude: ['Chat'] },
    suggestionsCoreFeatures: { toInclude: ['Board'], notToInclude: ['Gantt'] },
    inferredItems: null,
    personas: [{ name: 'Alex', role: 'PM', goals: ['Clarity'], pains: ['Noise'], jtbd: 'Plan week' }],
    epics: [
      {
        name: 'Planning',
        description: 'Core planning loop',
        stories: [
          {
            title: 'Create card',
            description: 'As a user, I can create a card',
            acceptanceCriteria: ['Card appears on board', 'Title is required']
          },
          {
            title: 'Move card',
            description: 'As a user, I can move cards between columns',
            acceptanceCriteria: ['Drag and drop works']
          }
        ]
      }
    ],
    nonGoals: ['Native mobile app'],
    successMetrics: { northStar: 'Weekly active boards', leading: ['Cards created/day'] },
    permissionsMatrix: null,
    glossary: null
  };

  const technical = {
    techStack: {
      frontend: 'React',
      backend: 'Node/Express',
      database: 'Firestore',
      storage: 'GCS',
      authentication: 'Firebase Auth'
    },
    architectureOverview: { narrative: 'SPA + API', systemContextDiagramMermaid: null },
    databaseSchema: {
      description: 'Core tables',
      erDiagramMermaid: 'erDiagram',
      tablesSupplement: [
        {
          name: 'boards',
          purpose: 'Workspace boards',
          fields: [
            { name: 'id', type: 'string', required: true, constraints: null, description: 'PK' },
            { name: 'title', type: 'string', required: true, constraints: null, description: null }
          ],
          relationships: 'boards has many cards'
        }
      ]
    },
    apiDesign: {
      endpointsOverviewDiagramMermaid: null,
      endpoints: [
        {
          path: '/api/boards',
          method: 'GET',
          description: 'List boards',
          parameters: null,
          requestBody: '',
          responseBody: '{ boards: [] }',
          statusCodes: '200',
          errorResponses: null,
          authScope: 'user',
          rateLimit: null,
          idempotency: null
        },
        {
          path: '/api/boards',
          method: 'POST',
          description: 'Create board',
          parameters: null,
          requestBody: '{ title }',
          responseBody: '{ board }',
          statusCodes: '201',
          errorResponses: null,
          authScope: 'user',
          rateLimit: null,
          idempotency: null
        }
      ]
    },
    dataFlow: { narrative: 'Client → API → Firestore', diagramMermaid: null },
    securityAuthentication: {
      authentication: 'Firebase',
      authorization: 'owner checks',
      encryption: 'TLS',
      securityMeasures: 'RLS-like rules',
      securityCriticalPoints: ['Auth'],
      authFlowDiagramMermaid: null
    },
    integrationExternalApis: {
      thirdPartyServices: ['Resend'],
      integrations: 'Email',
      dataFlow: 'API → Resend',
      integrationLandscapeDiagramMermaid: null
    },
    devops: {
      deploymentStrategy: 'Vercel + Render',
      infrastructure: 'Cloud',
      monitoring: 'Logs',
      scaling: 'Horizontal',
      backup: 'Daily',
      automation: 'CI',
      cicdPipelineDiagramMermaid: null
    },
    dataStorage: {
      storageStrategy: 'Firestore',
      dataRetention: 'Indefinite',
      dataBackup: 'Managed',
      storageArchitecture: 'Document'
    },
    analytics: {
      analyticsStrategy: 'Product events',
      trackingMethods: 'Server',
      analysisTools: 'Custom',
      reporting: 'Weekly'
    },
    eventCatalog: null,
    envSecrets: null,
    migrationAndSeed: null,
    performanceBudgets: null,
    mvpCostModel: null,
    testPlan: null
  };

  const market = {
    industryOverview: {
      trends: 'AI planning tools rising',
      marketData: 'Growing SMB segment',
      growthProjections: null,
      growthPotential: 'High',
      estimateDisclaimer: null
    },
    targetAudienceInsights: {
      primaryAudience: {
        description: 'PMs at startups',
        ageRange: '25-40',
        occupation: 'PM',
        goals: 'Ship faster',
        painPoints: 'Tool sprawl'
      },
      secondaryAudience: {
        description: 'Founders',
        ageRange: null,
        occupation: null,
        goals: null,
        painPoints: null
      },
      needsAnalysis: null,
      usageHabits: null,
      demographics: null
    },
    competitiveLandscape: [
      {
        name: 'Rival',
        advantages: 'Brand',
        disadvantages: 'Complex',
        strengths: null,
        weaknesses: null,
        differentiators: null,
        marketPosition: null,
        features: null,
        gaps: null,
        marketShare: null,
        pricingSummary: null,
        featureGapVsUs: null
      }
    ],
    swotAnalysis: {
      strengths: ['Focus'],
      weaknesses: ['New'],
      opportunities: ['AI'],
      threats: ['Incumbents']
    },
    monetizationModel: {
      pricingStrategy: 'Freemium',
      revenueStreams: 'Subscriptions',
      rationale: null,
      proposedModels: null,
      recommendations: null,
      methodology: null
    },
    marketingStrategy: {
      channels: 'Content',
      messaging: 'Honest specs',
      goToMarket: 'Launch waitlist'
    },
    icpScorecard: null,
    disqualificationCriteria: null,
    gtmPlan: null,
    interviewScripts: null,
    positioningOnePager: null,
    searchTrends: null
  };

  const visibility = {
    strategySummary: 'GEO + SEO foundation',
    seoFoundation: {
      positioning: 'Living specs for builders',
      pillarTopics: ['spec-driven development'],
      targetIntents: ['how to write a product spec']
    },
    geoReadiness: {
      llmsTxt: 'Allow agents to cite Specifys',
      aiInfoTxt: 'Product facts',
      schemaGuidance: 'SoftwareApplication',
      jsonLd: null,
      metaTemplates: null
    },
    contentEngine: {
      editorialTracks: ['Guides'],
      publishingCadence: 'Weekly',
      authoritySignals: ['Case studies'],
      contentCalendar: null,
      contentBriefs: null
    },
    programmaticSeo: {
      templateFamilies: ['Use-case pages'],
      dataRequirements: ['Industry list'],
      qualityGuardrails: ['Human edit'],
      sampleUrlSets: null
    },
    launchChecklist: ['Ship llms.txt'],
    aiCitationFaq: null,
    technicalSeoChecklist: null
  };

  return {
    id: 'legacy-1',
    userId: 'user-a',
    title: 'TaskFlow',
    overview,
    technical,
    market,
    design: {
      visualStyleGuide: {
        colors: {
          primary: '#111',
          secondary: '#333',
          accent: '#f60',
          background: '#fff',
          text: '#000',
          success: null,
          warning: null,
          danger: null,
          muted: null,
          surface: null,
          border: null
        },
        colorHarmony: 'neutral',
        colorReasoning: 'calm',
        typography: {
          headings: 'Sans',
          body: 'Sans',
          captions: 'Sans',
          display: null,
          h1: null,
          h2: null,
          h3: null,
          bodyLg: null,
          bodyMd: null,
          bodySm: null,
          label: null
        },
        spacing: '8px',
        buttons: 'solid',
        animations: 'subtle',
        spacingScale: null,
        radiiScale: null,
        shadowScale: null,
        zIndexScale: null,
        themes: null
      },
      logoIconography: {
        logoConcepts: 'Wordmark',
        colorVersions: 'mono',
        iconSet: 'minimal',
        appIcon: { letters: 'TF', bgColor: '#111', description: 'Mark' }
      },
      uiLayout: {
        landingPage: 'Hero',
        dashboard: 'Board',
        navigation: 'Sidebar',
        responsiveDesign: 'Mobile first'
      },
      uxPrinciples: {
        userFlow: 'Create → organize → review',
        accessibility: 'WCAG AA',
        informationHierarchy: 'Board first'
      },
      componentInventory: null,
      screenLayouts: [
        {
          screenName: 'Board',
          layout: 'three-column',
          empty: 'Empty board CTA',
          loading: 'Skeleton columns',
          error: 'Retry banner',
          success: null
        }
      ],
      motionSpecs: null,
      toneOfVoice: null,
      microcopy: null,
      tokenExport: null
    },
    architecture: {
      executiveSummary: 'SPA talks to Express API backed by Firestore',
      systemBoundaries: 'Web only',
      logicalSystemArchitecture: { narrative: 'Client → API → DB', diagramMermaid: null },
      informationArchitecture: { narrative: 'Board centric', diagramMermaid: null },
      functionalArchitecture: { narrative: 'CRUD + digest', diagramMermaid: null },
      repositoryStructure: 'monorepo',
      coreFlows: { narrative: 'Create card', primarySequenceDiagramMermaid: null },
      integrationLandscape: { narrative: 'Email', diagramMermaid: null },
      deploymentTopology: { narrative: 'Cloud', diagramMermaid: null },
      nonFunctionalQuality: 'p95 < 300ms',
      observabilityOperability: 'Structured logs',
      securityArchitectureDeepDive: 'Firebase Auth',
      architectureDecisionLog: 'Firestore for speed',
      risksAndOpenDecisions: 'Realtime fanout',
      contextDiagramMermaid: null,
      containerDiagramMermaid: null,
      adrs: null,
      threatModel: null,
      sloSli: null,
      dataClassification: null,
      failureModes: null,
      repoToPromptsMap: null
    },
    visibility,
    prompts: { generated: true, fullPrompt: 'Build TaskFlow', contextSummary: 'MVP', integrationChecklist: [] },
    ...overrides
  };
}

module.exports = {
  createMemoryDb,
  authAs,
  withServer,
  request,
  deepMerge,
  buildValidSpecV2,
  buildLegacySpec
};
