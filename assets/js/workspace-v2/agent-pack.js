/**
 * Greenfield Agent Pack exporter for Workspace v2.
 * Produces .cursor/rules/specifys.mdc, CLAUDE.md, AGENTS.md (≤1800 tokens),
 * PRD.md, and tasks.md from live workspace state.
 */

import { AGENTS_MD_TOKEN_BUDGET } from './constants.js?v=20261227a';
import { buildCursorRulesMdc } from './connect-ide.js?v=20261227a';
import { normalizeReqStatus } from './mission-control.js?v=20261227a';

export { AGENTS_MD_TOKEN_BUDGET };

/**
 * Deterministic token estimator (chars/4, ceiling).
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  if (text == null) return 0;
  const s = String(text);
  if (!s.length) return 0;
  return Math.ceil(s.length / 4);
}

/**
 * Truncate markdown to fit the AGENTS.md token budget.
 * @param {string} content
 * @param {number} [budget]
 */
export function enforceTokenBudget(content, budget = AGENTS_MD_TOKEN_BUDGET) {
  const text = String(content || '');
  if (estimateTokens(text) <= budget) return text;

  const note = '\n\n<!-- truncated to meet AGENTS.md token budget -->\n';
  const noteTokens = estimateTokens(note);
  const targetChars = Math.max(0, (budget - noteTokens) * 4);
  let cut = text.slice(0, targetChars);
  const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '));
  if (lastBreak > targetChars * 0.6) cut = cut.slice(0, lastBreak);
  const result = `${cut.trimEnd()}${note}`;
  if (estimateTokens(result) <= budget) return result;

  const hardChars = Math.max(0, budget * 4 - note.length);
  return `${text.slice(0, hardChars).trimEnd()}${note}`;
}

function list(items, bullet = '-') {
  if (!Array.isArray(items) || !items.length) return '';
  return items
    .map((i) => String(i || '').trim())
    .filter(Boolean)
    .map((i) => `${bullet} ${i}`)
    .join('\n');
}

/**
 * @param {object} workspace
 * @returns {string}
 */
export function buildAgentsMd(workspace) {
  const title = workspace?.title || 'Untitled Spec';
  const overview = workspace?.overview || {};
  const technical = workspace?.technical || {};
  const arch = workspace?.architecture || {};
  const stack = [
    technical.frontend && `- Frontend: ${technical.frontend}`,
    technical.backend && `- Backend: ${technical.backend}`,
    technical.database && `- Database: ${technical.database}`,
    technical.hosting && `- Hosting: ${technical.hosting}`
  ].filter(Boolean);

  const components = Array.isArray(arch.components)
    ? arch.components
        .map((c) => {
          const name = String(c?.name || c?.label || c?.title || '').trim();
          const role = String(c?.role || c?.description || c?.type || '').trim();
          if (!name) return '';
          return role ? `- ${name}: ${role}` : `- ${name}`;
        })
        .filter(Boolean)
        .join('\n')
    : '';

  const parts = [
    `# AGENTS.md — ${title}`,
    '',
    '> Always-on project rules for coding agents. Keep this file short and authoritative.',
    '',
    '## Project',
    overview.ideaSummary || title,
    overview.valueProposition ? `\n**Value proposition:** ${overview.valueProposition}` : '',
    '',
    '## Tech stack',
    stack.length ? stack.join('\n') : '- Follow conventions already present in the repository.',
    '',
    '## Architecture',
    arch.summary || 'See PRD.md for structure.',
    components ? `\n${components}` : '',
    '',
    '## Constraints',
    list(overview.nonGoals) || '- Do not invent product scope beyond PRD non-goals.',
    '',
    '## Working rules',
    '- Read `PRD.md` for REQ-### requirements.',
    '- Execute work from `tasks.md` in order unless the user specifies otherwise.',
    '- Prefer small, verified diffs; cite REQ-IDs in commits.',
    '- Do not invent scope beyond Approved / In Dev requirements.',
    ''
  ];

  return enforceTokenBudget(parts.filter((p) => p !== '').join('\n').replace(/\n{3,}/g, '\n\n'));
}

/**
 * @param {object} workspace
 */
export function buildClaudeMd(workspace) {
  const title = workspace?.title || 'Untitled Spec';
  return [
    `# CLAUDE.md — ${title}`,
    '',
    'This repository was exported from Specifys.AI Workspace v2.',
    '',
    '## Start here',
    '1. Read `AGENTS.md` for always-on rules, stack, and constraints.',
    '2. Read `PRD.md` for product context and REQ-### requirements.',
    '3. Execute work from `tasks.md` in order, verifying each task before moving on.',
    '',
    '## Commands',
    '- Use existing package scripts when present (`npm test`, `npm run build`, etc.).',
    '- Prefer the tech stack declared in `AGENTS.md` / `PRD.md`.',
    ''
  ].join('\n');
}

/**
 * @param {object} workspace
 */
export function buildPrdMd(workspace) {
  const title = workspace?.title || 'Untitled Spec';
  const overview = workspace?.overview || {};
  const requirements = Array.isArray(workspace?.requirements) ? workspace.requirements : [];
  const lines = [`# PRD — ${title}`, '', '## Overview'];

  if (overview.ideaSummary) lines.push(overview.ideaSummary);
  if (overview.valueProposition) {
    lines.push('', '### Value proposition', overview.valueProposition);
  }
  if (Array.isArray(overview.nonGoals) && overview.nonGoals.length) {
    lines.push('', '## Non-goals', list(overview.nonGoals));
  }

  lines.push('', '## Requirements');
  if (!requirements.length) {
    lines.push('_No requirements yet._');
  } else {
    for (const req of requirements) {
      lines.push('');
      lines.push(`### ${req.id} — ${req.title}`);
      lines.push(`- Status: ${normalizeReqStatus(req.status)}`);
      if (req.priority) lines.push(`- Priority: ${req.priority}`);
      if (req.description) lines.push(req.description);
      if (Array.isArray(req.acceptanceCriteria) && req.acceptanceCriteria.length) {
        lines.push('', '**Acceptance criteria**', list(req.acceptanceCriteria));
      }
    }
  }

  const technical = workspace?.technical || {};
  const stack = [
    technical.frontend && `- Frontend: ${technical.frontend}`,
    technical.backend && `- Backend: ${technical.backend}`,
    technical.database && `- Database: ${technical.database}`,
    technical.hosting && `- Hosting: ${technical.hosting}`
  ].filter(Boolean);
  if (stack.length) {
    lines.push('', '## Tech stack', ...stack);
  }

  lines.push('');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * @param {object} workspace
 */
export function buildTasksMd(workspace) {
  const title = workspace?.title || 'Untitled Spec';
  const tasks = Array.isArray(workspace?.tasks) ? workspace.tasks : [];
  const lines = [
    `# Tasks — ${title}`,
    '',
    'Ordered development checklist from Workspace v2.',
    ''
  ];

  for (const task of tasks) {
    const reqLinks = (task.requirementIds || (task.requirementId ? [task.requirementId] : [])).join(
      ', '
    ) || '_n/a_';
    const checked = task.status === 'done' ? 'x' : ' ';
    lines.push(`## ${task.id} — ${task.title}`);
    lines.push('');
    lines.push(`- [${checked}] ${task.description || task.title}`);
    lines.push(`- Status: ${task.status}`);
    lines.push(`- Requirements: ${reqLinks}`);
    lines.push('');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Full Agent Pack file map from live Workspace v2 state.
 * @param {object} workspace
 * @returns {{ files: Record<string,string>, agentsTokens: number, budget: number }}
 */
export function exportAgentPack(workspace) {
  const agents = buildAgentsMd(workspace);
  const agentsTokens = estimateTokens(agents);
  if (agentsTokens > AGENTS_MD_TOKEN_BUDGET) {
    throw new Error(`AGENTS.md exceeds token budget (${agentsTokens} > ${AGENTS_MD_TOKEN_BUDGET})`);
  }

  const files = {
    'AGENTS.md': agents,
    'CLAUDE.md': buildClaudeMd(workspace),
    'PRD.md': buildPrdMd(workspace),
    'tasks.md': buildTasksMd(workspace),
    '.cursor/rules/specifys.mdc': buildCursorRulesMdc(workspace)
  };

  return {
    files,
    agentsTokens,
    budget: AGENTS_MD_TOKEN_BUDGET
  };
}

/**
 * Self-contained prompt for one task (export / copy).
 * @param {object} workspace
 * @param {object|string} taskOrId
 */
export function buildTaskPrompt(workspace, taskOrId) {
  const tasks = Array.isArray(workspace?.tasks) ? workspace.tasks : [];
  let task =
    typeof taskOrId === 'object' && taskOrId
      ? taskOrId
      : tasks.find((t) => t.id === taskOrId) || null;
  if (!task) {
    task = {
      id: 'TASK-CUSTOM',
      title: String(taskOrId || 'Custom task'),
      description: String(taskOrId || ''),
      requirementIds: [],
      status: 'todo'
    };
  }

  const reqIds = task.requirementIds || (task.requirementId ? [task.requirementId] : []);
  const linked = (workspace?.requirements || []).filter((r) => reqIds.includes(r.id));
  const lines = [
    `# Coding task: ${task.id} — ${task.title}`,
    '',
    `Project: ${workspace?.title || 'Spec'}`,
    '',
    '## Task',
    task.description || task.title,
    '',
    '## Linked requirements',
    linked.length
      ? linked
          .map((r) => `- ${r.id} [${normalizeReqStatus(r.status)}] ${r.title}`)
          .join('\n')
      : '- None linked',
    '',
    '## Pack references',
    '- AGENTS.md — always-on rules',
    '- PRD.md — product requirements',
    '- tasks.md — ordered checklist',
    ''
  ];
  return lines.join('\n');
}
