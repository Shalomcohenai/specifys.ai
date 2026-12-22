/**
 * Run: node --test backend/server/control-plane-ai/drift-detector.test.js
 */

'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  detectDrift,
  detectDriftHeuristic,
  normalizeAlert,
  normalizeDriftResult,
  SEVERITIES,
  DRIFT_TYPES
} = require('./drift-detector');

const SAMPLE_REQS = [
  {
    id: 'REQ-001',
    title: 'Email login',
    description: 'Users sign in with email and password',
    acceptanceCriteria: ['Valid email signs in', 'Invalid email shows error']
  },
  {
    id: 'REQ-002',
    title: 'Task assignee',
    description: 'Assignee is visible on list and detail',
    acceptanceCriteria: ['Assignee is visible on list and detail']
  }
];

const SAMPLE_TASKS = [
  {
    id: 'TASK-001',
    title: 'Implement email login',
    description: 'Build login form with email/password',
    requirementIds: ['REQ-001'],
    acceptanceCriteria: ['Valid email signs in'],
    status: 'in_progress',
    updatedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'TASK-002',
    title: 'Show assignee badge',
    description: 'Render assignee on list',
    requirementIds: ['REQ-002'],
    acceptanceCriteria: ['Assignee is visible on list and detail'],
    status: 'todo',
    staleDays: 3
  }
];

describe('drift-detector normalizeAlert / normalizeDriftResult', () => {
  test('normalizes malformed severity and driftType', () => {
    const alert = normalizeAlert({
      requirementId: 'req1',
      severity: 'critical',
      driftType: 'scope creep!!',
      reason: 'extra feature',
      suggestedAction: 'trim'
    });
    assert.equal(alert.requirementId, 'REQ-001');
    assert.equal(alert.severity, 'high');
    assert.equal(alert.driftType, 'scope_creep');
    assert.ok(SEVERITIES.includes(alert.severity));
    assert.ok(DRIFT_TYPES.includes(alert.driftType));
  });

  test('drops alerts without requirementId', () => {
    assert.equal(normalizeAlert({ severity: 'low', driftType: 'stale_task' }), null);
  });

  test('normalizeDriftResult dedupes and builds summary metadata', () => {
    const result = normalizeDriftResult(
      {
        alerts: [
          {
            requirementId: 'REQ-001',
            severity: 'high',
            driftType: 'missing_criteria',
            reason: 'x',
            suggestedAction: 'y'
          },
          {
            requirementId: 'REQ-001',
            severity: 'high',
            driftType: 'missing_criteria',
            reason: 'x',
            suggestedAction: 'y'
          },
          { severity: 'nope' }
        ],
        summary: 'custom'
      },
      { requirementCount: 2, taskCount: 1, source: 'test' }
    );
    assert.equal(result.alerts.length, 1);
    assert.equal(result.summary.alertCount, 1);
    assert.equal(result.summary.bySeverity.high, 1);
    assert.equal(result.summary.source, 'test');
    assert.equal(result.summary.text, 'custom');
  });
});

describe('drift-detector heuristic paths', () => {
  test('detects missing_criteria when requirement has no linked tasks', () => {
    const result = detectDriftHeuristic({
      requirements: SAMPLE_REQS,
      tasks: [],
      evidence: null
    });
    assert.ok(result.alerts.some((a) => a.driftType === 'missing_criteria'));
    assert.equal(result.summary.source, 'heuristic');
  });

  test('detects stale_task for aging incomplete work', () => {
    const result = detectDriftHeuristic({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS
    });
    const stale = result.alerts.filter((a) => a.driftType === 'stale_task');
    assert.ok(stale.length >= 1);
    assert.equal(stale[0].requirementId, 'REQ-001');
    assert.ok(['medium', 'high'].includes(stale[0].severity));
  });

  test('detects scope_creep from unrelated PR evidence', () => {
    const result = detectDriftHeuristic({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      evidence: {
        prSummary:
          'Rewrite billing invoices crypto wallet NFT marketplace auction engine payments ledger',
        changedFiles: ['src/billing/nft-auction.js', 'src/crypto/wallet.ts']
      }
    });
    assert.ok(result.alerts.some((a) => a.driftType === 'scope_creep'));
  });

  test('detects architecture_mismatch when stack diverges', () => {
    const result = detectDriftHeuristic({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      architectureSummary: 'Next.js frontend with Node API and Postgres database',
      evidence: {
        agentNotes: 'Migrating everything to Django python mongo redis kubernetes stack instead',
        changedFiles: ['django_app/settings.py', 'mongo_models.py']
      }
    });
    assert.ok(result.alerts.some((a) => a.driftType === 'architecture_mismatch'));
  });

  test('missing acceptance criterion on linked task surfaces missing_criteria', () => {
    const result = detectDriftHeuristic({
      requirements: [
        {
          id: 'REQ-010',
          title: 'Notifications',
          description: 'Email notifications',
          acceptanceCriteria: ['User receives email within 5 minutes', 'Opt-out is honored']
        }
      ],
      tasks: [
        {
          id: 'TASK-010',
          title: 'Basic notify stub',
          description: 'placeholder',
          requirementIds: ['REQ-010'],
          acceptanceCriteria: []
        }
      ],
      evidence: ''
    });
    assert.ok(result.alerts.some((a) => a.driftType === 'missing_criteria'));
  });

  test('empty inputs produce zero alerts safely', () => {
    const result = detectDriftHeuristic({});
    assert.deepEqual(result.alerts, []);
    assert.equal(result.summary.alertCount, 0);
  });
});

describe('drift-detector OpenAI + fallback', () => {
  test('happy path uses mocked Responses client and gpt-5-mini', async () => {
    let seenModel = null;
    const client = {
      async createJsonResponse(opts) {
        seenModel = opts.model;
        assert.equal(opts.schemaName, 'drift_alerts');
        return {
          alerts: [
            {
              requirementId: 'REQ-001',
              severity: 'medium',
              driftType: 'missing_criteria',
              reason: 'Invalid email error path not covered',
              suggestedAction: 'Add error-state test'
            }
          ],
          summary: 'One gap found'
        };
      }
    };

    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      client
    });
    assert.equal(seenModel, 'gpt-5-mini');
    assert.equal(result.summary.source, 'openai');
    assert.equal(result.alerts.length, 1);
    assert.equal(result.alerts[0].driftType, 'missing_criteria');
  });

  test('malformed LLM output is normalized (never returns invalid severity/type)', async () => {
    const client = {
      async createJsonResponse() {
        return {
          alerts: [
            {
              requirementId: 'REQ-002',
              severity: 'SUPER_HIGH',
              driftType: 'weird_thing',
              reason: 'odd',
              suggestedAction: 'fix'
            }
          ],
          summary: 'normalized'
        };
      }
    };
    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      client
    });
    assert.equal(result.alerts[0].severity, 'medium');
    assert.ok(DRIFT_TYPES.includes(result.alerts[0].driftType));
  });

  test('offline / disabled falls back to heuristic', async () => {
    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: [],
      offline: true
    });
    assert.equal(result.summary.source, 'heuristic');
    assert.ok(result.alerts.length >= 1);
  });

  test('invalid client failure falls back to heuristic', async () => {
    const client = {
      async createJsonResponse() {
        throw new Error('network down');
      }
    };
    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      evidence: {
        prSummary: 'shipping NFT auction marketplace billing crypto wallets ledger engine'
      },
      client
    });
    assert.equal(result.summary.source, 'heuristic');
  });

  test('preferHeuristic skips OpenAI entirely', async () => {
    let called = false;
    const client = {
      async createJsonResponse() {
        called = true;
        return { alerts: [], summary: 'should not run' };
      }
    };
    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: [],
      client,
      preferHeuristic: true
    });
    assert.equal(called, false);
    assert.equal(result.summary.source, 'heuristic');
  });

  test('responses.create transport path works', async () => {
    const client = {
      responses: {
        async create(body) {
          assert.equal(body.model, 'gpt-5-mini');
          assert.equal(body.text.format.type, 'json_schema');
          return {
            output_text: JSON.stringify({
              alerts: [],
              summary: 'clean'
            })
          };
        }
      }
    };
    const result = await detectDrift({
      requirements: SAMPLE_REQS,
      tasks: SAMPLE_TASKS,
      client
    });
    assert.equal(result.summary.source, 'openai');
    assert.equal(result.alerts.length, 0);
  });
});
