'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeCrossLinks,
  validateCrossLinks,
  canonicalizeId
} = require('./cross-link-normalizer');

function baseSpec(overrides = {}) {
  return {
    brief: {
      title: 'Demo',
      summary: 'Demo summary',
      problem: 'Problem',
      targetUsers: ['builders'],
      goals: ['ship'],
      nonGoals: ['bloat'],
      successMetrics: ['mvp']
    },
    requirements: [
      {
        id: 'REQ-001',
        title: 'Core journey',
        description: 'Primary workflow',
        priority: 'must',
        category: 'functional',
        acceptanceCriteria: ['works'],
        linkedScreenIds: [],
        linkedApiIds: [],
        linkedTaskIds: []
      },
      {
        id: 'REQ-002',
        title: 'Auth',
        description: 'Login and session',
        priority: 'must',
        category: 'security',
        acceptanceCriteria: ['login works'],
        linkedScreenIds: [],
        linkedApiIds: [],
        linkedTaskIds: []
      }
    ],
    screens: [
      {
        id: 'SCR-001',
        name: 'Home',
        purpose: 'Landing',
        route: '/',
        requirementIds: ['REQ-001'],
        userFlowNextIds: ['SCR-002'],
        wireframe: {
          layout: 'single-column',
          components: [{ id: 'c1', type: 'button', label: 'Go', requirementIds: ['REQ-001'] }],
          states: ['default']
        }
      },
      {
        id: 'SCR-002',
        name: 'Login',
        purpose: 'Auth',
        route: '/login',
        requirementIds: ['REQ-002'],
        userFlowNextIds: [],
        wireframe: { layout: 'form', components: [], states: ['default'] }
      }
    ],
    architecture: {
      summary: 'Web + API + DB',
      stack: ['web', 'api', 'db'],
      nodes: [
        { id: 'web', name: 'Web', kind: 'frontend', description: 'UI', requirementIds: ['REQ-001'] },
        { id: 'api', name: 'API', kind: 'backend', description: 'API', requirementIds: ['REQ-002'] }
      ],
      edges: [{ from: 'web', to: 'api', protocol: 'https', label: 'JSON' }],
      dataModels: []
    },
    apiContract: {
      basePath: '/api',
      authStrategy: 'bearer',
      endpoints: [
        {
          id: 'API-001',
          method: 'POST',
          path: '/api/login',
          summary: 'Login',
          requirementIds: ['REQ-002'],
          requestSchema: '{}',
          responseSchema: '{}',
          errorCodes: ['401']
        }
      ]
    },
    tasks: [
      {
        id: 'TASK-001',
        title: 'Build home',
        description: 'Home page',
        phase: 'mvp',
        priority: 'must',
        requirementIds: ['REQ-001'],
        screenIds: ['SCR-001'],
        apiIds: [],
        dependsOnTaskIds: [],
        acceptanceCriteria: ['renders'],
        agentBriefSeed: {
          goal: 'home',
          targetFilesHint: [],
          constraints: [],
          verificationSteps: [],
          toolHints: { cursor: '', claudeCode: '', codex: '' }
        }
      }
    ],
    ...overrides
  };
}

describe('canonicalizeId', () => {
  test('normalizes non-canonical ids to PREFIX-###', () => {
    assert.equal(canonicalizeId('req-1', 'REQ'), 'REQ-001');
    assert.equal(canonicalizeId('SCR1', 'SCR'), 'SCR-001');
    assert.equal(canonicalizeId('api_12', 'API'), 'API-012');
    assert.equal(canonicalizeId('TASK-7', 'TASK'), 'TASK-007');
  });
});

describe('normalizeCrossLinks', () => {
  test('sets schemaVersion 2.0 and syncs bidirectional links', () => {
    const { specV2, report } = normalizeCrossLinks(baseSpec());
    assert.equal(specV2.schemaVersion, '2.0');
    assert.equal(report.valid, true);
    const req1 = specV2.requirements.find((r) => r.id === 'REQ-001');
    assert.deepEqual(req1.linkedScreenIds, ['SCR-001']);
    assert.ok(req1.linkedTaskIds.includes('TASK-001'));
    const req2 = specV2.requirements.find((r) => r.id === 'REQ-002');
    assert.deepEqual(req2.linkedApiIds, ['API-001']);
    assert.deepEqual(req2.linkedScreenIds, ['SCR-002']);
  });

  test('canonicalizes non-canonical entity ids (req-1 → REQ-001)', () => {
    const messy = baseSpec({
      requirements: [
        {
          id: 'req-1',
          title: 'Core',
          description: 'Core',
          priority: 'must',
          category: 'functional',
          acceptanceCriteria: [],
          linkedScreenIds: [],
          linkedApiIds: [],
          linkedTaskIds: []
        }
      ],
      screens: [
        {
          id: 'scr-1',
          name: 'Home',
          purpose: 'Home',
          route: '/',
          requirementIds: ['req-1'],
          userFlowNextIds: [],
          wireframe: { layout: 'single-column', components: [], states: ['default'] }
        }
      ],
      tasks: [],
      apiContract: { basePath: '/api', authStrategy: 'bearer', endpoints: [] }
    });
    const { specV2, report } = normalizeCrossLinks(messy);
    assert.equal(specV2.requirements[0].id, 'REQ-001');
    assert.equal(specV2.screens[0].id, 'SCR-001');
    assert.deepEqual(specV2.screens[0].requirementIds, ['REQ-001']);
    assert.ok(report.canonicalIdMap['req-1'] === 'REQ-001' || report.canonicalIdMap['REQ-001']);
  });

  test('strips hallucinated requirement ids and dangling userFlowNextIds', () => {
    const dirty = baseSpec({
      screens: [
        {
          id: 'SCR-001',
          name: 'Home',
          purpose: 'Landing',
          route: '/',
          requirementIds: ['REQ-001', 'REQ-999', 'HALLUC'],
          userFlowNextIds: ['SCR-002', 'SCR-999'],
          wireframe: {
            layout: 'single-column',
            components: [
              { id: 'c1', type: 'button', label: 'Go', requirementIds: ['REQ-001', 'REQ-888'] }
            ],
            states: ['default']
          }
        },
        {
          id: 'SCR-002',
          name: 'Login',
          purpose: 'Auth',
          route: '/login',
          requirementIds: ['REQ-002'],
          userFlowNextIds: [],
          wireframe: { layout: 'form', components: [], states: ['default'] }
        }
      ]
    });
    const { specV2, report } = normalizeCrossLinks(dirty);
    assert.deepEqual(specV2.screens[0].requirementIds, ['REQ-001']);
    assert.deepEqual(specV2.screens[0].userFlowNextIds, ['SCR-002']);
    assert.deepEqual(specV2.screens[0].wireframe.components[0].requirementIds, ['REQ-001']);
    assert.ok(report.removedOrphans.some((x) => x.includes('REQ-999') || x.includes('SCR-999')));
  });

  test('removes self-referential task dependencies', () => {
    const dirty = baseSpec({
      tasks: [
        {
          id: 'TASK-001',
          title: 'Loop',
          description: 'Self dep',
          phase: 'mvp',
          priority: 'must',
          requirementIds: ['REQ-001'],
          screenIds: ['SCR-001'],
          apiIds: [],
          dependsOnTaskIds: ['TASK-001', 'TASK-999'],
          acceptanceCriteria: [],
          agentBriefSeed: {
            goal: 'x',
            targetFilesHint: [],
            constraints: [],
            verificationSteps: [],
            toolHints: { cursor: '', claudeCode: '', codex: '' }
          }
        }
      ]
    });
    const { specV2, report } = normalizeCrossLinks(dirty);
    assert.deepEqual(specV2.tasks[0].dependsOnTaskIds, []);
    assert.ok(report.removedOrphans.some((x) => x.includes('self') || x.includes('TASK-999')));
  });

  test('strips invalid architecture edges and heals orphan screen to a REQ', () => {
    const dirty = baseSpec({
      screens: [
        {
          id: 'SCR-001',
          name: 'Orphan screen about auth login',
          purpose: 'login auth session',
          route: '/login',
          requirementIds: [],
          userFlowNextIds: [],
          wireframe: { layout: 'form', components: [], states: ['default'] }
        }
      ],
      architecture: {
        summary: 'x',
        stack: [],
        nodes: [
          { id: 'web', name: 'Web', kind: 'frontend', description: 'UI', requirementIds: ['REQ-001'] },
          { id: 'api', name: 'API', kind: 'backend', description: 'API', requirementIds: ['REQ-002'] }
        ],
        edges: [
          { from: 'web', to: 'api', protocol: 'https', label: 'ok' },
          { from: 'web', to: 'missing', protocol: 'https', label: 'bad' }
        ],
        dataModels: []
      }
    });
    const { specV2, report } = normalizeCrossLinks(dirty);
    assert.equal(specV2.architecture.edges.length, 1);
    assert.ok(specV2.screens[0].requirementIds.length >= 1);
    assert.ok(report.healedLinks.length >= 1 || report.removedOrphans.length >= 1);
  });

  test('0-orphan guarantee: every SCR/API/TASK references a valid REQ when requirements exist', () => {
    const dirty = baseSpec({
      screens: [
        {
          id: 'SCR-001',
          name: 'Home',
          purpose: 'Landing',
          route: '/',
          requirementIds: [],
          userFlowNextIds: [],
          wireframe: { layout: 'single-column', components: [], states: ['default'] }
        }
      ],
      apiContract: {
        basePath: '/api',
        authStrategy: 'bearer',
        endpoints: [
          {
            id: 'API-001',
            method: 'GET',
            path: '/api/items',
            summary: 'List',
            requirementIds: [],
            requestSchema: '{}',
            responseSchema: '{}',
            errorCodes: []
          }
        ]
      },
      tasks: [
        {
          id: 'TASK-001',
          title: 'Do work',
          description: 'Work',
          phase: 'mvp',
          priority: 'must',
          requirementIds: [],
          screenIds: [],
          apiIds: [],
          dependsOnTaskIds: [],
          acceptanceCriteria: [],
          agentBriefSeed: {
            goal: 'x',
            targetFilesHint: [],
            constraints: [],
            verificationSteps: [],
            toolHints: { cursor: '', claudeCode: '', codex: '' }
          }
        }
      ]
    });
    const { specV2 } = normalizeCrossLinks(dirty);
    assert.ok(specV2.screens[0].requirementIds.every((id) => /^REQ-\d{3}$/.test(id)));
    assert.ok(specV2.screens[0].requirementIds.length >= 1);
    assert.ok(specV2.apiContract.endpoints[0].requirementIds.length >= 1);
    assert.ok(specV2.tasks[0].requirementIds.length >= 1);
    const validation = validateCrossLinks(specV2);
    assert.equal(validation.valid, true);
  });
});
