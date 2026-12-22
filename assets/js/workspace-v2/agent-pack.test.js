import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoWorkspace } from './demo-data.js';
import {
  AGENTS_MD_TOKEN_BUDGET,
  estimateTokens,
  enforceTokenBudget,
  exportAgentPack,
  buildAgentsMd,
  buildTaskPrompt
} from './agent-pack.js';

test('AGENTS.md stays within the 1,800 token budget', () => {
  const ws = createDemoWorkspace('pack-1');
  // Inflate overview to force truncation path
  ws.overview.ideaSummary = 'RelayDesk '.repeat(800);
  const agents = buildAgentsMd(ws);
  const tokens = estimateTokens(agents);
  assert.ok(tokens <= AGENTS_MD_TOKEN_BUDGET, `expected <= ${AGENTS_MD_TOKEN_BUDGET}, got ${tokens}`);
  assert.match(agents, /truncated to meet AGENTS\.md token budget/);

  const pack = exportAgentPack(ws);
  assert.ok(pack.agentsTokens <= pack.budget);
  assert.ok(pack.files['AGENTS.md']);
  assert.ok(pack.files['CLAUDE.md']);
  assert.ok(pack.files['PRD.md']);
  assert.ok(pack.files['tasks.md']);
  assert.ok(pack.files['.cursor/rules/specifys.mdc']);
});

test('enforceTokenBudget and task prompt helpers', () => {
  const huge = 'x'.repeat(20000);
  const trimmed = enforceTokenBudget(huge, 100);
  assert.ok(estimateTokens(trimmed) <= 100);

  const ws = createDemoWorkspace('pack-2');
  const prompt = buildTaskPrompt(ws, 'TASK-002');
  assert.match(prompt, /TASK-002/);
  assert.match(prompt, /REQ-002/);
});
