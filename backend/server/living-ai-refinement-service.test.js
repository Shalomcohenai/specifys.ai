/**
 * Living AI Refinement Engine — unit tests (mocked OpenAI + Firestore).
 * Run: node --test backend/server/living-ai-refinement-service.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  LivingAiRefinementService,
  createLivingAiRefinementService,
  SECTION_KEYS,
  isSectionKey,
  parseJsonLoose,
  extractRequirements,
  extractTasks,
  buildWorkspaceContext,
  buildProjectAwareInstructions,
  parseChatResponseWithActions,
  normalizeSuggestedActions,
  normalizeImpactPreviewRequest,
  normalizeRefineSectionRequest,
  buildUiImpactPreviewAlias,
  buildUiRefinedAlias
} = require('./living-ai-refinement-service');

describe('living-ai helpers', () => {
  test('isSectionKey accepts known sections only', () => {
    assert.equal(isSectionKey('overview'), true);
    assert.equal(isSectionKey('architecture'), true);
    assert.equal(isSectionKey('bogus'), false);
    assert.equal(isSectionKey(''), false);
    assert.ok(SECTION_KEYS.includes('technical'));
  });

  test('parseJsonLoose handles fenced and raw JSON', () => {
    assert.deepEqual(parseJsonLoose('{"a":1}'), { a: 1 });
    assert.deepEqual(parseJsonLoose('```json\n{"a":2}\n```'), { a: 2 });
    assert.equal(parseJsonLoose('not json'), null);
  });

  test('extractRequirements from top-level array and overview epics', () => {
    const fromArray = extractRequirements({
      requirements: [{ id: 'r1', title: 'Login', description: 'Auth' }]
    });
    assert.equal(fromArray.length, 1);
    assert.equal(fromArray[0].id, 'r1');

    const fromEpics = extractRequirements({
      overview: {
        epics: [
          {
            name: 'Core',
            stories: [{ id: 's1', title: 'Sign in', description: 'Email magic link' }]
          }
        ],
        coreFeaturesOverview: ['Shared inbox']
      }
    });
    assert.ok(fromEpics.some((r) => r.id === 's1'));
    assert.ok(fromEpics.some((r) => /Shared inbox/.test(r.title)));
  });

  test('extractTasks normalizes status', () => {
    const tasks = extractTasks({
      tasks: [{ id: 't1', title: 'Wire auth', status: 'doing' }, { title: 'No id' }]
    });
    assert.equal(tasks[0].status, 'doing');
    assert.equal(tasks[1].id, 'task-1');
  });

  test('buildWorkspaceContext includes overview, requirements, architecture, tasks', () => {
    const ctx = buildWorkspaceContext({
      title: 'RelayDesk',
      overview: 'A shared inbox',
      architecture: 'Node + Postgres',
      requirements: [{ id: 'r1', title: 'Macros' }],
      tasks: [{ id: 't1', title: 'Ship MVP', status: 'todo' }]
    });
    assert.match(ctx, /PROJECT WORKSPACE CONTEXT/);
    assert.match(ctx, /RelayDesk/);
    assert.match(ctx, /Macros/);
    assert.match(ctx, /Ship MVP/);
    assert.match(ctx, /Node \+ Postgres/);
  });

  test('buildProjectAwareInstructions keeps base + context for cache stability', () => {
    const instructions = buildProjectAwareInstructions(
      { title: 'App', overview: 'Hello' },
      'BASE_INSTRUCTIONS'
    );
    assert.ok(instructions.startsWith('BASE_INSTRUCTIONS'));
    assert.match(instructions, /suggestedActions/);
    assert.match(instructions, /PROJECT WORKSPACE CONTEXT/);
  });

  test('parseChatResponseWithActions parses JSON reply + actions', () => {
    const parsed = parseChatResponseWithActions(
      JSON.stringify({
        reply: 'You should add SLA timers.',
        suggestedActions: [
          {
            id: 'a1',
            type: 'add_requirement',
            title: 'Add SLA',
            summary: 'Track reply SLAs',
            payload: { title: 'SLA timers', description: 'Lite SLA' }
          }
        ]
      })
    );
    assert.equal(parsed.reply, 'You should add SLA timers.');
    assert.equal(parsed.suggestedActions.length, 1);
    assert.equal(parsed.suggestedActions[0].type, 'add_requirement');
  });

  test('parseChatResponseWithActions falls back to plain text with empty actions', () => {
    const parsed = parseChatResponseWithActions('Plain assistant answer');
    assert.equal(parsed.reply, 'Plain assistant answer');
    assert.deepEqual(parsed.suggestedActions, []);
  });

  test('normalizeSuggestedActions drops invalid types', () => {
    const actions = normalizeSuggestedActions([
      { id: '1', type: 'update_section', title: 'T', summary: 'S', payload: { sectionKey: 'overview', content: 'x' } },
      { id: '2', type: 'delete_everything', title: 'Nope', summary: 'S', payload: {} }
    ]);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].type, 'update_section');
  });

  test('normalizeImpactPreviewRequest maps PR #77 UI payload', () => {
    const n = normalizeImpactPreviewRequest({
      targetType: 'requirement',
      targetId: 'REQ-001',
      proposedChange: {
        title: 'SLA lite',
        description: 'Track first response',
        acceptanceCriteria: ['Timer starts on open']
      },
      context: { sectionKey: 'overview', requirements: [{ id: 'REQ-001', title: 'SLA lite' }] }
    });
    assert.equal(n.sourceShape, 'ui');
    assert.equal(n.sectionKey, 'overview');
    assert.equal(n.requirementId, 'REQ-001');
    assert.equal(n.instruction, 'Track first response');
    assert.equal(n.contextRequirements.length, 1);
  });

  test('normalizeImpactPreviewRequest uses targetId as sectionKey for section target', () => {
    const n = normalizeImpactPreviewRequest({
      targetType: 'section',
      targetId: 'architecture',
      proposedChange: { instruction: 'Clarify boundaries' }
    });
    assert.equal(n.sectionKey, 'architecture');
    assert.equal(n.requirementId, undefined);
    assert.equal(n.instruction, 'Clarify boundaries');
  });

  test('normalizeImpactPreviewRequest preserves legacy shape', () => {
    const n = normalizeImpactPreviewRequest({
      sectionKey: 'technical',
      requirementId: 'r1',
      instruction: 'Improve stack clarity'
    });
    assert.equal(n.sourceShape, 'legacy');
    assert.equal(n.sectionKey, 'technical');
    assert.equal(n.requirementId, 'r1');
    assert.equal(n.instruction, 'Improve stack clarity');
  });

  test('normalizeRefineSectionRequest maps UI preview/apply modes', () => {
    const preview = normalizeRefineSectionRequest({
      targetType: 'requirement',
      targetId: 'REQ-002',
      instruction: 'Tighten wording',
      current: { title: 'Inbox', description: 'Shared inbox' },
      applyMode: 'preview'
    });
    assert.equal(preview.sourceShape, 'ui');
    assert.equal(preview.applyMode, 'preview');
    assert.equal(preview.sectionKey, 'overview');
    assert.equal(preview.requirementId, 'REQ-002');
    assert.equal(preview.current.title, 'Inbox');

    const apply = normalizeRefineSectionRequest({
      targetType: 'section',
      targetId: 'design',
      instruction: 'Add tokens',
      applyMode: 'apply'
    });
    assert.equal(apply.applyMode, 'apply');
    assert.equal(apply.sectionKey, 'design');
  });

  test('buildUiImpactPreviewAlias maps sections/tasks/warnings', () => {
    const alias = buildUiImpactPreviewAlias({
      summary: 'Ripple effects',
      affectedSections: ['overview', 'architecture'],
      affectedTasks: [{ title: 'Update README', reason: 'Overview changed' }],
      warnings: ['Market may drift']
    });
    assert.equal(alias.summary, 'Ripple effects');
    assert.equal(alias.riskLevel, 'medium');
    assert.deepEqual(alias.suggestedFollowUps, ['Market may drift']);
    assert.ok(alias.impacts.some((i) => i.artifact === 'overview' && i.changeType === 'modify'));
    assert.ok(alias.impacts.some((i) => i.artifact === 'task' && i.changeType === 'risk'));
  });

  test('buildUiRefinedAlias wraps string content and preserves objects', () => {
    assert.deepEqual(buildUiRefinedAlias('plain text'), { content: 'plain text', title: undefined, description: undefined, acceptanceCriteria: undefined, status: undefined, priority: undefined });
    const obj = buildUiRefinedAlias({ title: 'T', description: 'D', acceptanceCriteria: ['a'] });
    assert.equal(obj.title, 'T');
    assert.deepEqual(obj.acceptanceCriteria, ['a']);
  });
});

function createMockFirestore(initialSpecs = {}) {
  const specs = new Map(
    Object.entries(initialSpecs).map(([id, data]) => [id, { ...data }])
  );
  const versions = new Map(); // key: `${specId}::${versionId}` -> data
  const FieldValue = {
    serverTimestamp: () => ({ _serverTimestamp: true })
  };

  function versionsCollection(specId) {
    return {
      doc(versionId) {
        const key = `${specId}::${versionId}`;
        return {
          async set(data) {
            versions.set(key, { ...data });
          },
          async get() {
            const data = versions.get(key);
            return {
              exists: !!data,
              id: versionId,
              data: () => (data ? { ...data } : undefined)
            };
          }
        };
      },
      orderBy() {
        return {
          limit(n) {
            return {
              async get() {
                const rows = [...versions.entries()]
                  .filter(([k]) => k.startsWith(`${specId}::`))
                  .map(([k, v]) => ({
                    id: k.split('::')[1],
                    data: () => ({ ...v })
                  }));
                rows.sort((a, b) => String(b.data().timestamp).localeCompare(String(a.data().timestamp)));
                return { docs: rows.slice(0, n) };
              }
            };
          }
        };
      }
    };
  }

  const db = {
    collection(name) {
      if (name !== 'specs') throw new Error(`unexpected collection ${name}`);
      return {
        doc(specId) {
          return {
            async get() {
              const data = specs.get(specId);
              return {
                exists: !!data,
                id: specId,
                data: () => (data ? { ...data } : undefined)
              };
            },
            async update(patch) {
              const current = specs.get(specId);
              if (!current) throw new Error('missing spec');
              const next = { ...current };
              for (const [k, v] of Object.entries(patch)) {
                if (v && v._serverTimestamp) next[k] = new Date().toISOString();
                else next[k] = v;
              }
              specs.set(specId, next);
            },
            collection(sub) {
              if (sub !== 'versions') throw new Error(`unexpected sub ${sub}`);
              return versionsCollection(specId);
            }
          };
        }
      };
    },
    _specs: specs,
    _versions: versions
  };

  return {
    db,
    admin: { firestore: { FieldValue } }
  };
}

describe('LivingAiRefinementService ownership + versions', () => {
  let service;
  let mock;

  beforeEach(() => {
    mock = createMockFirestore({
      spec1: {
        userId: 'user-a',
        title: 'App',
        overview: 'Old overview',
        technical: 'Old technical',
        architecture: 'Old arch',
        requirements: [{ id: 'r1', title: 'Auth', description: 'Login' }],
        tasks: [{ id: 't1', title: 'Scaffold', status: 'done' }]
      },
      spec2: {
        userId: 'user-b',
        overview: 'Other'
      }
    });
    service = createLivingAiRefinementService({
      db: mock.db,
      admin: mock.admin,
      apiKey: 'test-key',
      openaiStorage: {
        async createJsonResponse() {
          return {
            summary: 'Tighten overview wording',
            proposedContent: 'New overview text',
            affectedSections: ['overview', 'architecture'],
            affectedTasks: [{ title: 'Update README', reason: 'Overview changed' }],
            warnings: ['Market section may drift']
          };
        },
        extractResponseText: (r) => r.output_text || ''
      }
    });
  });

  test('verifySpecOwnership 404 / 403', async () => {
    await assert.rejects(() => service.verifySpecOwnership('missing', 'user-a'), (err) => {
      assert.equal(err.statusCode, 404);
      return true;
    });
    await assert.rejects(() => service.verifySpecOwnership('spec1', 'intruder'), (err) => {
      assert.equal(err.statusCode, 403);
      return true;
    });
    const owned = await service.verifySpecOwnership('spec1', 'user-a');
    assert.equal(owned.data.title, 'App');
  });

  test('impactPreview returns structured result and does not mutate spec', async () => {
    const before = { ...mock.db._specs.get('spec1') };
    const preview = await service.impactPreview({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      instruction: 'Make the overview punchier'
    });
    assert.equal(preview.summary, 'Tighten overview wording');
    assert.equal(preview.proposedContent, 'New overview text');
    assert.deepEqual(preview.affectedSections, ['overview', 'architecture']);
    assert.equal(preview.affectedTasks.length, 1);
    assert.equal(mock.db._specs.get('spec1').overview, before.overview);
  });

  test('impactPreview validates sectionKey and instruction', async () => {
    await assert.rejects(
      () =>
        service.impactPreview({
          specId: 'spec1',
          userId: 'user-a',
          sectionKey: 'nope',
          instruction: 'x'
        }),
      (err) => err.statusCode === 400
    );
    await assert.rejects(
      () =>
        service.impactPreview({
          specId: 'spec1',
          userId: 'user-a',
          sectionKey: 'overview',
          instruction: '   '
        }),
      (err) => err.statusCode === 400
    );
  });

  test('refineSection with proposedContent snapshots then updates only that section', async () => {
    const result = await service.refineSection({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      proposedContent: 'Refined overview',
      label: 'manual-apply'
    });
    assert.equal(result.success, true);
    assert.ok(result.version.id);
    assert.equal(mock.db._specs.get('spec1').overview, 'Refined overview');
    assert.equal(mock.db._specs.get('spec1').technical, 'Old technical');
    assert.equal(mock.db._versions.size, 1);
    const snap = [...mock.db._versions.values()][0];
    assert.equal(snap.previousPayload.overview, 'Old overview');
    assert.equal(snap.label, 'manual-apply');
  });

  test('refineSection with instruction calls Responses JSON and snapshots', async () => {
    service.openaiStorage.createJsonResponse = async () => ({
      proposedContent: 'AI refined technical',
      summary: 'Clarified stack'
    });
    const result = await service.refineSection({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'technical',
      instruction: 'Clarify the database choice'
    });
    assert.equal(result.appliedContent, 'AI refined technical');
    assert.equal(mock.db._specs.get('spec1').technical, 'AI refined technical');
    assert.equal(result.summary, 'Clarified stack');
  });

  test('listVersions returns newest first metadata', async () => {
    await service.createVersionSnapshot('spec1', {
      actor: 'user-a',
      label: 'first',
      sectionKey: 'overview',
      previousPayload: { overview: 'a' }
    });
    // Ensure newer timestamp
    await new Promise((r) => setTimeout(r, 5));
    await service.createVersionSnapshot('spec1', {
      actor: 'user-a',
      label: 'second',
      sectionKey: 'technical',
      previousPayload: { technical: 'b' }
    });
    const versions = await service.listVersions('spec1');
    assert.equal(versions.length, 2);
    assert.equal(versions[0].label, 'second');
    assert.equal(versions[1].label, 'first');
    assert.ok(!('previousPayload' in versions[0]));
  });

  test('restoreVersion writes pre-restore safety snapshot then restores payload', async () => {
    const snap = await service.createVersionSnapshot('spec1', {
      actor: 'user-a',
      label: 'before-edit',
      sectionKey: 'overview',
      previousPayload: { overview: 'Old overview' }
    });
    mock.db._specs.get('spec1').overview = 'Broken overview';

    const restored = await service.restoreVersion('spec1', snap.id, 'user-a');
    assert.equal(mock.db._specs.get('spec1').overview, 'Old overview');
    assert.ok(restored.safetySnapshot.id);
    assert.notEqual(restored.safetySnapshot.id, snap.id);
    assert.deepEqual(restored.restoredKeys, ['overview']);

    const safety = mock.db._versions.get(`spec1::${restored.safetySnapshot.id}`);
    assert.equal(safety.previousPayload.overview, 'Broken overview');
    assert.match(safety.label, /pre-restore/);
  });

  test('applyChatAction add_requirement snapshots and appends', async () => {
    const result = await service.applyChatAction({
      specId: 'spec1',
      userId: 'user-a',
      action: {
        type: 'add_requirement',
        title: 'Add macros',
        summary: 'Reusable reply macros',
        payload: { title: 'Macros', description: 'Saved replies' }
      }
    });
    assert.equal(result.success, true);
    assert.equal(result.requirement.title, 'Macros');
    const reqs = mock.db._specs.get('spec1').requirements;
    assert.ok(reqs.some((r) => r.title === 'Macros'));
    assert.ok(result.version.id);
  });

  test('applyChatAction add_task snapshots and appends', async () => {
    const result = await service.applyChatAction({
      specId: 'spec1',
      userId: 'user-a',
      action: {
        type: 'add_task',
        title: 'Write tests',
        payload: { title: 'Write tests', status: 'todo', reason: 'Coverage' }
      }
    });
    assert.equal(result.task.title, 'Write tests');
    assert.ok(mock.db._specs.get('spec1').tasks.some((t) => t.title === 'Write tests'));
  });

  test('applyChatAction update_section delegates to refineSection with snapshot', async () => {
    const result = await service.applyChatAction({
      specId: 'spec1',
      userId: 'user-a',
      action: {
        type: 'update_section',
        title: 'Update design',
        payload: { sectionKey: 'design', content: 'Glassmorphic UI' }
      }
    });
    assert.equal(mock.db._specs.get('spec1').design, 'Glassmorphic UI');
    assert.ok(result.version.id);
  });

  test('applyChatAction rejects invalid type and missing fields', async () => {
    await assert.rejects(
      () =>
        service.applyChatAction({
          specId: 'spec1',
          userId: 'user-a',
          action: { type: 'explode', payload: {} }
        }),
      (err) => err.statusCode === 400
    );
    await assert.rejects(
      () =>
        service.applyChatAction({
          specId: 'spec1',
          userId: 'user-a',
          action: { type: 'add_requirement', payload: {} }
        }),
      (err) => err.statusCode === 400
    );
  });

  test('createStructuredJson uses Responses path via openaiStorage.createJsonResponse', async () => {
    let called = false;
    service.openaiStorage.createJsonResponse = async (opts) => {
      called = true;
      assert.match(opts.model || 'gpt-5-mini', /gpt-5-mini|gpt/);
      assert.equal(opts.schemaName, 'impact_preview');
      return {
        summary: 's',
        proposedContent: 'p',
        affectedSections: [],
        affectedTasks: [],
        warnings: []
      };
    };
    await service.impactPreview({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      instruction: 'Improve'
    });
    assert.equal(called, true);
  });

  test('createStructuredJson fetch fallback hits /v1/responses not Assistants', async () => {
    const bare = new LivingAiRefinementService({
      db: mock.db,
      admin: mock.admin,
      apiKey: 'k',
      openaiStorage: null,
      fetchFn: async (url, options) => {
        assert.match(url, /\/responses$/);
        assert.ok(!url.includes('/assistants'));
        assert.ok(!url.includes('/threads'));
        const body = JSON.parse(options.body);
        assert.equal(body.model, 'gpt-5-mini');
        assert.equal(body.text.format.type, 'json_schema');
        return {
          ok: true,
          async json() {
            return {
              output_text: JSON.stringify({
                summary: 'ok',
                proposedContent: 'c',
                affectedSections: ['overview'],
                affectedTasks: [],
                warnings: []
              })
            };
          },
          async text() {
            return '';
          }
        };
      }
    });

    const preview = await bare.impactPreview({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      instruction: 'x'
    });
    assert.equal(preview.summary, 'ok');
  });

  test('impactPreview accepts UI proposedChange for client-only requirement ids', async () => {
    const preview = await service.impactPreview({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      requirementId: 'REQ-001',
      instruction: 'Track first response',
      proposedChange: {
        title: 'SLA lite',
        description: 'Track first response',
        acceptanceCriteria: ['Timer starts on open']
      },
      contextRequirements: [{ id: 'REQ-001', title: 'SLA lite' }]
    });
    assert.equal(preview.summary, 'Tighten overview wording');
    assert.equal(mock.db._specs.get('spec1').overview, 'Old overview');
  });

  test('refineSection applyMode=preview does not mutate Firestore or write snapshots', async () => {
    service.openaiStorage.createJsonResponse = async () => ({
      proposedContent: {
        title: 'Macros',
        description: 'Reusable replies',
        acceptanceCriteria: ['Can insert macro']
      },
      summary: 'Refined requirement'
    });
    const beforeOverview = mock.db._specs.get('spec1').overview;
    const beforeVersions = mock.db._versions.size;

    const result = await service.refineSection({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      requirementId: 'REQ-009',
      instruction: 'Tighten macros wording',
      current: { title: 'Macros', description: 'Saved replies' },
      applyMode: 'preview'
    });

    assert.equal(result.applied, false);
    assert.equal(result.version, null);
    assert.equal(result.appliedContent.title, 'Macros');
    assert.equal(mock.db._specs.get('spec1').overview, beforeOverview);
    assert.equal(mock.db._versions.size, beforeVersions);
  });

  test('refineSection applyMode=apply mutates and snapshots', async () => {
    const result = await service.refineSection({
      specId: 'spec1',
      userId: 'user-a',
      sectionKey: 'overview',
      proposedContent: 'Applied overview',
      applyMode: 'apply',
      label: 'ui-apply'
    });
    assert.equal(result.applied, true);
    assert.ok(result.version.id);
    assert.equal(mock.db._specs.get('spec1').overview, 'Applied overview');
  });
});

describe('route-level contract smoke (handler validation shapes)', () => {
  test('suggestedActions contract shape for frontend', () => {
    const { suggestedActions } = parseChatResponseWithActions({
      reply: 'Done',
      suggestedActions: [
        {
          id: 'x',
          type: 'add_task',
          title: 'Task',
          summary: 'Do it',
          payload: { title: 'Task', status: 'todo' }
        }
      ]
    });
    assert.deepEqual(Object.keys(suggestedActions[0]).sort(), [
      'id',
      'payload',
      'summary',
      'title',
      'type'
    ]);
  });
});
