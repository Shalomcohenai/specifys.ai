/**
 * Greenfield agent prompt compiler (Sprint 3 Wave 1 — Workstream C).
 *
 * Compiles a token-budgeted execution brief for Cursor / Claude Code / Codex
 * plus a ready-to-write `.cursor/rules/specifys.mdc` (and tool-appropriate
 * variants). Pure deterministic path by default; optional AI enhancement via
 * Responses API (gpt-5-mini).
 */

'use strict';

const { createStructuredJson, isOffline } = require('./responses-client');

const CODING_TOOLS = Object.freeze(['cursor', 'claude-code', 'codex']);
const DEFAULT_TOKEN_BUDGET = 3500;
const DEFAULT_GLOBS = ['**/*.{js,jsx,ts,tsx,mjs,cjs}', '**/*.{py,go,rs,java}', '**/*.{md,mdc,json,yml,yaml}'];

const ENHANCE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    executionBrief: { type: 'string' },
    rulesBody: { type: 'string' }
  },
  required: ['executionBrief', 'rulesBody']
};

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function estimateTokens(text) {
  const s = typeof text === 'string' ? text : String(text || '');
  if (!s) return 0;
  // Approximate: ~4 chars per token for English/code mixed content.
  return Math.ceil(s.length / 4);
}

function normalizeCodingTool(tool) {
  const t = asText(tool).toLowerCase().replace(/_/g, '-');
  if (t === 'claude' || t === 'anthropic' || t === 'claude-code') return 'claude-code';
  if (t === 'openai' || t === 'codex' || t === 'openai-codex') return 'codex';
  if (t === 'cursor' || t === 'cursor-ide') return 'cursor';
  return 'cursor';
}

function normalizeRequirement(raw, index = 0) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: `REQ-${String(index + 1).padStart(3, '0')}`,
      title: '',
      description: '',
      acceptanceCriteria: []
    };
  }
  const idRaw = asText(raw.id || raw.requirementId).toUpperCase();
  const match = idRaw.match(/REQ-?(\d+)/i);
  const id = match ? `REQ-${String(Number(match[1])).padStart(3, '0')}` : idRaw || `REQ-${String(index + 1).padStart(3, '0')}`;
  const acceptanceCriteria = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria.map(asText).filter(Boolean)
    : [];
  return {
    id,
    title: asText(raw.title),
    description: asText(raw.description),
    acceptanceCriteria
  };
}

function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: 'TASK-001',
      title: 'Implement next slice',
      description: '',
      requirementIds: [],
      acceptanceCriteria: [],
      constraints: []
    };
  }
  const idRaw = asText(raw.id || raw.taskId).toUpperCase();
  const match = idRaw.match(/TASK-?(\d+)/i);
  const id = match ? `TASK-${String(Number(match[1])).padStart(3, '0')}` : idRaw || 'TASK-001';
  const requirementIds = Array.isArray(raw.requirementIds)
    ? raw.requirementIds.map((x) => asText(x).toUpperCase()).filter(Boolean)
    : raw.requirementId
      ? [asText(raw.requirementId).toUpperCase()]
      : [];
  return {
    id,
    title: asText(raw.title) || 'Untitled task',
    description: asText(raw.description),
    requirementIds,
    acceptanceCriteria: Array.isArray(raw.acceptanceCriteria)
      ? raw.acceptanceCriteria.map(asText).filter(Boolean)
      : [],
    constraints: Array.isArray(raw.constraints) ? raw.constraints.map(asText).filter(Boolean) : []
  };
}

function normalizeGlobs(globs) {
  if (!globs) return DEFAULT_GLOBS.slice();
  if (typeof globs === 'string') {
    return globs
      .split(/[,\n]/)
      .map((g) => g.trim())
      .filter(Boolean);
  }
  if (Array.isArray(globs)) {
    const cleaned = globs.map(asText).filter(Boolean);
    return cleaned.length ? cleaned : DEFAULT_GLOBS.slice();
  }
  return DEFAULT_GLOBS.slice();
}

function yamlQuote(value) {
  const s = String(value ?? '');
  if (/[:#\[\]{},&*!|>'"%@`]/.test(s) || s.includes('\n') || s === '') {
    return JSON.stringify(s);
  }
  return s;
}

/**
 * Build valid YAML frontmatter for `.cursor/rules/specifys.mdc`.
 */
function buildCursorRulesFrontmatter({ description, globs, alwaysApply = false }) {
  const globList = normalizeGlobs(globs);
  const lines = [
    '---',
    `description: ${yamlQuote(description || 'Specifys.ai workspace alignment rules')}`,
    'globs:'
  ];
  for (const g of globList) {
    lines.push(`  - ${yamlQuote(g)}`);
  }
  lines.push(`alwaysApply: ${alwaysApply ? 'true' : 'false'}`);
  lines.push('---');
  return lines.join('\n');
}

function toolHeader(codingTool, taskId) {
  switch (codingTool) {
    case 'claude-code':
      return [
        `# Claude Code execution brief — ${taskId}`,
        '',
        '<!-- tool: claude-code | source: specifys.ai agent-prompt-compiler -->',
        'Follow CLAUDE.md project conventions. Stay inside this task scope.'
      ].join('\n');
    case 'codex':
      return [
        `# Codex execution brief — ${taskId}`,
        '',
        '<!-- tool: codex | source: specifys.ai agent-prompt-compiler -->',
        'Prefer small verified diffs. Do not expand scope beyond linked REQ IDs.'
      ].join('\n');
    case 'cursor':
    default:
      return [
        `# Cursor execution brief — ${taskId}`,
        '',
        '<!-- tool: cursor | source: specifys.ai agent-prompt-compiler -->',
        'Respect `.cursor/rules/specifys.mdc`. Keep changes task-scoped.'
      ].join('\n');
  }
}

function rulesFileMeta(codingTool) {
  switch (codingTool) {
    case 'claude-code':
      return {
        path: 'CLAUDE.md',
        format: 'claude-md',
        cursorRulesPath: '.cursor/rules/specifys.mdc'
      };
    case 'codex':
      return {
        path: 'AGENTS.md',
        format: 'agents-md',
        cursorRulesPath: '.cursor/rules/specifys.mdc'
      };
    case 'cursor':
    default:
      return {
        path: '.cursor/rules/specifys.mdc',
        format: 'cursor-mdc',
        cursorRulesPath: '.cursor/rules/specifys.mdc'
      };
  }
}

function buildCriticalSections({ task, linkedReqs, architectureSummary, codingTool }) {
  const acFromTask = task.acceptanceCriteria.slice();
  const acFromReqs = linkedReqs.flatMap((r) =>
    r.acceptanceCriteria.map((c) => `${r.id}: ${c}`)
  );
  const allAc = [...acFromTask, ...acFromReqs];
  const uniqueAc = [...new Set(allAc)];

  const critical = [
    toolHeader(codingTool, task.id),
    '',
    '## Task',
    `${task.id} — ${task.title}`,
    task.description || '(no description provided)',
    '',
    '## Requirement IDs (do not drop)',
    linkedReqs.length
      ? linkedReqs.map((r) => `- ${r.id} — ${r.title || '(untitled)'}`).join('\n')
      : '- (none explicitly linked)',
    '',
    '## Acceptance criteria (must satisfy)',
    uniqueAc.length ? uniqueAc.map((c) => `- ${c}`).join('\n') : '- Match linked requirement intent.',
    '',
    '## Constraints',
    ...(task.constraints.length
      ? task.constraints.map((c) => `- ${c}`)
      : ['- Do not invent new product scope', '- Prefer small, verified changes'])
  ];

  const secondary = [
    '',
    '## Linked requirement detail',
    linkedReqs.length
      ? linkedReqs
          .map((r) => {
            const ac = r.acceptanceCriteria.length
              ? `\n  AC:\n${r.acceptanceCriteria.map((c) => `  - ${c}`).join('\n')}`
              : '';
            return `- ${r.id} — ${r.title}: ${r.description || r.title}${ac}`;
          })
          .join('\n')
      : '- None',
    '',
    '## Architecture summary',
    asText(architectureSummary) || '(not provided)',
    '',
    '## Verification',
    '- Manually verify the happy path for this task',
    '- Cite which REQ-### / AC items were covered',
    '',
    'When done, summarize files changed and how acceptance criteria were verified.'
  ];

  return { critical: critical.join('\n'), secondary: secondary.join('\n'), uniqueAc, linkedReqs };
}

/**
 * Deterministically trim secondary context to fit a token budget while keeping
 * critical acceptance criteria / REQ IDs / constraints intact.
 */
function hardCapText(text, tokenBudget) {
  const budget = Math.max(1, Number(tokenBudget) || DEFAULT_TOKEN_BUDGET);
  // Reserve one char for a trailing newline so estimateTokens(text) stays <= budget.
  const maxChars = Math.max(1, budget * 4 - 1);
  let out = text;
  if (out.length > maxChars) {
    out = `${out.slice(0, Math.max(0, maxChars - 1))}…`;
  }
  return out.endsWith('\n') ? out : `${out}\n`;
}

function applyTokenBudget(critical, secondary, tokenBudget) {
  // Allow tight budgets for tests / IDE mini-prompts; floor only when unset/invalid.
  const rawBudget = Number(tokenBudget);
  const budget =
    Number.isFinite(rawBudget) && rawBudget > 0
      ? Math.max(50, Math.floor(rawBudget))
      : DEFAULT_TOKEN_BUDGET;
  const criticalTokens = estimateTokens(critical);
  if (criticalTokens >= budget) {
    // Extreme budget: keep critical only, hard-trim with ellipsis if needed.
    const trimmedCritical = hardCapText(critical, budget);
    return {
      text: trimmedCritical,
      tokenEstimate: estimateTokens(trimmedCritical),
      tokenBudget: budget,
      trimmed: true,
      droppedSecondary: true
    };
  }

  const remaining = budget - criticalTokens;
  const secondaryMaxChars = Math.max(0, remaining * 4);
  let secondaryText = secondary;
  let trimmed = false;
  if (secondary.length > secondaryMaxChars) {
    trimmed = true;
    // Prefer keeping architecture line + verification; drop long requirement detail first.
    const sections = secondary.split(/\n## /);
    const kept = [];
    let used = 0;
    for (let i = 0; i < sections.length; i++) {
      const block = i === 0 ? sections[i] : `## ${sections[i]}`;
      const cost = block.length;
      if (used + cost <= secondaryMaxChars) {
        kept.push(block);
        used += cost;
      } else if (/^## Architecture|^## Verification|Architecture summary|Verification/.test(block)) {
        const slice = block.slice(0, Math.max(0, secondaryMaxChars - used - 1));
        if (slice) kept.push(`${slice}…`);
        used = secondaryMaxChars;
        break;
      } else {
        const stub = `## ${block.replace(/^## /, '').split('\n')[0]}\n(trimmed for token budget)`;
        if (used + stub.length <= secondaryMaxChars) {
          kept.push(stub);
          used += stub.length;
        }
        if (used >= secondaryMaxChars) break;
      }
    }
    secondaryText = kept.join('\n');
  }

  let text = `${critical}\n${secondaryText}`.replace(/\n{3,}/g, '\n\n').trim() + '\n';
  if (estimateTokens(text) > budget) {
    trimmed = true;
    text = hardCapText(text, budget);
  }
  return {
    text,
    tokenEstimate: estimateTokens(text),
    tokenBudget: budget,
    trimmed,
    droppedSecondary: false
  };
}

function buildRulesBody({ task, linkedReqs, uniqueAc, architectureSummary, codingTool }) {
  const reqIds = linkedReqs.map((r) => r.id).join(', ') || 'linked REQ-###';
  const lines = [
    `# Specifys.ai alignment — ${task.id}`,
    '',
    'You are implementing a scoped Specifys.ai workspace task.',
    `Coding tool target: ${codingTool}.`,
    '',
    '## Hard rules',
    `- Stay within ${task.id} and ${reqIds}.`,
    '- Do not invent product scope beyond acceptance criteria.',
    '- Preserve requirement IDs (REQ-###) in commits/PR summaries when relevant.',
    '- Prefer small verified diffs over broad refactors.',
    '',
    '## Acceptance criteria',
    ...(uniqueAc.length ? uniqueAc.map((c) => `- ${c}`) : ['- Match linked requirement intent.']),
    '',
    '## Architecture',
    asText(architectureSummary) || 'Follow the project architecture summary in the pack.',
    '',
    '## Done when',
    '- Acceptance criteria above are met or explicitly deferred with rationale.',
    '- Changes are verified locally for the task happy path.'
  ];
  return lines.join('\n');
}

function assembleRulesFile({ codingTool, description, globs, alwaysApply, body }) {
  const meta = rulesFileMeta(codingTool);
  const frontmatter = buildCursorRulesFrontmatter({ description, globs, alwaysApply });
  // Always include a valid .cursor/rules/specifys.mdc block (Wave 2 may write it),
  // plus tool-primary content for claude-code / codex.
  let content;
  if (codingTool === 'cursor') {
    content = `${frontmatter}\n\n${body.trim()}\n`;
  } else if (codingTool === 'claude-code') {
    content = [
      '<!-- specifys.ai compiled rules for Claude Code -->',
      '',
      body.trim(),
      '',
      '---',
      '',
      '### Companion Cursor rules file (`.cursor/rules/specifys.mdc`)',
      '',
      '```mdc',
      frontmatter,
      '',
      body.trim(),
      '```',
      ''
    ].join('\n');
  } else {
    content = [
      '<!-- specifys.ai compiled rules for Codex / AGENTS.md -->',
      '',
      body.trim(),
      '',
      '---',
      '',
      '### Companion Cursor rules file (`.cursor/rules/specifys.mdc`)',
      '',
      '```mdc',
      frontmatter,
      '',
      body.trim(),
      '```',
      ''
    ].join('\n');
  }

  return {
    path: meta.path,
    format: meta.format,
    cursorRulesPath: meta.cursorRulesPath,
    frontmatter,
    content,
    mdcContent: `${frontmatter}\n\n${body.trim()}\n`
  };
}

/**
 * Pure deterministic compile (default / fallback).
 */
function compileAgentPromptSync(input = {}) {
  const codingTool = normalizeCodingTool(input.codingTool || input.tool || 'cursor');
  const task = normalizeTask(input.task);
  const allReqs = (Array.isArray(input.requirements) ? input.requirements : []).map(
    normalizeRequirement
  );
  const linkedReqs = allReqs.filter((r) =>
    task.requirementIds.some((id) => id === r.id || id.replace(/^REQ-?/, 'REQ-') === r.id)
  );
  // If task lists REQ ids not present in requirements array, synthesize stubs so IDs survive.
  for (const id of task.requirementIds) {
    const normalized = id.match(/REQ-?(\d+)/i)
      ? `REQ-${String(Number(id.match(/REQ-?(\d+)/i)[1])).padStart(3, '0')}`
      : id;
    if (!linkedReqs.some((r) => r.id === normalized)) {
      const found = allReqs.find((r) => r.id === normalized);
      if (found) linkedReqs.push(found);
      else linkedReqs.push({ id: normalized, title: '', description: '', acceptanceCriteria: [] });
    }
  }

  const architectureSummary = asText(input.architectureSummary);
  const tokenBudget = Number(input.tokenBudget) > 0 ? Number(input.tokenBudget) : DEFAULT_TOKEN_BUDGET;
  const globs = normalizeGlobs(input.globs);
  const alwaysApply = input.alwaysApply === true;

  const { critical, secondary, uniqueAc } = buildCriticalSections({
    task,
    linkedReqs,
    architectureSummary,
    codingTool
  });

  const budgeted = applyTokenBudget(critical, secondary, tokenBudget);
  const rulesBody = buildRulesBody({
    task,
    linkedReqs,
    uniqueAc,
    architectureSummary,
    codingTool
  });
  const rulesFile = assembleRulesFile({
    codingTool,
    description: `Specifys alignment for ${task.id}: ${task.title}`.slice(0, 120),
    globs,
    alwaysApply,
    body: rulesBody
  });

  return {
    executionBrief: budgeted.text,
    rulesFile,
    meta: {
      codingTool,
      taskId: task.id,
      requirementIds: linkedReqs.map((r) => r.id),
      tokenBudget: budgeted.tokenBudget,
      tokenEstimate: budgeted.tokenEstimate,
      trimmed: budgeted.trimmed,
      source: 'deterministic',
      globs
    }
  };
}

/**
 * Compile an execution brief + rules file. Optional AI enhancement.
 *
 * @param {{
 *   task: object|string,
 *   requirements?: Array<object>,
 *   architectureSummary?: string,
 *   codingTool?: 'cursor'|'claude-code'|'codex',
 *   tokenBudget?: number,
 *   globs?: string[]|string,
 *   alwaysApply?: boolean,
 *   enhanceWithAI?: boolean,
 *   client?: object,
 *   fetchFn?: Function,
 *   apiKey?: string,
 *   offline?: boolean,
 *   model?: string
 * }} input
 */
async function compileAgentPrompt(input = {}) {
  const base = compileAgentPromptSync(input);

  const wantAI = input.enhanceWithAI === true;
  if (!wantAI || isOffline(input)) {
    return base;
  }

  try {
    const enhanced = await createStructuredJson({
      instructions: [
        'You enhance Specifys.ai agent execution briefs.',
        'Keep ALL requirement IDs (REQ-###), task IDs (TASK-###), and acceptance criteria verbatim.',
        'Tighten wording for the target coding tool. Do not invent new scope.',
        'Return JSON with executionBrief and rulesBody strings only.'
      ].join(' '),
      input: JSON.stringify({
        codingTool: base.meta.codingTool,
        tokenBudget: base.meta.tokenBudget,
        executionBrief: base.executionBrief,
        rulesBody: base.rulesFile.content
      }),
      schema: ENHANCE_SCHEMA,
      schemaName: 'agent_prompt_enhance',
      model: input.model,
      client: input.client,
      fetchFn: input.fetchFn,
      apiKey: input.apiKey,
      offline: input.offline,
      disableOpenAI: input.disableOpenAI
    });

    const executionBrief = asText(enhanced.executionBrief) || base.executionBrief;
    const rulesBody = asText(enhanced.rulesBody) || null;

    // Re-enforce token budget after enhancement.
    const budget = base.meta.tokenBudget;
    let finalBrief = executionBrief;
    if (estimateTokens(finalBrief) > budget) {
      finalBrief = finalBrief.slice(0, budget * 4 - 1) + '…\n';
    }

    // Ensure critical IDs still present; otherwise discard enhancement.
    for (const id of [base.meta.taskId, ...base.meta.requirementIds]) {
      if (id && !finalBrief.includes(id)) {
        return base;
      }
    }

    const rulesFile = rulesBody
      ? assembleRulesFile({
          codingTool: base.meta.codingTool,
          description: `Specifys alignment for ${base.meta.taskId}`,
          globs: base.meta.globs,
          alwaysApply: input.alwaysApply === true,
          body: rulesBody
        })
      : base.rulesFile;

    return {
      executionBrief: finalBrief,
      rulesFile,
      meta: {
        ...base.meta,
        tokenEstimate: estimateTokens(finalBrief),
        trimmed: estimateTokens(executionBrief) > budget || base.meta.trimmed,
        source: 'openai'
      }
    };
  } catch (_) {
    return base;
  }
}

module.exports = {
  CODING_TOOLS,
  DEFAULT_TOKEN_BUDGET,
  DEFAULT_GLOBS,
  compileAgentPrompt,
  compileAgentPromptSync,
  estimateTokens,
  normalizeCodingTool,
  buildCursorRulesFrontmatter,
  applyTokenBudget,
  assembleRulesFile
};
