'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateSpecV2Core,
  generateBriefAndRequirements,
  BRIEF_REQUIREMENTS_SCHEMA,
  SCREENS_SCHEMA,
  ARCHITECTURE_SCHEMA,
  API_CONTRACT_SCHEMA,
  TASKS_SCHEMA
} = require('./core-generator');
const { validateCrossLinks } = require('./cross-link-normalizer');

function mockStageResponses() {
  const calls = [];
  const responsesCreate = async (body) => {
    calls.push(body);
    const name = body.text?.format?.name;
    assert.equal(body.text.format.type, 'json_schema');
    assert.equal(body.text.format.strict, true);
    assert.equal(body.model, 'gpt-5.6-luna');

    if (name === 'spec_v2_brief_requirements') {
      return {
        output_text: JSON.stringify({
          brief: {
            title: 'RelayDesk',
            summary: 'Support desk for indie SaaS',
            problem: 'Ticket chaos',
            targetUsers: ['founders'],
            goals: ['triage fast'],
            nonGoals: ['full CRM'],
            successMetrics: ['first reply < 5m']
          },
          requirements: [
            {
              id: 'REQ-001',
              title: 'Inbox',
              description: 'Unified inbox',
              priority: 'must',
              category: 'functional',
              acceptanceCriteria: ['list tickets'],
              linkedScreenIds: [],
              linkedApiIds: [],
              linkedTaskIds: []
            },
            {
              id: 'REQ-002',
              title: 'Auth',
              description: 'Login',
              priority: 'must',
              category: 'security',
              acceptanceCriteria: ['login works'],
              linkedScreenIds: [],
              linkedApiIds: [],
              linkedTaskIds: []
            }
          ]
        })
      };
    }
    if (name === 'spec_v2_screens') {
      return {
        output_text: JSON.stringify({
          screens: [
            {
              id: 'SCR-001',
              name: 'Inbox',
              purpose: 'List tickets',
              route: '/inbox',
              requirementIds: ['REQ-001'],
              userFlowNextIds: ['SCR-002'],
              wireframe: {
                layout: 'sidebar-main',
                components: [
                  {
                    id: 'cmp-list',
                    type: 'list',
                    label: 'Tickets',
                    requirementIds: ['REQ-001'],
                    notes: ''
                  }
                ],
                states: ['default', 'loading', 'empty', 'error']
              }
            },
            {
              id: 'SCR-002',
              name: 'Login',
              purpose: 'Auth',
              route: '/login',
              requirementIds: ['REQ-002'],
              userFlowNextIds: [],
              wireframe: {
                layout: 'form',
                components: [
                  {
                    id: 'cmp-form',
                    type: 'form',
                    label: 'Login',
                    requirementIds: ['REQ-002'],
                    notes: ''
                  }
                ],
                states: ['default', 'error']
              }
            }
          ]
        })
      };
    }
    if (name === 'spec_v2_architecture') {
      return {
        output_text: JSON.stringify({
          summary: 'Web client + API + DB',
          stack: ['React', 'Node', 'Postgres'],
          nodes: [
            {
              id: 'web',
              name: 'Web',
              kind: 'frontend',
              description: 'UI',
              requirementIds: ['REQ-001']
            },
            {
              id: 'api',
              name: 'API',
              kind: 'backend',
              description: 'API',
              requirementIds: ['REQ-001', 'REQ-002']
            },
            {
              id: 'db',
              name: 'DB',
              kind: 'datastore',
              description: 'Store',
              requirementIds: ['REQ-001']
            }
          ],
          edges: [
            { from: 'web', to: 'api', protocol: 'https', label: 'JSON' },
            { from: 'api', to: 'db', protocol: 'sql', label: 'queries' }
          ],
          dataModels: [
            {
              name: 'Ticket',
              fields: [
                { name: 'id', type: 'uuid', required: true },
                { name: 'subject', type: 'string', required: true }
              ],
              relationships: []
            }
          ]
        })
      };
    }
    if (name === 'spec_v2_api_contract') {
      return {
        output_text: JSON.stringify({
          basePath: '/api/relay',
          authStrategy: 'bearer',
          endpoints: [
            {
              id: 'API-001',
              method: 'GET',
              path: '/api/relay/tickets',
              summary: 'List tickets',
              requirementIds: ['REQ-001'],
              requestSchema: '{}',
              responseSchema: '{"items":[]}',
              errorCodes: ['401']
            },
            {
              id: 'API-002',
              method: 'POST',
              path: '/api/relay/auth/login',
              summary: 'Login',
              requirementIds: ['REQ-002'],
              requestSchema: '{}',
              responseSchema: '{}',
              errorCodes: ['401']
            }
          ]
        })
      };
    }
    if (name === 'spec_v2_tasks') {
      return {
        output_text: JSON.stringify({
          tasks: [
            {
              id: 'TASK-001',
              title: 'Build inbox UI',
              description: 'Inbox list',
              phase: 'mvp',
              priority: 'must',
              requirementIds: ['REQ-001'],
              screenIds: ['SCR-001'],
              apiIds: ['API-001'],
              dependsOnTaskIds: [],
              acceptanceCriteria: ['renders list'],
              agentBriefSeed: {
                goal: 'inbox UI',
                targetFilesHint: ['src/inbox.tsx'],
                constraints: ['lean'],
                verificationSteps: ['open /inbox'],
                toolHints: { cursor: 'ui', claudeCode: 'ui', codex: 'ui' }
              }
            },
            {
              id: 'TASK-002',
              title: 'Auth API',
              description: 'Login',
              phase: 'foundation',
              priority: 'must',
              requirementIds: ['REQ-002'],
              screenIds: ['SCR-002'],
              apiIds: ['API-002'],
              dependsOnTaskIds: ['TASK-001'],
              acceptanceCriteria: ['token returned'],
              agentBriefSeed: {
                goal: 'auth',
                targetFilesHint: ['server/auth.js'],
                constraints: ['bearer'],
                verificationSteps: ['POST login'],
                toolHints: { cursor: 'auth', claudeCode: 'auth', codex: 'auth' }
              }
            }
          ]
        })
      };
    }
    throw new Error(`Unexpected schema name: ${name}`);
  };
  return { calls, responsesCreate };
}

describe('generateSpecV2Core offline fallback', () => {
  test('returns valid schemaVersion 2.0 graph with mode fallback', async () => {
    const spec = await generateSpecV2Core({
      idea: 'A habit tracker for remote teams',
      title: 'HabitLoop',
      offline: true
    });
    assert.equal(spec.schemaVersion, '2.0');
    assert.equal(spec.mode, 'fallback');
    assert.ok(spec.brief.title);
    assert.ok(spec.requirements.length >= 1);
    assert.ok(spec.screens.length >= 1);
    assert.ok(spec.architecture.nodes.length >= 1);
    assert.ok(spec.apiContract.endpoints.length >= 1);
    assert.ok(spec.tasks.length >= 1);
    assert.ok(spec.modelsUsed.includes('gpt-5.6-luna') || Array.isArray(spec.modelsUsed));
    assert.ok(spec.stageTimingsMs.stage1BriefRequirements >= 0);
    assert.ok(spec.stageTimingsMs.stage2Parallel >= 0);
    assert.ok(spec.stageTimingsMs.stage3Tasks >= 0);
    assert.ok(spec.normalizationReport);
    const validation = validateCrossLinks(spec);
    assert.equal(validation.valid, true);
  });

  test('does not include GTM fields from core pipeline', async () => {
    const spec = await generateSpecV2Core({
      idea: 'Note taking app',
      offline: true
    });
    assert.equal(spec.gtm, undefined);
  });
});

describe('generateSpecV2Core mocked OpenAI Responses API', () => {
  test('uses gpt-5.6-luna, structured outputs, and Stage 2 Promise.all parallelism', async () => {
    const { calls, responsesCreate } = mockStageResponses();
    const parallelMarkers = [];
    let inFlight = 0;
    let maxInFlight = 0;

    const trackingCreate = async (body) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const name = body.text?.format?.name;
      if (
        name === 'spec_v2_screens' ||
        name === 'spec_v2_architecture' ||
        name === 'spec_v2_api_contract'
      ) {
        parallelMarkers.push(name);
        await new Promise((r) => setTimeout(r, 20));
      }
      try {
        return await responsesCreate(body);
      } finally {
        inFlight -= 1;
      }
    };

    const spec = await generateSpecV2Core({
      idea: 'Support desk for indie SaaS',
      title: 'RelayDesk',
      responsesCreate: trackingCreate
    });

    assert.equal(spec.mode, 'ai');
    assert.equal(spec.schemaVersion, '2.0');
    assert.equal(spec.brief.title, 'RelayDesk');
    assert.ok(spec.requirements.some((r) => r.id === 'REQ-001'));
    assert.ok(spec.screens.some((s) => s.id === 'SCR-001'));
    assert.ok(spec.apiContract.endpoints.some((e) => e.id === 'API-001'));
    assert.ok(spec.tasks.some((t) => t.id === 'TASK-001'));

    // All calls use core model + json_schema strict
    assert.ok(calls.length >= 5);
    for (const body of calls) {
      assert.equal(body.model, 'gpt-5.6-luna');
      assert.equal(body.text.format.type, 'json_schema');
      assert.equal(body.text.format.strict, true);
    }

    // Stage 2 ran the three schemas
    assert.ok(parallelMarkers.includes('spec_v2_screens'));
    assert.ok(parallelMarkers.includes('spec_v2_architecture'));
    assert.ok(parallelMarkers.includes('spec_v2_api_contract'));
    // Parallelism: at least 2 stage-2 calls overlapped
    assert.ok(maxInFlight >= 2, `expected parallel stage2, maxInFlight=${maxInFlight}`);

    const validation = validateCrossLinks(spec);
    assert.equal(validation.valid, true);
  });

  test('stage schemas are strict objects with required keys', () => {
    assert.equal(BRIEF_REQUIREMENTS_SCHEMA.type, 'object');
    assert.equal(BRIEF_REQUIREMENTS_SCHEMA.additionalProperties, false);
    assert.ok(BRIEF_REQUIREMENTS_SCHEMA.required.includes('brief'));
    assert.ok(SCREENS_SCHEMA.required.includes('screens'));
    assert.ok(ARCHITECTURE_SCHEMA.required.includes('nodes'));
    assert.ok(API_CONTRACT_SCHEMA.required.includes('endpoints'));
    assert.ok(TASKS_SCHEMA.required.includes('tasks'));
  });
});

describe('generateBriefAndRequirements', () => {
  test('offline heuristic returns REQ ids and must/should/could priorities', async () => {
    const result = await generateBriefAndRequirements({
      idea: 'Budget planner',
      offline: true
    });
    assert.equal(result.mode, 'fallback');
    assert.ok(result.requirements.every((r) => /^REQ-\d{3}$/.test(r.id)));
    assert.ok(result.requirements.every((r) => ['must', 'should', 'could'].includes(r.priority)));
  });
});
