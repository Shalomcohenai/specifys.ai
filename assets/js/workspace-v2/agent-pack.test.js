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
  ws.overview.ideaSummary = 'LaunchPad '.repeat(800);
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

test('buildAgentsMd never emits undefined for label-only architecture components', () => {
  const agents = buildAgentsMd({
    title: 'FlowMat',
    overview: { ideaSummary: 'Yoga booking', nonGoals: ['Payroll'] },
    technical: { frontend: 'React', backend: 'Node', database: 'Postgres' },
    architecture: {
      summary: 'Studio booking stack',
      components: [
        { id: 'n1', label: 'Web App', type: 'client' },
        { id: 'n2', label: 'API', description: 'Booking rules' },
        { id: 'n3', name: 'Database', role: 'Stores classes' },
        { id: 'n4', title: 'Jobs', type: 'worker' },
        { id: 'n5', label: 'Stripe', tech: 'Payments' }
      ]
    }
  });
  assert.doesNotMatch(agents, /undefined/);
  assert.match(agents, /Web App/);
  assert.match(agents, /Database/);
});

test('buildAgentsMd includes Quick-Add screens, requirements, and integrations', () => {
  const agents = buildAgentsMd({
    title: 'Studio Hub',
    overview: { ideaSummary: 'Studio booking and merch', nonGoals: ['Payroll'] },
    technical: { frontend: 'React', backend: 'Node', database: 'Postgres' },
    architecture: {
      summary: 'Studio stack',
      components: [
        { id: 'n1', name: 'Web App', role: 'Member screens' },
        { id: 'n2', name: 'API', role: 'Domain rules' }
      ]
    },
    requirements: [
      { id: 'REQ-001', title: 'Book a class' },
      { id: 'REQ-006', title: 'Support screen: Studio Reviews' }
    ],
    screens: [
      { id: 'SCR-001', name: 'Home', purpose: 'Browse classes' },
      { id: 'SCR-007', name: 'Studio Reviews', purpose: 'Members leave and read reviews' }
    ],
    integrations: [
      { id: 'INT-001', name: 'Shopify', purpose: 'Sync studio merch orders' }
    ]
  });
  assert.doesNotMatch(agents, /undefined/);
  assert.match(agents, /SCR-007/);
  assert.match(agents, /Studio Reviews/);
  assert.match(agents, /REQ-006/);
  assert.match(agents, /Shopify/);
  assert.match(agents, /Sync studio merch orders/);
  assert.match(agents, /## Screens \/ UI/);
  assert.match(agents, /## Integrations/);
  assert.match(agents, /## Requirements/);
});
