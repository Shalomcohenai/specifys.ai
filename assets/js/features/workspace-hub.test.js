import test from 'node:test';
import assert from 'node:assert/strict';

import {
  openSpecInWorkspace,
  applyWorkspaceEdit,
  restoreWorkspaceSnapshot,
  getWorkspaceProgress,
  WORKSPACE_HEADER_HOOKS,
  WORKSPACE_PRIMARY_TABS,
  storageKeyForSpec,
  emptyWorkspaceState
} from './spec-viewer/modules/workspace/WorkspaceState.js';
import {
  parseLivingRequirements,
  addRequirement,
  updateRequirement,
  upgradeWorkspaceOnFirstEdit,
  formatRequirementId
} from './spec-viewer/modules/workspace/LivingRequirements.js';
import {
  seedTasksFromRequirements,
  computeTaskProgress,
  buildTaskPrompt,
  toggleTaskDone,
  filterTasks,
  addTask
} from './spec-viewer/modules/workspace/DevTasks.js';
import {
  snapshotBeforeEdit,
  restoreSnapshot,
  buildHistoryPayload
} from './spec-viewer/modules/workspace/VersionHistory.js';
import {
  buildImpactPreviewRequest,
  buildRefineSectionRequest,
  buildLocalImpactPreview,
  requestImpactPreview,
  requestRefineSection,
  IMPACT_PREVIEW_PATH,
  REFINE_SECTION_PATH
} from './spec-viewer/modules/workspace/ImpactPreview.js';
import {
  renderWorkspaceHeader,
  renderRequirementsPanel,
  renderDevTasksPanel,
  renderHistoryPanel,
  renderImpactPreviewModal
} from './spec-viewer/modules/workspace/WorkspaceUI.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };
}

const enrichedSpec = {
  id: 'spec-legacy-1',
  title: 'RelayDesk',
  overview: {
    coreFeaturesOverview: ['Shared inbox: team mailbox', 'Macros: reusable replies'],
    epics: [
      {
        name: 'Inbox',
        stories: [
          {
            title: 'View open threads',
            description: 'See open threads',
            acceptanceCriteria: ['Threads appear', 'SLA badge shows']
          }
        ]
      }
    ]
  }
};

test('workspace primary tabs include the six living artifacts', () => {
  assert.deepEqual(
    WORKSPACE_PRIMARY_TABS.map((t) => t.id),
    ['overview', 'requirements', 'architecture', 'tasks', 'chat', 'history']
  );
  assert.equal(WORKSPACE_HEADER_HOOKS.EXPORT_AGENT_PACK, 'export-agent-pack');
  assert.equal(WORKSPACE_HEADER_HOOKS.SHARE_LINK, 'share-link');
  assert.equal(WORKSPACE_HEADER_HOOKS.EXPORT_EVENT, 'workspace:export-agent-pack');
  assert.equal(WORKSPACE_HEADER_HOOKS.SHARE_EVENT, 'workspace:share-link');
});

test('legacy enriched specs open cleanly and derive REQ-001 without destroying overview', () => {
  const storage = memoryStorage();
  const workspace = openSpecInWorkspace(enrichedSpec, { storage });
  assert.equal(workspace.compatible, true);
  assert.ok(workspace.requirements.length >= 1);
  assert.equal(workspace.requirements[0].id, 'REQ-001');
  assert.equal(workspace.upgradedAt, null);
  assert.equal(enrichedSpec.overview.epics[0].stories[0].title, 'View open threads');
  assert.ok(workspace.tasks.length >= 1);
  assert.equal(storage.getItem(storageKeyForSpec('spec-legacy-1')) != null, true);
});

test('first edit upgrades non-destructively and keeps legacy snapshot', () => {
  const storage = memoryStorage();
  let workspace = openSpecInWorkspace(enrichedSpec, { storage });
  workspace = applyWorkspaceEdit(
    workspace,
    enrichedSpec,
    (ws) => ({
      ...ws,
      requirements: addRequirement(ws.requirements, { title: 'New req' })
    }),
    { storage, reason: 'requirement-update' }
  );
  assert.ok(workspace.upgradedAt);
  assert.ok(workspace.legacySnapshot);
  assert.deepEqual(workspace.legacySnapshot.overview, enrichedSpec.overview);
  assert.ok(workspace.history.length >= 1);
  assert.ok(workspace.requirements.some((r) => r.title === 'New req'));
});

test('living requirements parse epics, features, and structured arrays', () => {
  const fromEpics = parseLivingRequirements(enrichedSpec);
  assert.equal(fromEpics.derived, true);
  assert.equal(fromEpics.requirements[0].id, formatRequirementId(1));
  assert.match(fromEpics.requirements[0].title, /View open threads/);

  const structured = parseLivingRequirements({
    requirements: [{ id: 'REQ-009', title: 'Existing', status: 'Approved', priority: 'High' }]
  });
  assert.equal(structured.derived, false);
  assert.equal(structured.requirements[0].id, 'REQ-009');
  assert.equal(structured.requirements[0].status, 'Approved');

  const plain = parseLivingRequirements({
    overview: 'Features\n- Login with email\n- Dashboard charts\n- Export CSV'
  });
  assert.ok(plain.requirements.length >= 3);
  assert.equal(plain.requirements[0].id, 'REQ-001');
});

test('requirement edit helpers preserve ids and normalize status/priority', () => {
  let list = parseLivingRequirements(enrichedSpec).requirements;
  list = updateRequirement(list, 'REQ-001', { status: 'In Progress', priority: 'Critical' });
  assert.equal(list[0].status, 'In Progress');
  assert.equal(list[0].priority, 'Critical');
  list = addRequirement(list, { title: 'Extra', status: 'Nope', priority: 'Nope' });
  const added = list[list.length - 1];
  assert.match(added.id, /^REQ-\d{3}$/);
  assert.equal(added.status, 'Draft');
  assert.equal(added.priority, 'Medium');
});

test('version history snapshots before edits and restore is reversible', () => {
  const payload = buildHistoryPayload({
    requirements: [{ id: 'REQ-001', title: 'A' }],
    tasks: [{ id: 'TASK-001', title: 'T', status: 'todo' }]
  });
  const first = snapshotBeforeEdit([], payload, { reason: 'manual-edit' });
  assert.equal(first.saved, true);
  assert.equal(first.history.length, 1);

  const edited = buildHistoryPayload({
    requirements: [{ id: 'REQ-001', title: 'B' }],
    tasks: payload.tasks
  });
  const restored = restoreSnapshot(first.history, first.history[0].id, edited);
  assert.equal(restored.ok, true);
  assert.equal(restored.history[0].reason, 'pre-restore');
  assert.equal(restored.restored.requirements[0].title, 'A');
});

test('workspace restore saves pre-restore snapshot via WorkspaceState', () => {
  const storage = memoryStorage();
  let workspace = openSpecInWorkspace(enrichedSpec, { storage });
  workspace = applyWorkspaceEdit(
    workspace,
    enrichedSpec,
    (ws) => ({
      ...ws,
      requirements: updateRequirement(ws.requirements, 'REQ-001', { title: 'Changed title' })
    }),
    { storage, reason: 'requirement-update' }
  );
  const snapId = workspace.history[0].id;
  const result = restoreWorkspaceSnapshot(workspace, snapId, enrichedSpec, { storage });
  assert.equal(result.ok, true);
  assert.equal(result.workspace.history[0].reason, 'pre-restore');
  assert.equal(result.workspace.requirements[0].title, 'View open threads');
});

test('dev tasks progress and copyable prompt generation', () => {
  const reqs = parseLivingRequirements(enrichedSpec).requirements;
  let tasks = seedTasksFromRequirements(reqs);
  assert.ok(tasks.length >= 1);
  assert.equal(computeTaskProgress(tasks).percent, 0);
  tasks = toggleTaskDone(tasks, tasks[0].id);
  const progress = computeTaskProgress(tasks);
  assert.ok(progress.percent > 0);
  assert.equal(filterTasks(tasks, 'done').length, 1);

  const prompt = buildTaskPrompt(tasks[0], {
    title: 'RelayDesk',
    requirement: reqs[0]
  });
  assert.match(prompt, /Coding Agent Task/);
  assert.match(prompt, /RelayDesk/);
  assert.match(prompt, /Acceptance criteria/);
});

test('getWorkspaceProgress feeds header/profile percent done', () => {
  const storage = memoryStorage();
  let workspace = openSpecInWorkspace(enrichedSpec, { storage });
  workspace = applyWorkspaceEdit(
    workspace,
    enrichedSpec,
    (ws) => ({
      ...ws,
      tasks: toggleTaskDone(ws.tasks, ws.tasks[0].id)
    }),
    { storage, reason: 'task-update' }
  );
  const progress = getWorkspaceProgress(enrichedSpec.id, { storage });
  assert.ok(progress.percent > 0);
  assert.ok(progress.lastUpdatedAt);
});

test('impact preview + refine-section contracts and 404 fallback', async () => {
  const impactBody = buildImpactPreviewRequest({
    targetType: 'requirement',
    targetId: 'REQ-001',
    proposedChange: { instruction: 'Clarify SLA wording' }
  });
  assert.equal(impactBody.targetType, 'requirement');
  assert.equal(impactBody.targetId, 'REQ-001');

  const refineBody = buildRefineSectionRequest({
    targetType: 'section',
    targetId: 'overview',
    instruction: 'Tighten problem statement',
    current: { content: 'Old overview' },
    applyMode: 'preview'
  });
  assert.equal(refineBody.applyMode, 'preview');
  assert.equal(refineBody.instruction, 'Tighten problem statement');

  assert.equal(IMPACT_PREVIEW_PATH('abc'), '/api/specs/abc/impact-preview');
  assert.equal(REFINE_SECTION_PATH('abc'), '/api/specs/abc/refine-section');

  const local = buildLocalImpactPreview(impactBody);
  assert.equal(local.fallback, true);
  assert.ok(local.impacts.length >= 1);

  const unavailable = await requestImpactPreview(
    'abc',
    impactBody,
    {
      fetcher: async () => ({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Not found' } })
      })
    }
  );
  assert.equal(unavailable.fallback, true);
  assert.equal(unavailable.ok, true);
  assert.match(unavailable.preview.summary, /unavailable/i);

  const refineFallback = await requestRefineSection(
    'abc',
    refineBody,
    {
      fetcher: async () => ({
        ok: false,
        status: 404,
        json: async () => ({ message: 'missing' })
      })
    }
  );
  assert.equal(refineFallback.fallback, true);
  assert.ok(refineFallback.refined);
  assert.match(refineFallback.refined.description || '', /Refinement note/);
});

test('workspace header hooks and panels render expected markup', () => {
  const header = renderWorkspaceHeader({ progress: { percent: 40, done: 2, total: 5 } });
  assert.match(header, /data-workspace-hook="export-agent-pack"/);
  assert.match(header, /data-workspace-hook="share-link"/);
  assert.match(header, /workspaceExportAgentPackBtn/);
  assert.match(header, /40%/);

  const reqs = renderRequirementsPanel([
    {
      id: 'REQ-001',
      title: 'Login',
      description: 'Auth',
      status: 'Draft',
      priority: 'High',
      acceptanceCriteria: ['Works']
    }
  ]);
  assert.match(reqs, /Refine with AI/);
  assert.match(reqs, /REQ-001/);

  const tasks = renderDevTasksPanel(
    [{ id: 'TASK-001', title: 'Build login', description: '', status: 'todo', priority: 'High' }],
    'all'
  );
  assert.match(tasks, /Copy Task Prompt/);

  const history = renderHistoryPanel([
    { id: 'snap1', label: 'Before edit', reason: 'manual-edit', createdAt: '2026-01-01T00:00:00.000Z' }
  ]);
  assert.match(history, /1-Click Restore/);

  const modal = renderImpactPreviewModal(
    { summary: 'Test', impacts: [{ artifact: 'requirement', id: 'REQ-001', changeType: 'modify', detail: 'x' }], riskLevel: 'low', fallback: true },
    { fallback: true }
  );
  assert.match(modal, /Impact preview API unavailable/);
});

test('upgradeWorkspaceOnFirstEdit is idempotent after first upgrade', () => {
  const once = upgradeWorkspaceOnFirstEdit(emptyWorkspaceState(), enrichedSpec);
  assert.ok(once.upgradedAt);
  const twice = upgradeWorkspaceOnFirstEdit(once, enrichedSpec);
  assert.equal(twice.upgradedAt, once.upgradedAt);
});

test('addTask increments TASK ids', () => {
  const tasks = addTask([], { title: 'First' });
  const next = addTask(tasks, { title: 'Second' });
  assert.equal(next[0].id, 'TASK-001');
  assert.equal(next[1].id, 'TASK-002');
});
