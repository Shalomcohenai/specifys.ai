/**
 * Greenfield Agent Pack exporter for Workspace v2.
 * Produces .cursor/rules/specifys.mdc, CLAUDE.md, AGENTS.md (≤1800 tokens),
 * PRD.md, and tasks.md from live workspace state.
 */

import { AGENTS_MD_TOKEN_BUDGET } from './constants.js?v=20261228a';
import { buildCursorRulesMdc } from './connect-ide.js?v=20261228a';
import { normalizeReqStatus } from './mission-control.js?v=20261228a';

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

/**
 * Coerce a value to a trimmed display string; never emit "undefined"/"null".
 * @param {unknown} value
 * @param {string} [fallback]
 * @returns {string}
 */
function safeText(value, fallback = '') {
  if (value == null) return fallback;
  if (typeof value === 'object') {
    const nested =
      value.name || value.label || value.title || value.id || value.text || value.description;
    if (nested != null && typeof nested !== 'object') return safeText(nested, fallback);
    return fallback;
  }
  const s = String(value).trim();
  if (!s || s === 'undefined' || s === 'null') return fallback;
  return s;
}

function list(items, bullet = '-') {
  if (!Array.isArray(items) || !items.length) return '';
  return items
    .map((i) => safeText(i))
    .filter(Boolean)
    .map((i) => `${bullet} ${i}`)
    .join('\n');
}

/**
 * @param {object} workspace
 * @returns {string}
 */
function formatRequirementsSection(workspace) {
  const requirements = Array.isArray(workspace?.requirements) ? workspace.requirements : [];
  if (!requirements.length) return '';
  const lines = requirements
    .map((r) => {
      const id = safeText(r?.id);
      const title = safeText(r?.title || r?.name);
      if (!id && !title) return '';
      const label = [id, title].filter(Boolean).join(' — ');
      return `- ${label}`;
    })
    .filter(Boolean);
  return lines.length ? lines.join('\n') : '';
}

/**
 * @param {object} workspace
 * @returns {string}
 */
function formatScreensSection(workspace) {
  const screens = Array.isArray(workspace?.screens) ? workspace.screens : [];
  if (!screens.length) return '';
  const lines = screens
    .map((s) => {
      const id = safeText(s?.id);
      const name = safeText(s?.name || s?.title || s?.label);
      const purpose = safeText(s?.purpose || s?.description);
      if (!id && !name) return '';
      const label = [id, name].filter(Boolean).join(' · ');
      return purpose ? `- ${label}: ${purpose}` : `- ${label}`;
    })
    .filter(Boolean);
  return lines.length ? lines.join('\n') : '';
}

/**
 * Integrations from workspace.integrations plus external architecture components.
 * @param {object} workspace
 * @returns {string}
 */
function formatIntegrationsSection(workspace) {
  const seen = new Set();
  const lines = [];

  const push = (name, purpose) => {
    const n = safeText(name);
    if (!n) return;
    const key = n.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const p = safeText(purpose);
    lines.push(p ? `- ${n}: ${p}` : `- ${n}`);
  };

  for (const item of Array.isArray(workspace?.integrations) ? workspace.integrations : []) {
    push(item?.name || item?.label || item?.title, item?.purpose || item?.description);
  }

  for (const c of Array.isArray(workspace?.architecture?.components)
    ? workspace.architecture.components
    : []) {
    const layer = safeText(c?.layer || c?.type).toLowerCase();
    const role = safeText(c?.role || c?.description || c?.tech);
    if (
      layer === 'external' ||
      /external|integration|3rd|third/i.test(`${layer} ${role}`)
    ) {
      push(c?.name || c?.label || c?.title, role);
    }
  }

  return lines.length ? lines.join('\n') : '';
}

/**
 * @param {object} workspace
 * @returns {string}
 */
export function buildAgentsMd(workspace) {
  const title = safeText(workspace?.title, 'Untitled Spec');
  const overview = workspace?.overview || {};
  const technical = workspace?.technical || {};
  const arch = workspace?.architecture || {};
  const stack = [
    safeText(technical.frontend) && `- Frontend: ${safeText(technical.frontend)}`,
    safeText(technical.backend) && `- Backend: ${safeText(technical.backend)}`,
    safeText(technical.database) && `- Database: ${safeText(technical.database)}`,
    safeText(technical.hosting) && `- Hosting: ${safeText(technical.hosting)}`
  ].filter(Boolean);

  const components = Array.isArray(arch.components)
    ? arch.components
        .map((c) => {
          const name = safeText(c?.name || c?.label || c?.title);
          const role = safeText(c?.role || c?.description || c?.type);
          if (!name) return '';
          return role ? `- ${name}: ${role}` : `- ${name}`;
        })
        .filter(Boolean)
        .join('\n')
    : '';

  const requirementsBlock = formatRequirementsSection(workspace);
  const screensBlock = formatScreensSection(workspace);
  const integrationsBlock = formatIntegrationsSection(workspace);

  // Screens / requirements / integrations sit early — truncation cuts from the end.
  const parts = [
    `# AGENTS.md — ${title}`,
    '',
    '> Always-on project rules for coding agents. Keep this file short and authoritative.',
    '',
    '## Project',
    safeText(overview.ideaSummary, title),
    safeText(overview.valueProposition)
      ? `\n**Value proposition:** ${safeText(overview.valueProposition)}`
      : '',
    '',
    '## Tech stack',
    stack.length ? stack.join('\n') : '- Follow conventions already present in the repository.',
    '',
    requirementsBlock ? '## Requirements' : '',
    requirementsBlock || '',
    requirementsBlock ? '' : '',
    screensBlock ? '## Screens / UI' : '',
    screensBlock || '',
    screensBlock ? '' : '',
    '## Architecture',
    safeText(arch.summary, 'See PRD.md for structure.'),
    components ? `\n${components}` : '',
    '',
    integrationsBlock ? '## Integrations' : '',
    integrationsBlock || '',
    integrationsBlock ? '' : '',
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
  const title = safeText(workspace?.title, 'Untitled Spec');
  const overview = workspace?.overview || {};
  const requirements = Array.isArray(workspace?.requirements) ? workspace.requirements : [];
  const lines = [`# PRD — ${title}`, '', '## Overview'];

  if (safeText(overview.ideaSummary)) lines.push(safeText(overview.ideaSummary));
  if (safeText(overview.valueProposition)) {
    lines.push('', '### Value proposition', safeText(overview.valueProposition));
  }
  if (Array.isArray(overview.nonGoals) && overview.nonGoals.length) {
    lines.push('', '## Non-goals', list(overview.nonGoals));
  }

  lines.push('', '## Requirements');
  if (!requirements.length) {
    lines.push('_No requirements yet._');
  } else {
    for (const req of requirements) {
      const id = safeText(req?.id, 'REQ');
      const reqTitle = safeText(req?.title, 'Untitled requirement');
      lines.push('');
      lines.push(`### ${id} — ${reqTitle}`);
      lines.push(`- Status: ${normalizeReqStatus(req.status)}`);
      if (safeText(req.priority)) lines.push(`- Priority: ${safeText(req.priority)}`);
      if (safeText(req.description)) lines.push(safeText(req.description));
      if (Array.isArray(req.acceptanceCriteria) && req.acceptanceCriteria.length) {
        lines.push('', '**Acceptance criteria**', list(req.acceptanceCriteria));
      }
    }
  }

  const technical = workspace?.technical || {};
  const stack = [
    safeText(technical.frontend) && `- Frontend: ${safeText(technical.frontend)}`,
    safeText(technical.backend) && `- Backend: ${safeText(technical.backend)}`,
    safeText(technical.database) && `- Database: ${safeText(technical.database)}`,
    safeText(technical.hosting) && `- Hosting: ${safeText(technical.hosting)}`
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
  const title = safeText(workspace?.title, 'Untitled Spec');
  const tasks = Array.isArray(workspace?.tasks) ? workspace.tasks : [];
  const lines = [
    `# Tasks — ${title}`,
    '',
    'Ordered development checklist from Workspace v2.',
    ''
  ];

  for (const task of tasks) {
    const reqLinks =
      (task.requirementIds || (task.requirementId ? [task.requirementId] : []))
        .map((id) => safeText(id))
        .filter(Boolean)
        .join(', ') || '_n/a_';
    const checked = task.status === 'done' ? 'x' : ' ';
    const taskId = safeText(task?.id, 'TASK');
    const taskTitle = safeText(task?.title, 'Untitled task');
    lines.push(`## ${taskId} — ${taskTitle}`);
    lines.push('');
    lines.push(`- [${checked}] ${safeText(task.description, taskTitle)}`);
    lines.push(`- Status: ${safeText(task.status, 'todo')}`);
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
      title: safeText(taskOrId, 'Custom task'),
      description: safeText(taskOrId),
      requirementIds: [],
      status: 'todo'
    };
  }

  const reqIds = task.requirementIds || (task.requirementId ? [task.requirementId] : []);
  const linked = (workspace?.requirements || []).filter((r) => reqIds.includes(r.id));
  const taskId = safeText(task.id, 'TASK');
  const taskTitle = safeText(task.title, 'Untitled task');
  const lines = [
    `# Coding task: ${taskId} — ${taskTitle}`,
    '',
    `Project: ${safeText(workspace?.title, 'Spec')}`,
    '',
    '## Task',
    safeText(task.description, taskTitle),
    '',
    '## Linked requirements',
    linked.length
      ? linked
          .map((r) => {
            const id = safeText(r.id, 'REQ');
            const title = safeText(r.title, 'Untitled requirement');
            return `- ${id} [${normalizeReqStatus(r.status)}] ${title}`;
          })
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
