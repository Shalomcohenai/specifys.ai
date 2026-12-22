import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoWorkspace } from './demo-data.js';
import {
  snapshotVersion,
  restoreVersion,
  addRequirement,
  updateRequirement,
  addTask,
  toggleTaskDone,
  filterTasks,
  applySuggestedActionLocally
} from './state.js';

test('version snapshot + restore round-trip', () => {
  let ws = createDemoWorkspace('ver-1');
  const beforeTitle = ws.requirements[0].title;
  ws = updateRequirement(ws, 'REQ-001', { title: 'Changed title' });
  assert.notEqual(ws.requirements.find((r) => r.id === 'REQ-001').title, beforeTitle);
  assert.ok(ws.versions.length >= 1);

  const snapId = ws.versions.find((v) => v.reason === 'requirement-update')?.id;
  assert.ok(snapId);
  ws = restoreVersion(ws, snapId);
  assert.equal(ws.requirements.find((r) => r.id === 'REQ-001').title, beforeTitle);
  assert.ok(ws.versions.some((v) => v.reason === 'pre-restore'));
});

test('requirement and task mutations + filters', () => {
  let ws = createDemoWorkspace('mut-1');
  ws = addRequirement(ws, { title: 'Fresh REQ', status: 'Draft' });
  const added = ws.requirements[ws.requirements.length - 1];
  assert.match(added.id, /^REQ-\d{3}$/);

  ws = addTask(ws, { title: 'Fresh task', requirementIds: [added.id], status: 'todo' });
  const task = ws.tasks[ws.tasks.length - 1];
  assert.match(task.id, /^TASK-\d{3}$/);

  ws = toggleTaskDone(ws, task.id);
  assert.equal(ws.tasks.find((t) => t.id === task.id).status, 'done');

  const filtered = filterTasks(ws.tasks, { status: 'done', requirementId: added.id });
  assert.ok(filtered.some((t) => t.id === task.id));
});

test('apply suggested chat action locally', () => {
  let ws = createDemoWorkspace('chat-1');
  const before = ws.requirements.length;
  ws = applySuggestedActionLocally(ws, {
    id: 'a1',
    type: 'add_requirement',
    title: 'From chat',
    payload: { title: 'From chat', description: 'Added via suggestedActions' }
  });
  assert.equal(ws.requirements.length, before + 1);
  assert.ok(ws.requirements.some((r) => r.title === 'From chat'));
});

test('snapshotVersion appends without dropping existing history', () => {
  const ws = createDemoWorkspace('snap-1');
  const next = snapshotVersion(ws, { label: 'Manual', reason: 'manual-edit' });
  assert.ok(next.versions.length >= ws.versions.length);
  assert.equal(next.versions[0].label, 'Manual');
});
