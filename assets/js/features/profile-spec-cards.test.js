import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isSpecV2Doc,
  getSpecV2Summary,
  getSpecV2Counters,
  formatSpecV2CounterLabel,
  buildSpecV2WorkspaceItem,
  getSpecV2ProgressItems,
  getLegacyProgressItems
} from './profile/spec-card-helpers.js';

const SAMPLE_SPEC_V2 = {
  schemaVersion: '2.0',
  title: 'Habitide',
  overview: {
    appName: 'Habitide',
    oneLiner: 'Build habits that stick without guilt',
    ideaSummary: 'A calm habit tracker for busy founders'
  },
  screens: [{ id: 'SCR-001' }, { id: 'SCR-002' }, { id: 'SCR-003' }, { id: 'SCR-004' }, { id: 'SCR-005' }],
  integrations: [{ id: 'INT-001' }, { id: 'INT-002' }],
  tasks: Array.from({ length: 6 }, (_, i) => ({ id: `TASK-${String(i + 1).padStart(3, '0')}` }))
};

test('isSpecV2Doc detects wizard / schemaVersion / isSpecV2 flags', () => {
  assert.equal(isSpecV2Doc({ specV2: SAMPLE_SPEC_V2 }), true);
  assert.equal(isSpecV2Doc({ schemaVersion: '2.0' }), true);
  assert.equal(isSpecV2Doc({ isSpecV2: true }), true);
  assert.equal(isSpecV2Doc({ title: 'Legacy', technical: '{}' }), false);
  assert.equal(isSpecV2Doc(null), false);
});

test('getSpecV2Summary prefers oneLiner then ideaSummary — never Legacy copy', () => {
  const summary = getSpecV2Summary({ specV2: SAMPLE_SPEC_V2 });
  assert.equal(summary, 'Build habits that stick without guilt');
  assert.equal(/legacy/i.test(summary), false);

  const fromIdea = getSpecV2Summary({
    specV2: {
      overview: { ideaSummary: 'Plain English idea summary only' }
    }
  });
  assert.equal(fromIdea, 'Plain English idea summary only');
});

test('counters and label match Spec 2.0 card copy', () => {
  const counters = getSpecV2Counters({ specV2: SAMPLE_SPEC_V2 });
  assert.deepEqual(counters, { screens: 5, integrations: 2, tasks: 6 });
  assert.equal(formatSpecV2CounterLabel(counters), '5 Screens · 2 Integrations · 6 Build Tasks');
});

test('buildSpecV2WorkspaceItem emits Open Spec / Open Workspace URLs and Spec 2.0 type', () => {
  const item = buildSpecV2WorkspaceItem('abc123', {
    title: 'Habitide',
    schemaVersion: '2.0',
    specV2: SAMPLE_SPEC_V2,
    createdAt: '2026-12-26T00:00:00.000Z'
  });
  assert.equal(item.type, 'spec-v2');
  assert.equal(item.isSpecV2, true);
  assert.equal(item.viewUrl, '/pages/spec-v2.html?id=abc123');
  assert.equal(item.workspaceUrl, '/pages/workspace.html?id=abc123');
  assert.equal(/legacy/i.test(item.description), false);
  assert.equal(item.counters.screens, 5);
});

test('Spec 2.0 progress pills are teal-ready statuses; legacy Documentation is never in-progress yellow', () => {
  const v2 = getSpecV2ProgressItems(buildSpecV2WorkspaceItem('x', { specV2: SAMPLE_SPEC_V2 }));
  assert.ok(v2.every((p) => p.status === 'ready' || p.status === 'pending'));
  assert.equal(v2.some((p) => p.name === 'Documentation'), false);

  const legacy = getLegacyProgressItems();
  const docs = legacy.find((p) => p.name === 'Documentation');
  assert.ok(docs);
  assert.equal(docs.status, 'ready');
  assert.equal(legacy.some((p) => p.status === 'in-progress'), false);
});
