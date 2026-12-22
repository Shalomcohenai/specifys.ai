/**
 * Run: node --test assets/js/home-v2/demo-data.test.js
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_PROJECT, STAGES } from './demo-data.js';

test('homepage demo exposes Pipeflow CRM with SCR-001..005', () => {
  assert.equal(DEMO_PROJECT.id, 'saas-crm');
  assert.equal(DEMO_PROJECT.title, 'Pipeflow CRM');
  assert.equal(DEMO_PROJECT.screens.length, 5);
  assert.deepEqual(
    DEMO_PROJECT.screens.map((s) => s.id),
    ['SCR-001', 'SCR-002', 'SCR-003', 'SCR-004', 'SCR-005']
  );
});

test('homepage demo has four walkthrough stages', () => {
  assert.equal(STAGES.length, 4);
  assert.deepEqual(
    STAGES.map((s) => s.id),
    ['brief', 'wireframes', 'workspace', 'sync']
  );
});

test('homepage demo includes IDE sync artifacts', () => {
  assert.match(DEMO_PROJECT.ideArtifacts.agentsMd, /AGENTS\.md/);
  assert.match(DEMO_PROJECT.ideArtifacts.cursorRules, /Specifys/i);
  assert.match(DEMO_PROJECT.ideArtifacts.claudeCmd, /claude mcp add/);
});
