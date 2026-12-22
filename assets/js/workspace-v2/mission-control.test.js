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
  assert.ok(req1.linkedTaskCount >= 1);
  assert.ok(matrix.coveragePercent > 0);
  assert.ok(matrix.coveragePercent <= 100);
  assert.equal(matrix.totals.requirements, matrix.rows.length);
  assert.doesNotMatch(JSON.stringify(ws), /relaydesk/i);
});

test('spec-drift alerts when a requirement changes after linked tasks complete', () => {
  const ws = createDemoWorkspace('drift-1');
  const alerts = detectSpecDrift(ws);
  assert.ok(alerts.length >= 1);
  const target = alerts[0];
  const ack = acknowledgeDrift(ws, target.id);
  const after = detectSpecDrift(ack);
  assert.equal(
    after.some((a) => a.id === target.id),
    false
  );
});

test('pending IDE proposals can be approved (version snapshot) or rejected', () => {
  const ws = createDemoWorkspace('prop-1');
  const pending = getPendingProposals(ws);
  assert.ok(pending.length >= 2);
  assert.ok(pending.every((p) => p.impactAnalysis?.risk));

  const firstId = pending.find((p) => p.id === 'prop_demo_1')?.id || pending[0].id;
  const approved = approveProposal(ws, firstId, { now: '2026-12-22T00:00:00.000Z' });
  assert.ok(approved.version);
  assert.equal(approved.proposal.status, 'approved');
  assert.ok(approved.workspace.versions[0].label.includes('Approved IDE proposal'));

  const secondId =
    getPendingProposals(approved.workspace).find((p) => p.id === 'prop_demo_2')?.id ||
    getPendingProposals(approved.workspace)[0]?.id;
  assert.ok(secondId);
  const rejected = rejectProposal(approved.workspace, secondId);
  assert.equal(rejected.proposals.find((p) => p.id === secondId).status, 'rejected');
});

test('Next Task for Agent picks highest-priority unblocked task', () => {
  const ws = createDemoWorkspace('next-1');
  const next = selectNextTaskForAgent(ws);
  assert.ok(next);
  assert.match(next.id, /^TASK-/);
  const prompt = buildAgentPrompt(next, ws);
  assert.match(prompt, new RegExp(next.id));
  assert.match(prompt, /REQ-/);
});
