'use strict';

/**
 * Sprint 5 Wave 1 — control-plane AI route wiring tests.
 * Covers drift-scan, compile-prompt, and proposeRequirementChange impactAnalysis.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  createControlPlaneRouter,
  createWorkspaceService
} = require('./index');
const { createMemoryDb, authAs, withServer, request } = require('./test-helpers');

const UID = 'user-owner';
const SPEC = 'spec-alpha';

function seedLegacySpec(db, overrides = {}) {
  db._store.set(`specs/${SPEC}`, {
    userId: UID,
    title: 'Legacy Spec',
    overview: {
      epics: [
        {
          id: 'E1',
          name: 'Auth',
          stories: [
            {
              id: 'REQ-001',
              title: 'Login',
              description: 'Users can log in',
              acceptanceCriteria: ['Email login works']
            }
          ]
        }
      ]
    },
    tasks: [
      {
        id: 'TASK-001',
        title: 'Implement login',
        status: 'todo',
        requirementId: 'REQ-001'
      }
    ],
    ...overrides
  });
}

describe('control-plane AI routes', () => {
  let db;
  let router;
  let driftCalls;
  let compileCalls;

  beforeEach(() => {
    driftCalls = [];
    compileCalls = [];
    db = createMemoryDb();
    seedLegacySpec(db);

    // Seed a specV2/current for architecture summary enrichment.
    db._store.set(`specs/${SPEC}/specV2/current`, {
      schemaVersion: '2.0',
      version: 1,
      brief: { vision: 'Auth product' },
      architecture: { summary: 'Next.js + Firestore', nodes: [], edges: [], dataModels: [] },
      requirements: [
        {
          id: 'REQ-001',
          title: 'Login',
          userStory: 'As a user I can log in',
          acceptanceCriteria: ['Email login works'],
          status: 'approved',
          linkedScreenIds: [],
          linkedApiIds: [],
          linkedTaskIds: ['TASK-001']
        }
      ],
      tasks: [
        {
          id: 'TASK-001',
          title: 'Implement login',
          description: 'Build login form',
          status: 'todo',
          linkedReqIds: ['REQ-001'],
          linkedScreenIds: [],
          linkedApiIds: [],
          agentBriefSeed: 'Implement login'
        }
      ],
      screens: [],
      apiContract: { endpoints: [] },
      goToMarket: null
    });

    router = createControlPlaneRouter({
      db,
      authMiddleware: authAs(UID),
      detectDrift: async (input) => {
        driftCalls.push(input);
        return {
          alerts: [
            {
              requirementId: 'REQ-001',
              severity: 'high',
              driftType: 'missing_criteria',
              reason: 'No linked implementation notes',
              suggestedAction: 'Add agent notes or update AC'
            }
          ],
          summary: {
            text: '1 alert',
            alertCount: 1,
            source: 'test'
          }
        };
      },
      compileAgentPrompt: async (input) => {
        compileCalls.push(input);
        return {
          executionBrief: `# TASK-001\nREQ-001\nUse ${input.codingTool}`,
          rulesFile: {
            path: '.cursor/rules/specifys.mdc',
            format: 'mdc',
            cursorRulesPath: '.cursor/rules/specifys.mdc',
            mdcContent: '---\ndescription: test\n---\n\n# Rules\n',
            content: '---\ndescription: test\n---\n\n# Rules\n'
          },
          meta: {
            codingTool: input.codingTool,
            taskId: 'TASK-001',
            tokenEstimate: 42,
            source: 'deterministic'
          }
        };
      }
    });
  });

  test('POST /workspace/:specId/drift-scan requires auth + ownership and persists alerts', async () => {
    await withServer(router, async (base) => {
      const noAuth = await request(base, 'POST', `/api/v2/workspace/${SPEC}/drift-scan`, {
        body: {}
      });
      assert.equal(noAuth.status, 401);

      db._store.set('specs/foreign', { userId: 'other', title: 'Nope' });
      const forbidden = await request(base, 'POST', '/api/v2/workspace/foreign/drift-scan', {
        token: 'firebase',
        body: {}
      });
      assert.equal(forbidden.status, 403);

      const res = await request(base, 'POST', `/api/v2/workspace/${SPEC}/drift-scan`, {
        token: 'firebase',
        body: { offline: true }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.ok(Array.isArray(res.json.driftAlerts));
      assert.equal(res.json.driftAlerts.length, 1);
      assert.equal(res.json.driftAlerts[0].requirementId, 'REQ-001');
      assert.equal(res.json.driftAlerts[0].status, 'open');
      assert.ok(res.json.workspace.driftAlerts.length >= 1);
      assert.ok(res.json.snapshot.id);
      assert.equal(driftCalls.length, 1);
      assert.match(String(driftCalls[0].architectureSummary || ''), /Next\.js/);

      const versions = [...db._store.keys()].filter((k) =>
        k.startsWith(`specs/${SPEC}/versions/`)
      );
      assert.ok(versions.length >= 2);
    });
  });

  test('POST /workspace/:specId/tasks/:taskId/compile-prompt returns prompt + mdc + tokens', async () => {
    await withServer(router, async (base) => {
      const badTool = await request(
        base,
        'POST',
        `/api/v2/workspace/${SPEC}/tasks/TASK-001/compile-prompt`,
        { token: 'firebase', body: { codingTool: 'windsurf' } }
      );
      assert.equal(badTool.status, 400);

      const missing = await request(
        base,
        'POST',
        `/api/v2/workspace/${SPEC}/tasks/TASK-999/compile-prompt`,
        { token: 'firebase', body: { codingTool: 'cursor' } }
      );
      assert.equal(missing.status, 404);

      for (const codingTool of ['cursor', 'claude-code', 'codex']) {
        const res = await request(
          base,
          'POST',
          `/api/v2/workspace/${SPEC}/tasks/TASK-001/compile-prompt`,
          { token: 'firebase', body: { codingTool } }
        );
        assert.equal(res.status, 200, codingTool);
        assert.equal(res.json.success, true);
        assert.equal(res.json.codingTool, codingTool);
        assert.match(res.json.prompt, /TASK-001/);
        assert.ok(typeof res.json.cursorRulesMdc === 'string');
        assert.equal(res.json.tokenEstimate, 42);
      }
      assert.equal(compileCalls.length, 3);
    });
  });
});

describe('proposeRequirementChange impactAnalysis', () => {
  let db;

  beforeEach(() => {
    db = createMemoryDb();
    seedLegacySpec(db);
  });

  test('attaches impactAnalysis from injectable evaluator', async () => {
    const workspace = createWorkspaceService({
      db,
      evaluateProposalImpact: async () => ({
        summary: 'Touches login task',
        affectedTaskIds: ['TASK-001'],
        riskLevel: 'medium',
        breakingChange: false,
        recommendation: 'approve_with_changes',
        source: 'test'
      })
    });

    // Migrate first
    await workspace.getWorkspace(SPEC, UID);
    const result = await workspace.proposeRequirementChange(
      SPEC,
      UID,
      {
        requirementId: 'REQ-001',
        proposedTitle: 'Login v2',
        reason: 'Clearer AC'
      },
      'mcp'
    );

    assert.equal(result.proposal.status, 'pending');
    assert.ok(result.proposal.impactAnalysis);
    assert.equal(result.proposal.impactAnalysis.source, 'test');
    assert.deepEqual(result.proposal.impactAnalysis.affectedTaskIds, ['TASK-001']);
    assert.equal(result.requirementUnchanged.title, 'Login');
  });

  test('never blocks proposal when evaluator throws (offline fallback)', async () => {
    const workspace = createWorkspaceService({
      db,
      evaluateProposalImpact: async () => {
        throw new Error('OPENAI_API_KEY missing');
      },
      evaluateProposalImpactHeuristic: () => {
        throw new Error('heuristic also failed');
      }
    });

    await workspace.getWorkspace(SPEC, UID);
    const result = await workspace.proposeRequirementChange(
      SPEC,
      UID,
      {
        requirementId: 'REQ-001',
        proposedTitle: 'Still pending',
        reason: 'Must not fail'
      },
      'ide'
    );

    assert.equal(result.proposal.status, 'pending');
    assert.ok(result.proposal.impactAnalysis);
    assert.equal(result.proposal.impactAnalysis.source, 'offline-fallback');
    assert.match(result.proposal.impactAnalysis.error || '', /heuristic also failed|OPENAI/);
  });

  test('uses heuristic fallback when AI throws but heuristic succeeds', async () => {
    const workspace = createWorkspaceService({
      db,
      evaluateProposalImpact: async () => {
        throw new Error('transient 429');
      },
      evaluateProposalImpactHeuristic: () => ({
        summary: 'Heuristic risk',
        affectedTaskIds: ['TASK-001'],
        riskLevel: 'high',
        breakingChange: true,
        recommendation: 'reject',
        source: 'heuristic'
      })
    });

    await workspace.getWorkspace(SPEC, UID);
    const result = await workspace.proposeRequirementChange(
      SPEC,
      UID,
      { requirementId: 'REQ-001', proposedTitle: 'Risky', reason: 'break AC' },
      'mcp'
    );

    assert.equal(result.proposal.impactAnalysis.riskLevel, 'high');
    assert.equal(result.proposal.impactAnalysis.source, 'heuristic-fallback');
    assert.match(result.proposal.impactAnalysis.error || '', /429/);
  });
});
