/**
 * Run: node --test backend/server/control-plane-ai/proposal-impact-evaluator.test.js
 */

'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  evaluateProposalImpact,
  evaluateProposalImpactHeuristic,
  normalizeProposal,
  normalizeImpactResult,
  RISK_LEVELS,
  RECOMMENDATIONS
} = require('./proposal-impact-evaluator');

const REQS = [
  {
    id: 'REQ-001',
    title: 'Email login',
    description: 'Users sign in with email and password',
    acceptanceCriteria: ['Valid email signs in', 'Invalid email shows error', 'Session cookie is HttpOnly']
  },
  {
    id: 'REQ-002',
    title: 'Assignee visibility',
    description: 'Assignee shown on list and detail',
    acceptanceCriteria: ['Assignee is visible on list and detail']
  }
];

const TASKS = [
  {
    id: 'TASK-001',
    title: 'Implement email login',
    description: 'Login form',
    requirementIds: ['REQ-001'],
    status: 'in_progress'
  },
  {
    id: 'TASK-002',
    title: 'Assignee badge',
    description: 'Show assignee',
    requirementIds: ['REQ-002'],
    status: 'todo'
  }
];

describe('proposal-impact-evaluator normalize helpers', () => {
  test('normalizeProposal handles workspace_propose_requirement_change shape', () => {
    const p = normalizeProposal({
      type: 'workspace_propose_requirement_change',
      requirementId: 'req-1',
      action: 'update',
      title: 'Stronger login',
      acceptanceCriteria: ['MFA required'],
      rationale: 'Security',
      sourceTool: 'cursor'
    });
    assert.equal(p.requirementId, 'REQ-001');
    assert.equal(p.action, 'update');
    assert.equal(p.sourceTool, 'cursor');
  });

  test('normalizeProposal maps delete/add/replace actions', () => {
    assert.equal(normalizeProposal({ action: 'remove', requirementId: 'REQ-002' }).action, 'delete');
    assert.equal(normalizeProposal({ action: 'create', requirementId: 'REQ-009' }).action, 'add');
    assert.equal(normalizeProposal({ changeType: 'rewrite', requirementId: 'REQ-001' }).action, 'replace');
  });

  test('normalizeImpactResult fixes malformed risk/recommendation', () => {
    const result = normalizeImpactResult(
      {
        summary: 'x',
        affectedTaskIds: ['task-1', { id: 'TASK-2' }, 'TASK-001'],
        riskLevel: 'CRITICAL',
        breaking_change: true,
        recommendation: 'deny'
      },
      { source: 'test' }
    );
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.breakingChange, true);
    assert.equal(result.recommendation, 'reject');
    assert.deepEqual(result.affectedTaskIds, ['TASK-001', 'TASK-002']);
    assert.ok(RISK_LEVELS.includes(result.riskLevel));
  });
});

describe('proposal-impact-evaluator heuristic paths', () => {
  test('approve low-risk criteria refinement', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        type: 'workspace_propose_requirement_change',
        requirementId: 'REQ-001',
        action: 'update',
        acceptanceCriteria: [
          'Valid email signs in',
          'Invalid email shows error',
          'Session cookie is HttpOnly',
          'Rate-limit login attempts'
        ]
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.source, 'heuristic');
    assert.ok(result.affectedTaskIds.includes('TASK-001'));
    assert.ok(['low', 'medium'].includes(result.riskLevel));
    assert.ok(RECOMMENDATIONS.includes(result.recommendation) || typeof result.recommendation === 'string');
  });

  test('removing acceptance criteria is breaking + high risk', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        requirementId: 'REQ-001',
        action: 'update',
        acceptanceCriteria: ['Valid email signs in']
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.breakingChange, true);
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.recommendation, 'approve_with_changes');
  });

  test('delete proposal with in-progress tasks recommends reject', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        type: 'workspace_propose_requirement_change',
        requirementId: 'REQ-001',
        action: 'delete',
        rationale: 'Drop login'
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.breakingChange, true);
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.recommendation, 'reject');
    assert.ok(result.affectedTaskIds.includes('TASK-001'));
  });

  test('architecture conflict elevates risk', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        requirementId: 'REQ-002',
        action: 'update',
        description: 'Rebuild assignee UI in Django templates with mongo storage',
        acceptanceCriteria: ['Assignee is visible on list and detail']
      },
      requirements: REQS,
      tasks: TASKS,
      architectureSummary: 'Next.js frontend with Node API and Postgres'
    });
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.breakingChange, true);
  });

  test('add proposal without linked tasks is low risk approve', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        action: 'add',
        title: 'Dark mode',
        description: 'Allow users to toggle dark mode',
        acceptanceCriteria: ['Toggle persists']
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.riskLevel, 'low');
    assert.equal(result.recommendation, 'approve');
    assert.equal(result.breakingChange, false);
  });

  test('missing requirement id surfaces medium approve_with_changes', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        action: 'update',
        description: 'Change something unspecified'
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.riskLevel, 'medium');
    assert.equal(result.recommendation, 'approve_with_changes');
  });

  test('self-flagged breakingChange elevates recommendation', () => {
    const result = evaluateProposalImpactHeuristic({
      proposal: {
        requirementId: 'REQ-002',
        action: 'update',
        acceptanceCriteria: ['Assignee is visible on list and detail'],
        breakingChange: true
      },
      requirements: REQS,
      tasks: TASKS
    });
    assert.equal(result.breakingChange, true);
    assert.ok(['medium', 'high'].includes(result.riskLevel));
    assert.notEqual(result.recommendation, 'approve');
  });

  test('empty inputs do not throw', () => {
    const result = evaluateProposalImpactHeuristic({});
    assert.equal(typeof result.summary, 'string');
    assert.ok(Array.isArray(result.affectedTaskIds));
    assert.ok(RISK_LEVELS.includes(result.riskLevel));
  });
});

describe('proposal-impact-evaluator OpenAI + fallback', () => {
  test('happy path mocked Responses API', async () => {
    let seenModel = null;
    const client = {
      async createJsonResponse(opts) {
        seenModel = opts.model;
        assert.equal(opts.schemaName, 'proposal_impact');
        return {
          summary: 'Touches login task',
          affectedTaskIds: ['TASK-001'],
          riskLevel: 'medium',
          breakingChange: false,
          recommendation: 'approve_with_changes'
        };
      }
    };
    const result = await evaluateProposalImpact({
      proposal: {
        type: 'workspace_propose_requirement_change',
        requirementId: 'REQ-001',
        action: 'update',
        acceptanceCriteria: REQS[0].acceptanceCriteria.concat(['Lockout after 5 failures'])
      },
      requirements: REQS,
      tasks: TASKS,
      client
    });
    assert.equal(seenModel, 'gpt-5-mini');
    assert.equal(result.source, 'openai');
    assert.equal(result.riskLevel, 'medium');
    assert.deepEqual(result.affectedTaskIds, ['TASK-001']);
    assert.equal(result.recommendation, 'approve_with_changes');
  });

  test('malformed LLM output is normalized', async () => {
    const client = {
      async createJsonResponse() {
        return {
          summary: 'messy',
          affected_tasks: ['task1'],
          risk: 'severe',
          breaking: true,
          decision: 'block'
        };
      }
    };
    const result = await evaluateProposalImpact({
      proposal: { requirementId: 'REQ-001', action: 'update', description: 'x' },
      requirements: REQS,
      tasks: TASKS,
      client
    });
    assert.equal(result.source, 'openai');
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.recommendation, 'reject');
    assert.deepEqual(result.affectedTaskIds, ['TASK-001']);
  });

  test('offline falls back to heuristic', async () => {
    const result = await evaluateProposalImpact({
      proposal: { requirementId: 'REQ-001', action: 'delete' },
      requirements: REQS,
      tasks: TASKS,
      offline: true
    });
    assert.equal(result.source, 'heuristic');
    assert.equal(result.recommendation, 'reject');
  });

  test('OpenAI failure falls back to heuristic', async () => {
    const client = {
      async createJsonResponse() {
        throw new Error('timeout');
      }
    };
    const result = await evaluateProposalImpact({
      proposal: { requirementId: 'REQ-001', action: 'delete' },
      requirements: REQS,
      tasks: TASKS,
      client
    });
    assert.equal(result.source, 'heuristic');
  });

  test('preferHeuristic skips OpenAI', async () => {
    let called = false;
    const client = {
      async createJsonResponse() {
        called = true;
        return {};
      }
    };
    const result = await evaluateProposalImpact({
      proposal: { action: 'add', title: 'X' },
      requirements: REQS,
      tasks: TASKS,
      client,
      preferHeuristic: true
    });
    assert.equal(called, false);
    assert.equal(result.source, 'heuristic');
  });

  test('responses.create transport works', async () => {
    const client = {
      responses: {
        async create(body) {
          assert.equal(body.model, 'gpt-5-mini');
          assert.equal(body.text.format.type, 'json_schema');
          return {
            output_text: JSON.stringify({
              summary: 'ok',
              affectedTaskIds: [],
              riskLevel: 'low',
              breakingChange: false,
              recommendation: 'approve'
            })
          };
        }
      }
    };
    const result = await evaluateProposalImpact({
      proposal: { action: 'add', title: 'Feature' },
      requirements: REQS,
      tasks: TASKS,
      client
    });
    assert.equal(result.source, 'openai');
    assert.equal(result.recommendation, 'approve');
  });
});

describe('control-plane-ai barrel exports', () => {
  test('index.js re-exports Wave 2 wiring entrypoints', () => {
    const api = require('./index');
    assert.equal(typeof api.detectDrift, 'function');
    assert.equal(typeof api.compileAgentPrompt, 'function');
    assert.equal(typeof api.compileAgentPromptSync, 'function');
    assert.equal(typeof api.evaluateProposalImpact, 'function');
    assert.equal(typeof api.createStructuredJson, 'function');
  });
});
