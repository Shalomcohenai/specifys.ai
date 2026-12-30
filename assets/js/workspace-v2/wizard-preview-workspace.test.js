import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIZARD_PREVIEW_STORAGE_KEY,
  WIZARD_PREVIEW_HANDOFF_KEY,
  WIZARD_PREVIEW_HANDOFF_TTL_MS,
  adaptWizardPreviewToWorkspace,
  consumeWizardPreviewHandoff,
  loadWizardPreviewWorkspace,
  readWizardPreviewSpec,
  resolveWizardPreviewForTab,
  stageWizardPreviewHandoff,
  writeWizardPreviewSpec
} from './wizard-preview-workspace.js';
import { buildAgentsMd } from './agent-pack.js';
import { addFeatureToSpec, addIntegrationToSpec, addScreenToSpec } from '../spec-v2/ui/quick-add.js';

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

const SAMPLE_PREVIEW = {
  title: 'Acme Loyalty Hub',
  brief: {
    problem: 'Shops lose repeat buyers',
    valueProposition: 'Points and referrals that feel simple',
    targetUsers: 'DTC founders',
    coreGoals: ['Points wallet', 'Referral invites'],
    nonGoals: ['POS hardware'],
    successMetrics: ['30-day repeat rate']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Points wallet',
      description: 'Members see and redeem points',
      state: 'ready',
      priority: 'must',
      acceptanceCriteria: ['Wallet shows balance']
    }
  ],
  tasks: [
    {
      id: 'TASK-001',
      title: 'Build wallet screen',
      status: 'todo',
      requirementIds: ['REQ-001'],
      agentPrompt: 'Implement points wallet UI'
    }
  ],
  architecture: {
    nodes: [{ id: 'node-web', label: 'Web app', layer: 'client' }],
    edges: [],
    dataModels: [{ name: 'Member', fields: ['id', 'points'] }]
  },
  apis: [{ id: 'API-001', method: 'GET', path: '/wallet', summary: 'Fetch wallet' }]
};

test('WIZARD_PREVIEW_STORAGE_KEY is stable', () => {
  assert.equal(WIZARD_PREVIEW_STORAGE_KEY, 'specifys_wizard_preview_spec');
  assert.equal(WIZARD_PREVIEW_HANDOFF_KEY, 'specifys_wizard_preview_handoff');
  assert.ok(WIZARD_PREVIEW_HANDOFF_TTL_MS <= 60_000);
});

test('brief new-tab handoff stages into localStorage and consumes into sessionStorage', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const now = 1_700_000_000_000;
  assert.equal(stageWizardPreviewHandoff(local, SAMPLE_PREVIEW, { now }), true);
  assert.ok(local.getItem(WIZARD_PREVIEW_HANDOFF_KEY));

  const consumed = consumeWizardPreviewHandoff(local, session, { now: now + 1_000 });
  assert.equal(consumed?.title, 'Acme Loyalty Hub');
  assert.equal(local.getItem(WIZARD_PREVIEW_HANDOFF_KEY), null);
  assert.equal(readWizardPreviewSpec(session)?.title, 'Acme Loyalty Hub');

  // Second consume finds nothing (already removed).
  assert.equal(consumeWizardPreviewHandoff(local, session, { now: now + 2_000 }), null);
});

test('stale handoff is discarded and removed', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const now = 1_700_000_000_000;
  stageWizardPreviewHandoff(local, SAMPLE_PREVIEW, { now });
  const stale = consumeWizardPreviewHandoff(local, session, {
    now: now + WIZARD_PREVIEW_HANDOFF_TTL_MS + 1
  });
  assert.equal(stale, null);
  assert.equal(local.getItem(WIZARD_PREVIEW_HANDOFF_KEY), null);
  assert.equal(readWizardPreviewSpec(session), null);
});

test('resolveWizardPreviewForTab prefers session then handoff', () => {
  const local = memoryStorage();
  const session = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify({ ...SAMPLE_PREVIEW, title: 'From Session' })
  });
  stageWizardPreviewHandoff(local, { ...SAMPLE_PREVIEW, title: 'From Handoff' }, { now: 100 });
  assert.equal(
    resolveWizardPreviewForTab(session, local, { now: 100 })?.title,
    'From Session'
  );

  const emptySession = memoryStorage();
  assert.equal(
    resolveWizardPreviewForTab(emptySession, local, { now: 100 })?.title,
    'From Handoff'
  );
  assert.equal(emptySession.getItem(WIZARD_PREVIEW_STORAGE_KEY) != null, true);
});

test('adaptWizardPreviewToWorkspace keeps real title and requirements', () => {
  const workspace = adaptWizardPreviewToWorkspace(SAMPLE_PREVIEW);
  assert.equal(workspace.title, 'Acme Loyalty Hub');
  assert.equal(workspace.mode, 'preview');
  assert.equal(workspace.requirements[0].id, 'REQ-001');
  assert.equal(workspace.tasks[0].id, 'TASK-001');
  assert.match(workspace.cursorRulesPreview || '', /Acme Loyalty Hub/);
  assert.ok(workspace.meta?.wizardPreview);
});

test('loadWizardPreviewWorkspace reads sessionStorage and never needs an API id', () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify(SAMPLE_PREVIEW)
  });
  assert.equal(readWizardPreviewSpec(storage)?.title, 'Acme Loyalty Hub');
  const loaded = loadWizardPreviewWorkspace(storage);
  assert.equal(loaded.workspace.title, 'Acme Loyalty Hub');
  assert.equal(loaded.workspace.id, 'wizard-preview');
});

test('AGENTS.md from wizard preview contains zero undefined Architecture bullets', () => {
  const preview = {
    ...SAMPLE_PREVIEW,
    architecture: {
      summary: 'Loyalty hub architecture',
      components: [
        { id: 'cmp-web', name: 'Web App', role: 'Member screens' },
        { id: 'cmp-api', name: 'API', role: 'Domain rules' },
        { id: 'cmp-db', name: 'Database', role: 'Stores points' }
      ],
      nodes: [
        { id: 'node-web', label: 'Web app', layer: 'client' },
        { id: 'node-api', label: 'API', layer: 'backend' },
        { id: 'node-db', label: 'DB', layer: 'data' },
        { id: 'node-jobs', label: 'Jobs', layer: 'backend' },
        { id: 'node-stripe', label: 'Stripe', layer: 'external' }
      ]
    }
  };
  const workspace = adaptWizardPreviewToWorkspace(preview);
  const agents = buildAgentsMd(workspace);
  assert.doesNotMatch(agents, /undefined/);
  assert.match(agents, /Web App|Web app/);
  assert.match(agents, /## Architecture/);
});

test('AGENTS.md from node-only architecture uses labels (never undefined)', () => {
  const workspace = adaptWizardPreviewToWorkspace(SAMPLE_PREVIEW);
  const agents = buildAgentsMd(workspace);
  assert.doesNotMatch(agents, /- undefined:/);
  assert.doesNotMatch(agents, /undefined/);
  assert.match(agents, /Web app/);
});

test('Quick-Add mutations write preview storage that Workspace reads', () => {
  const storage = memoryStorage({
    [WIZARD_PREVIEW_STORAGE_KEY]: JSON.stringify({
      ...SAMPLE_PREVIEW,
      // Seed components so Quick-Add must also sync via integrations/nodes path.
      architecture: {
        summary: 'Loyalty hub with seeded components',
        components: [
          { id: 'cmp-web', name: 'Web App', role: 'Member screens' },
          { id: 'cmp-api', name: 'API', role: 'Domain rules' }
        ],
        nodes: [
          { id: 'node-web', label: 'Web app', layer: 'client' },
          { id: 'node-api', label: 'API', layer: 'backend' }
        ],
        edges: [],
        dataModels: [{ name: 'Member', fields: ['id', 'points'] }]
      },
      screens: [{ id: 'SCR-001', name: 'Wallet', purpose: 'See points', requirementIds: ['REQ-001'] }],
      integrations: [],
      requirements: SAMPLE_PREVIEW.requirements
    })
  });

  let preview = readWizardPreviewSpec(storage);
  preview = addFeatureToSpec(preview, { title: 'Studio Reviews feature', priority: 'must' });
  const newReq = preview.requirements[preview.requirements.length - 1];
  assert.match(newReq.id, /^REQ-\d+$/);

  preview = addScreenToSpec(preview, {
    name: 'Studio Reviews',
    purpose: 'Members leave and read studio reviews'
  });
  const newScreen = preview.screens[preview.screens.length - 1];
  assert.match(newScreen.id, /^SCR-\d+$/);
  const screenReqId = newScreen.requirementIds?.[0] || newScreen.linkedRequirement;

  preview = addIntegrationToSpec(preview, {
    presetId: 'custom',
    customName: 'Shopify',
    purpose: 'Sync studio merch orders'
  });
  const newInt = preview.integrations[preview.integrations.length - 1];
  assert.equal(newInt?.name, 'Shopify');
  assert.ok(preview.architecture.components.some((c) => /Shopify/i.test(c.name || c.label || '')));

  assert.equal(writeWizardPreviewSpec(storage, preview), true);

  const loaded = loadWizardPreviewWorkspace(storage);
  assert.ok(loaded.workspace.requirements.some((r) => r.id === newReq.id));
  assert.ok(loaded.workspace.screens.some((s) => s.id === newScreen.id && s.name === 'Studio Reviews'));
  assert.ok(loaded.workspace.integrations.some((i) => i.id === newInt.id && i.name === 'Shopify'));

  const agents = buildAgentsMd(loaded.workspace);
  assert.doesNotMatch(agents, /undefined/);
  assert.match(agents, new RegExp(newScreen.id));
  assert.match(agents, /Studio Reviews/);
  assert.match(agents, new RegExp(screenReqId));
  assert.match(agents, /Shopify/);
  assert.match(agents, /Sync studio merch orders/);
  assert.match(agents, /## Screens \/ UI/);
  assert.match(agents, /## Integrations/);
  assert.match(agents, /## Requirements/);
});
