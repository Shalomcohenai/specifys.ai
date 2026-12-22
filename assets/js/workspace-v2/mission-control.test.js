import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoWorkspace } from './demo-data.js';
import {
  buildTraceabilityMatrix,
  detectSpecDrift,
  acknowledgeDrift,
  getPendingProposals,
  approveProposal,
  rejectProposal,
  selectNextTaskForAgent,
  buildAgentPrompt,
  normalizeReqStatus
} from './mission-control.js';

test('normalizeReqStatus maps lifecycle aliases onto Draft→Verified', () => {
  assert.equal(normalizeReqStatus('In Progress'), 'In Dev');
  assert.equal(normalizeReqStatus('in_progress'), 'In Dev');
  assert.equal(normalizeReqStatus('Verified'), 'Verified');
  assert.equal(normalizeReqStatus('nope'), 'Draft');
});

test('traceability matrix reports linked tasks and coverage %', () => {
  const ws = createDemoWorkspace('cov-1');
  const matrix = buildTraceabilityMatrix(ws);
  assert.ok(matrix.rows.length >= 5);
  const req1 = matrix.rows.find((r) => r.id === 'REQ-001');
  assert.equal(req1.linkedTaskCount, 2);
  assert.equal(req1.status, 'In Dev');
  assert.ok(matrix.coveragePercent > 0);
  assert.ok(matrix.coveragePercent <= 100);
  assert.equal(matrix.totals.requirements, matrix.rows.length);
});

test('spec-drift alerts when a requirement changes after linked tasks complete', () => {
  const ws = createDemoWorkspace('drift-1');
  const alerts = detectSpecDrift(ws);
  assert.ok(alerts.some((a) => a.requirementId === 'REQ-003'));
  const ack = acknowledgeDrift(ws, alerts.find((a) => a.requirementId === 'REQ-003').id);
  const after = detectSpecDrift(ack);
  assert.equal(
    after.some((a) => a.requirementId === 'REQ-003'),
    false
  );
});

test('pending IDE proposals can be approved (version snapshot) or rejected', () => {
  const ws = createDemoWorkspace('prop-1');
  assert.equal(getPendingProposals(ws).length, 2);

  const approved = approveProposal(ws, 'prop_demo_1', { now: '2026-12-22T00:00:00.000Z' });
  assert.ok(approved.version);
  assert.equal(approved.proposal.status, 'approved');
  const req2 = approved.workspace.requirements.find((r) => r.id === 'REQ-002');
  assert.match(req2.title, /variables/i);
  assert.ok(approved.workspace.versions[0].label.includes('Approved IDE proposal'));
  assert.equal(getPendingProposals(approved.workspace).length, 1);

  const rejected = rejectProposal(approved.workspace, 'prop_demo_2');
  assert.equal(getPendingProposals(rejected).length, 0);
  assert.equal(rejected.proposals.find((p) => p.id === 'prop_demo_2').status, 'rejected');
});

test('Next Task for Agent picks highest-priority unblocked task', () => {
  const ws = createDemoWorkspace('next-1');
  const next = selectNextTaskForAgent(ws);
  assert.ok(next);
  assert.equal(next.id, 'TASK-001');
  const prompt = buildAgentPrompt(next, ws);
  assert.match(prompt, /TASK-001/);
  assert.match(prompt, /REQ-001/);
});
