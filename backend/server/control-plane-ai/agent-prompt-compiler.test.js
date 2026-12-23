/**
 * Run: node --test backend/server/control-plane-ai/agent-prompt-compiler.test.js
 */

'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  compileAgentPrompt,
  compileAgentPromptSync,
  estimateTokens,
  normalizeCodingTool,
  buildCursorRulesFrontmatter,
  CODING_TOOLS,
  DEFAULT_TOKEN_BUDGET
} = require('./agent-prompt-compiler');

const TASK = {
  id: 'TASK-001',
  title: 'Implement email login',
  description: 'Build the email/password login flow end-to-end.',
  requirementIds: ['REQ-001'],
  acceptanceCriteria: ['Valid email signs in', 'Invalid email shows error'],
  constraints: ['Do not add OAuth in this task']
};

const REQS = [
  {
    id: 'REQ-001',
    title: 'Email login',
    description: 'Users sign in with email and password',
    acceptanceCriteria: ['Valid email signs in', 'Invalid email shows error', 'Session cookie is HttpOnly']
  },
  {
    id: 'REQ-002',
    title: 'Password reset',
    description: 'Users can reset password via email',
    acceptanceCriteria: ['Reset link expires in 1 hour']
  }
];

const ARCH = 'Next.js App Router frontend, Node Express API, Postgres via Prisma.';

describe('agent-prompt-compiler helpers', () => {
  test('normalizeCodingTool maps aliases', () => {
    assert.equal(normalizeCodingTool('cursor'), 'cursor');
    assert.equal(normalizeCodingTool('claude'), 'claude-code');
    assert.equal(normalizeCodingTool('claude-code'), 'claude-code');
    assert.equal(normalizeCodingTool('codex'), 'codex');
    assert.equal(normalizeCodingTool('unknown'), 'cursor');
    assert.deepEqual(CODING_TOOLS.slice().sort(), ['claude-code', 'codex', 'cursor']);
  });

  test('buildCursorRulesFrontmatter is valid YAML-like frontmatter', () => {
    const fm = buildCursorRulesFrontmatter({
      description: 'Specifys alignment',
      globs: ['**/*.ts', 'src/**/*.js'],
      alwaysApply: false
    });
    assert.ok(fm.startsWith('---\n'));
    assert.ok(fm.endsWith('---'));
    assert.match(fm, /description: Specifys alignment/);
    assert.match(fm, /globs:/);
    assert.match(fm, /  - "\*\*\/\*\.ts"|  - \*\*\/\*\.ts/);
    assert.match(fm, /alwaysApply: false/);
  });

  test('estimateTokens is deterministic and positive', () => {
    assert.equal(estimateTokens(''), 0);
    assert.ok(estimateTokens('abcd') >= 1);
    assert.equal(estimateTokens('a'.repeat(40)), 10);
  });
});

describe('agent-prompt-compiler deterministic compile', () => {
  test('compiles cursor brief + specifys.mdc with frontmatter', () => {
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS,
      architectureSummary: ARCH,
      codingTool: 'cursor',
      globs: ['**/*.{ts,tsx}', 'backend/**/*.js']
    });

    assert.match(result.executionBrief, /TASK-001/);
    assert.match(result.executionBrief, /REQ-001/);
    assert.match(result.executionBrief, /Valid email signs in/);
    assert.match(result.executionBrief, /HttpOnly/);
    assert.match(result.executionBrief, /Do not add OAuth/);
    assert.equal(result.meta.codingTool, 'cursor');
    assert.equal(result.meta.source, 'deterministic');
    assert.equal(result.rulesFile.path, '.cursor/rules/specifys.mdc');
    assert.ok(result.rulesFile.content.startsWith('---\n'));
    assert.match(result.rulesFile.content, /alwaysApply: false/);
    assert.match(result.rulesFile.content, /globs:/);
    assert.match(result.rulesFile.mdcContent, /Specifys\.AI alignment/);
  });

  test('claude-code variant includes tool header and companion mdc block', () => {
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS,
      architectureSummary: ARCH,
      codingTool: 'claude-code'
    });
    assert.match(result.executionBrief, /Claude Code/);
    assert.equal(result.rulesFile.path, 'CLAUDE.md');
    assert.equal(result.rulesFile.format, 'claude-md');
    assert.match(result.rulesFile.content, /\.cursor\/rules\/specifys\.mdc/);
    assert.match(result.rulesFile.mdcContent, /^---\n/);
  });

  test('codex variant targets AGENTS.md', () => {
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS,
      codingTool: 'codex'
    });
    assert.match(result.executionBrief, /Codex/);
    assert.equal(result.rulesFile.path, 'AGENTS.md');
    assert.equal(result.rulesFile.format, 'agents-md');
    assert.ok(result.rulesFile.mdcContent.includes('alwaysApply:'));
  });

  test('enforces token budget by trimming secondary context', () => {
    const longArch = 'Architecture detail. '.repeat(500);
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS,
      architectureSummary: longArch,
      codingTool: 'cursor',
      tokenBudget: 800
    });
    assert.ok(result.meta.tokenEstimate <= 800);
    assert.equal(result.meta.tokenBudget, 800);
    assert.equal(result.meta.trimmed, true);
    // Critical IDs / AC must survive
    assert.match(result.executionBrief, /TASK-001/);
    assert.match(result.executionBrief, /REQ-001/);
    assert.match(result.executionBrief, /Valid email signs in/);
  });

  test('extreme token budget still keeps task + REQ ids', () => {
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS,
      architectureSummary: ARCH,
      tokenBudget: 200
    });
    assert.ok(result.meta.tokenEstimate <= 200);
    assert.equal(result.meta.trimmed, true);
    assert.match(result.executionBrief, /TASK-001/);
    assert.match(result.executionBrief, /REQ-001/);
  });

  test('default token budget is applied', () => {
    const result = compileAgentPromptSync({
      task: TASK,
      requirements: REQS
    });
    assert.equal(result.meta.tokenBudget, DEFAULT_TOKEN_BUDGET);
  });

  test('handles empty requirements / missing links', () => {
    const result = compileAgentPromptSync({
      task: { id: 'TASK-099', title: 'Orphan', requirementIds: ['REQ-099'] },
      requirements: []
    });
    assert.match(result.executionBrief, /TASK-099/);
    assert.match(result.executionBrief, /REQ-099/);
    assert.deepEqual(result.meta.requirementIds, ['REQ-099']);
  });

  test('async compileAgentPrompt defaults to deterministic path', async () => {
    const result = await compileAgentPrompt({
      task: TASK,
      requirements: REQS,
      codingTool: 'cursor'
    });
    assert.equal(result.meta.source, 'deterministic');
  });
});

describe('agent-prompt-compiler AI enhancement', () => {
  test('enhanceWithAI uses Responses client and preserves IDs', async () => {
    let seenModel = null;
    const client = {
      async createJsonResponse(opts) {
        seenModel = opts.model;
        assert.equal(opts.schemaName, 'agent_prompt_enhance');
        return {
          executionBrief: `# Enhanced\nTASK-001 and REQ-001\n- Valid email signs in\n`,
          rulesBody: 'Stay on TASK-001 / REQ-001. Valid email signs in.'
        };
      }
    };
    const result = await compileAgentPrompt({
      task: TASK,
      requirements: REQS,
      codingTool: 'cursor',
      enhanceWithAI: true,
      client
    });
    assert.equal(seenModel, 'gpt-5-mini');
    assert.equal(result.meta.source, 'openai');
    assert.match(result.executionBrief, /TASK-001/);
    assert.match(result.executionBrief, /REQ-001/);
  });

  test('AI enhancement that drops REQ ids is discarded for deterministic fallback', async () => {
    const client = {
      async createJsonResponse() {
        return {
          executionBrief: 'Do something vague without ids',
          rulesBody: 'loose rules'
        };
      }
    };
    const result = await compileAgentPrompt({
      task: TASK,
      requirements: REQS,
      enhanceWithAI: true,
      client
    });
    assert.equal(result.meta.source, 'deterministic');
    assert.match(result.executionBrief, /REQ-001/);
  });

  test('offline enhance falls back to deterministic', async () => {
    const result = await compileAgentPrompt({
      task: TASK,
      requirements: REQS,
      enhanceWithAI: true,
      offline: true
    });
    assert.equal(result.meta.source, 'deterministic');
  });

  test('failed enhance falls back to deterministic', async () => {
    const client = {
      async createJsonResponse() {
        throw new Error('boom');
      }
    };
    const result = await compileAgentPrompt({
      task: TASK,
      requirements: REQS,
      enhanceWithAI: true,
      client
    });
    assert.equal(result.meta.source, 'deterministic');
  });
});
