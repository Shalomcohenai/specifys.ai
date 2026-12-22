/**
 * Agent Pack Exporter — pure, zero-dependency module.
 * Converts a Specifys.ai workspace (live or legacy) into a coding-agent-ready bundle:
 * AGENTS.md, CLAUDE.md, PRD.md, tasks.md (+ ZIP / per-task prompts).
 *
 * No runtime deps. Includes a stored-ZIP builder with CRC32.
 */

export const AGENTS_MD_TOKEN_BUDGET = 1800;
export const AGENT_PACK_FILES = Object.freeze(['AGENTS.md', 'CLAUDE.md', 'PRD.md', 'tasks.md']);

/**
 * Deterministic token estimator (chars/4, ceiling).
 * Used to enforce the AGENTS.md ≤ 1,800 token budget.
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
 * Parse a workspace section that may be a JSON string (legacy) or an object (live).
 * @param {unknown} value
 * @returns {object|null}
 */
export function parseSection(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      return null;
    } catch {
      return null;
    }
  }
  return null;
}

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function listLines(items, bullet = '-') {
  if (!Array.isArray(items) || !items.length) return '';
  return items
    .map((item) => asText(item))
    .filter(Boolean)
    .map((item) => `${bullet} ${item}`)
    .join('\n');
}

function padReqId(n) {
  return `REQ-${String(n).padStart(3, '0')}`;
}

/**
 * Normalize overview / technical sections from a live or legacy spec.
 * @param {object} spec
 */
export function normalizeWorkspace(spec) {
  const raw = spec && typeof spec === 'object' ? spec : {};
  const overviewRoot = parseSection(raw.overview) || {};
  const overview = overviewRoot.overview && typeof overviewRoot.overview === 'object'
    ? overviewRoot.overview
    : overviewRoot;
  const technicalRoot = parseSection(raw.technical) || {};
  const technical = technicalRoot.technical && typeof technicalRoot.technical === 'object'
    ? technicalRoot.technical
    : technicalRoot;
  const designRoot = parseSection(raw.design) || {};
  const design = designRoot.design && typeof designRoot.design === 'object'
    ? designRoot.design
    : designRoot;
  const marketRoot = parseSection(raw.market) || {};
  const market = marketRoot.market && typeof marketRoot.market === 'object'
    ? marketRoot.market
    : marketRoot;

  const title =
    asText(raw.title) ||
    asText(overview.shortTitle) ||
    asText(overview.ideaSummary)?.slice(0, 80) ||
    'Untitled Spec';

  return {
    id: asText(raw.id) || null,
    title,
    overview,
    technical,
    design,
    market,
    architecture: typeof raw.architecture === 'string' ? raw.architecture : asText(raw.architecture),
    prompts: raw.prompts && typeof raw.prompts === 'object' ? raw.prompts : null,
    raw
  };
}

/**
 * Prefer living workspace requirements on the spec; otherwise derive from overview
 * epics/stories or core features.
 * @param {ReturnType<typeof normalizeWorkspace>} workspace
 * @returns {Array<{id:string,title:string,description:string,acceptanceCriteria:string[],epic:string|null}>}
 */
export function extractRequirements(workspace) {
  const raw = workspace?.raw || {};
  if (Array.isArray(raw.requirements) && raw.requirements.length) {
    return raw.requirements.map((req, index) => {
      const acceptanceCriteria = Array.isArray(req?.acceptanceCriteria)
        ? req.acceptanceCriteria.map(asText).filter(Boolean)
        : Array.isArray(req?.acceptance_criteria)
          ? req.acceptance_criteria.map(asText).filter(Boolean)
          : [];
      return {
        id: asText(req?.id) || padReqId(index + 1),
        title: asText(req?.title) || `Requirement ${index + 1}`,
        description: asText(req?.description) || asText(req?.title) || `Requirement ${index + 1}`,
        acceptanceCriteria,
        epic: asText(req?.epic) || null
      };
    });
  }

  const overview = workspace.overview || {};
  const requirements = [];
  let n = 1;

  if (Array.isArray(overview.epics)) {
    for (const epic of overview.epics) {
      const epicName = asText(epic?.name) || null;
      const stories = Array.isArray(epic?.stories) ? epic.stories : [];
      for (const story of stories) {
        const title = asText(story?.title) || `Requirement ${n}`;
        const description = asText(story?.description) || title;
        const acceptanceCriteria = Array.isArray(story?.acceptanceCriteria)
          ? story.acceptanceCriteria.map(asText).filter(Boolean)
          : [];
        requirements.push({
          id: padReqId(n++),
          title,
          description,
          acceptanceCriteria,
          epic: epicName
        });
      }
    }
  }

  if (!requirements.length && Array.isArray(overview.coreFeaturesOverview)) {
    for (const feature of overview.coreFeaturesOverview) {
      const title = asText(feature);
      if (!title) continue;
      requirements.push({
        id: padReqId(n++),
        title,
        description: title,
        acceptanceCriteria: [`Feature is implemented and verified: ${title}`],
        epic: 'Core Features'
      });
    }
  }

  return requirements;
}

/**
 * Prefer living workspace tasks on the spec; otherwise derive from requirements / screens.
 * @param {ReturnType<typeof normalizeWorkspace>} workspace
 * @param {ReturnType<typeof extractRequirements>} [requirements]
 */
export function extractTasks(workspace, requirements) {
  const raw = workspace?.raw || {};
  if (Array.isArray(raw.tasks) && raw.tasks.length) {
    return raw.tasks.map((task, index) => {
      const requirementIds = Array.isArray(task?.requirementIds)
        ? task.requirementIds.map(asText).filter(Boolean)
        : Array.isArray(task?.linked_requirements)
          ? task.linked_requirements.map(asText).filter(Boolean)
          : asText(task?.requirementId)
            ? [asText(task.requirementId)]
            : [];
      const acceptanceCriteria = Array.isArray(task?.acceptanceCriteria)
        ? task.acceptanceCriteria.map(asText).filter(Boolean)
        : [];
      return {
        id: asText(task?.id) || `TASK-${String(index + 1).padStart(3, '0')}`,
        title: asText(task?.title) || `Task ${index + 1}`,
        description: asText(task?.description) || '',
        requirementIds,
        acceptanceCriteria,
        verificationCriteria: acceptanceCriteria.length
          ? acceptanceCriteria.slice()
          : [`Verify ${asText(task?.id) || `TASK-${String(index + 1).padStart(3, '0')}`}`],
        order: index + 1,
        agentPrompt: asText(task?.agent_prompt || task?.agentPrompt) || null
      };
    });
  }

  const reqs = requirements || extractRequirements(workspace);
  const overview = workspace.overview || {};
  const tasks = [];

  if (reqs.length) {
    reqs.forEach((req, index) => {
      tasks.push({
        id: `TASK-${String(index + 1).padStart(3, '0')}`,
        title: req.title,
        description: req.description,
        requirementIds: [req.id],
        acceptanceCriteria: req.acceptanceCriteria.slice(),
        verificationCriteria: req.acceptanceCriteria.length
          ? req.acceptanceCriteria.slice()
          : [`Verify ${req.id}: ${req.title}`],
        order: index + 1
      });
    });
    return tasks;
  }

  const screens = overview.screenDescriptions?.screens;
  if (Array.isArray(screens) && screens.length) {
    screens.forEach((screen, index) => {
      const name = asText(screen?.name) || `Screen ${index + 1}`;
      const description = asText(screen?.description) || `Implement ${name}`;
      tasks.push({
        id: `TASK-${String(index + 1).padStart(3, '0')}`,
        title: `Build ${name}`,
        description,
        requirementIds: [],
        acceptanceCriteria: [
          `${name} matches the described layout and components`,
          asText(screen?.emptyState) ? `Empty state: ${asText(screen.emptyState)}` : null,
          asText(screen?.errorState) ? `Error state: ${asText(screen.errorState)}` : null
        ].filter(Boolean),
        verificationCriteria: [`Manually verify ${name} against the PRD screen description`],
        order: index + 1
      });
    });
  }

  if (!tasks.length) {
    tasks.push({
      id: 'TASK-001',
      title: 'Bootstrap project from PRD',
      description: `Scaffold and implement the core product described in PRD.md for ${workspace.title}.`,
      requirementIds: [],
      acceptanceCriteria: ['Project runs locally', 'Core happy path works end-to-end'],
      verificationCriteria: ['Run the app and walk the primary user journey'],
      order: 1
    });
  }

  return tasks;
}

function techStackLines(technical) {
  const stack = technical?.techStack;
  if (!stack || typeof stack !== 'object') return [];
  const keys = ['frontend', 'backend', 'database', 'storage', 'authentication'];
  return keys
    .filter((k) => asText(stack[k]))
    .map((k) => `- **${k[0].toUpperCase()}${k.slice(1)}:** ${asText(stack[k])}`);
}

function architectureMap(workspace) {
  const lines = [];
  const screens = workspace.overview?.screenDescriptions?.screens;
  if (Array.isArray(screens) && screens.length) {
    lines.push('### Screens');
    for (const s of screens.slice(0, 12)) {
      const name = asText(s?.name);
      if (name) lines.push(`- ${name}`);
    }
  }
  const apiList =
    (workspace.technical?.apiDesign && workspace.technical.apiDesign.endpoints) ||
    workspace.technical?.apiEndpoints;
  if (Array.isArray(apiList) && apiList.length) {
    lines.push('### Key API endpoints');
    for (const ep of apiList.slice(0, 10)) {
      const method = asText(ep?.method) || 'GET';
      const path = asText(ep?.path) || asText(ep?.url);
      if (path) lines.push(`- \`${method} ${path}\``);
    }
  }
  const tables =
    workspace.technical?.databaseSchema?.tables ||
    workspace.technical?.databaseSchema?.tablesSupplement;
  if (Array.isArray(tables) && tables.length) {
    lines.push('### Data model');
    for (const t of tables.slice(0, 10)) {
      const name = asText(t?.name);
      if (name) lines.push(`- ${name}`);
    }
  }
  return lines.join('\n');
}

function constraintLines(workspace) {
  const lines = [];
  const nonGoals = workspace.overview?.nonGoals;
  if (Array.isArray(nonGoals) && nonGoals.length) {
    for (const g of nonGoals.slice(0, 8)) {
      const t = asText(g);
      if (t) lines.push(`- Non-goal: ${t}`);
    }
  }
  lines.push('- Prefer the tech stack and API contracts in this pack over inventing alternatives.');
  lines.push('- Keep changes scoped to the active task; do not rewrite unrelated modules.');
  lines.push('- Treat PRD.md requirements (REQ-###) as the source of truth for acceptance.');
  return lines.join('\n');
}

/**
 * Truncate markdown to fit a token budget while keeping a closing note.
 * @param {string} content
 * @param {number} budget
 * @returns {string}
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

  // Hard char clamp if whitespace trim still overshot
  const hardChars = Math.max(0, budget * 4 - note.length);
  return `${text.slice(0, hardChars).trimEnd()}${note}`;
}

/**
 * Build AGENTS.md — always-on project rules, stack, constraints, architecture map.
 * Strictly budgeted ≤ AGENTS_MD_TOKEN_BUDGET tokens.
 * @param {object} spec
 * @returns {string}
 */
export function buildAgentsMd(spec) {
  const workspace = normalizeWorkspace(spec);
  const stack = techStackLines(workspace.technical);
  const summary = asText(workspace.overview?.ideaSummary) || asText(workspace.overview?.problemStatement) || workspace.title;
  const value = asText(workspace.overview?.valueProposition);

  const parts = [
    `# AGENTS.md — ${workspace.title}`,
    '',
    '> Always-on project rules for coding agents. Keep this file short and authoritative.',
    '',
    '## Project',
    summary,
    value ? `\n**Value proposition:** ${value}` : '',
    '',
    '## Tech stack',
    stack.length ? stack.join('\n') : '- Follow conventions already present in the repository.',
    '',
    '## Constraints',
    constraintLines(workspace),
    '',
    '## Architecture map',
    architectureMap(workspace) || '- See PRD.md and tasks.md for structure.',
    '',
    '## Working rules',
    '- Read `PRD.md` for requirements (REQ-###) and personas.',
    '- Execute work from `tasks.md` in order unless the user specifies otherwise.',
    '- Prefer small, verified diffs; include acceptance checks from the active task.',
    '- Do not invent product scope beyond PRD non-goals and requirements.',
    ''
  ];

  return enforceTokenBudget(parts.filter((p) => p !== '').join('\n').replace(/\n{3,}/g, '\n\n'), AGENTS_MD_TOKEN_BUDGET);
}

/**
 * Claude Code entry point referencing the pack files.
 * @param {object} spec
 * @returns {string}
 */
export function buildClaudeMd(spec) {
  const workspace = normalizeWorkspace(spec);
  return [
    `# CLAUDE.md — ${workspace.title}`,
    '',
    'This repository was exported from Specifys.ai as an agent-ready pack.',
    '',
    '## Start here',
    '1. Read `AGENTS.md` for always-on rules, stack, and constraints.',
    '2. Read `PRD.md` for product context, personas, and REQ-### requirements.',
    '3. Execute work from `tasks.md` in order, verifying each task before moving on.',
    '',
    '## Commands',
    '- Use the project\'s existing package scripts when present (`npm test`, `npm run build`, etc.).',
    '- Prefer the tech stack declared in `AGENTS.md` / `PRD.md`.',
    '',
    '## Task prompts',
    'Each item in `tasks.md` can be turned into a self-contained coding-agent prompt',
    'via `buildTaskPrompt(spec, task)` from the Specifys agent-pack exporter.',
    ''
  ].join('\n');
}

/**
 * Structured PRD with personas/stories and REQ-### requirements.
 * @param {object} spec
 * @returns {string}
 */
export function buildPrdMd(spec) {
  const workspace = normalizeWorkspace(spec);
  const overview = workspace.overview || {};
  const requirements = extractRequirements(workspace);
  const lines = [];

  lines.push(`# PRD — ${workspace.title}`);
  lines.push('');
  lines.push('## Overview');
  if (asText(overview.ideaSummary)) lines.push(asText(overview.ideaSummary));
  if (asText(overview.problemStatement)) {
    lines.push('');
    lines.push('### Problem');
    lines.push(asText(overview.problemStatement));
  }
  if (asText(overview.valueProposition)) {
    lines.push('');
    lines.push('### Value proposition');
    lines.push(asText(overview.valueProposition));
  }
  if (overview.targetAudience && typeof overview.targetAudience === 'object') {
    lines.push('');
    lines.push('### Target audience');
    const ta = overview.targetAudience;
    if (asText(ta.ageRange)) lines.push(`- Age range: ${asText(ta.ageRange)}`);
    if (asText(ta.sector)) lines.push(`- Sector: ${asText(ta.sector)}`);
    if (Array.isArray(ta.interests) && ta.interests.length) {
      lines.push(`- Interests: ${ta.interests.map(asText).filter(Boolean).join(', ')}`);
    }
    if (Array.isArray(ta.needs) && ta.needs.length) {
      lines.push(`- Needs: ${ta.needs.map(asText).filter(Boolean).join(', ')}`);
    }
  }

  lines.push('');
  lines.push('## Personas & user stories');
  if (Array.isArray(overview.personas) && overview.personas.length) {
    for (const persona of overview.personas) {
      const name = asText(persona?.name) || 'Persona';
      const role = asText(persona?.role);
      lines.push('');
      lines.push(`### ${name}${role ? ` — ${role}` : ''}`);
      if (asText(persona?.jtbd)) lines.push(`- JTBD: ${asText(persona.jtbd)}`);
      const goals = listLines(persona?.goals);
      if (goals) {
        lines.push('- Goals:');
        lines.push(goals.replace(/^- /gm, '  - '));
      }
      const pains = listLines(persona?.pains);
      if (pains) {
        lines.push('- Pains:');
        lines.push(pains.replace(/^- /gm, '  - '));
      }
    }
  } else {
    lines.push('');
    lines.push('_No structured personas in this workspace; derive users from the overview._');
  }

  if (Array.isArray(overview.epics) && overview.epics.length) {
    lines.push('');
    lines.push('### Epics');
    for (const epic of overview.epics) {
      lines.push(`- **${asText(epic?.name) || 'Epic'}:** ${asText(epic?.description)}`);
    }
  }

  lines.push('');
  lines.push('## Requirements');
  if (!requirements.length) {
    lines.push('_No extractable requirements; use the overview and tasks.md as guidance._');
  } else {
    for (const req of requirements) {
      lines.push('');
      lines.push(`### ${req.id} — ${req.title}`);
      if (req.epic) lines.push(`- Epic: ${req.epic}`);
      lines.push(req.description);
      if (req.acceptanceCriteria.length) {
        lines.push('');
        lines.push('**Acceptance criteria**');
        lines.push(listLines(req.acceptanceCriteria));
      }
    }
  }

  const stack = techStackLines(workspace.technical);
  if (stack.length) {
    lines.push('');
    lines.push('## Tech stack');
    lines.push(stack.join('\n'));
  }

  if (Array.isArray(overview.nonGoals) && overview.nonGoals.length) {
    lines.push('');
    lines.push('## Non-goals');
    lines.push(listLines(overview.nonGoals));
  }

  lines.push('');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Ordered task checklist with REQ links and verification criteria.
 * @param {object} spec
 * @returns {string}
 */
export function buildTasksMd(spec) {
  const workspace = normalizeWorkspace(spec);
  const requirements = extractRequirements(workspace);
  const tasks = extractTasks(workspace, requirements);
  const lines = [
    `# Tasks — ${workspace.title}`,
    '',
    'Ordered development checklist. Complete and verify each task before starting the next.',
    ''
  ];

  for (const task of tasks) {
    const reqLinks = (task.requirementIds || []).join(', ') || '_n/a_';
    lines.push(`## ${task.id} — ${task.title}`);
    lines.push('');
    lines.push(`- [ ] ${task.description}`);
    lines.push(`- Requirements: ${reqLinks}`);
    if (task.acceptanceCriteria?.length) {
      lines.push('- Acceptance:');
      for (const ac of task.acceptanceCriteria) lines.push(`  - ${ac}`);
    }
    if (task.verificationCriteria?.length) {
      lines.push('- Verification:');
      for (const vc of task.verificationCriteria) lines.push(`  - ${vc}`);
    }
    lines.push('');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Full file map for the agent pack.
 * @param {object} spec
 * @returns {{'AGENTS.md':string,'CLAUDE.md':string,'PRD.md':string,'tasks.md':string}}
 */
export function buildFileMap(spec) {
  return {
    'AGENTS.md': buildAgentsMd(spec),
    'CLAUDE.md': buildClaudeMd(spec),
    'PRD.md': buildPrdMd(spec),
    'tasks.md': buildTasksMd(spec)
  };
}

/**
 * Self-contained, copy-ready prompt for Cursor / Claude Code / Codex for one task.
 * @param {object} spec
 * @param {object|string} task — task object from extractTasks, task id string, or freeform title
 * @returns {string}
 */
export function buildTaskPrompt(spec, task) {
  const workspace = normalizeWorkspace(spec);
  const requirements = extractRequirements(workspace);
  const tasks = extractTasks(workspace, requirements);
  let resolved = null;

  if (task && typeof task === 'object') {
    resolved = task;
    if (!resolved.requirementIds && resolved.id) {
      const match = tasks.find((t) => t.id === resolved.id);
      if (match) resolved = { ...match, ...resolved };
    }
  } else if (typeof task === 'string') {
    resolved =
      tasks.find((t) => t.id === task) ||
      tasks.find((t) => t.title.toLowerCase() === task.toLowerCase()) ||
      null;
    if (!resolved) {
      resolved = {
        id: 'TASK-CUSTOM',
        title: task,
        description: task,
        requirementIds: [],
        acceptanceCriteria: [],
        verificationCriteria: [`Verify: ${task}`]
      };
    }
  }

  if (!resolved) {
    resolved = tasks[0] || {
      id: 'TASK-001',
      title: 'Implement next slice',
      description: 'Implement the next highest-priority slice from PRD.md.',
      requirementIds: [],
      acceptanceCriteria: [],
      verificationCriteria: []
    };
  }

  const linkedReqs = requirements.filter((r) => (resolved.requirementIds || []).includes(r.id));
  const stack = techStackLines(workspace.technical);
  const summary = asText(workspace.overview?.ideaSummary) || workspace.title;

  const lines = [
    `# Coding task: ${resolved.id} — ${resolved.title}`,
    '',
    'You are implementing one scoped task from a Specifys.ai agent pack.',
    'Stay within the task. Prefer small, verified changes.',
    '',
    '## Project context',
    summary,
    '',
    '## Constraints',
    constraintLines(workspace),
    stack.length ? `\n## Tech stack\n${stack.join('\n')}` : '',
    '',
    '## Task',
    asText(resolved.description) || resolved.title,
    '',
    '## Linked requirements',
    linkedReqs.length
      ? linkedReqs
          .map((r) => {
            const ac = r.acceptanceCriteria.length
              ? `\n  Acceptance:\n${r.acceptanceCriteria.map((c) => `  - ${c}`).join('\n')}`
              : '';
            return `- ${r.id} — ${r.title}: ${r.description}${ac}`;
          })
          .join('\n')
      : '- None explicitly linked; use PRD.md for product context.',
    '',
    '## Acceptance criteria',
    listLines(resolved.acceptanceCriteria) || '- Match the task description and linked REQ acceptance criteria.',
    '',
    '## Verification',
    listLines(resolved.verificationCriteria) || '- Manually verify the happy path for this task.',
    '',
    '## Pack references',
    '- AGENTS.md — always-on rules',
    '- PRD.md — product requirements',
    '- tasks.md — ordered checklist',
    '',
    'When done, summarize what changed and how you verified it.',
    ''
  ];

  return lines.filter((p) => p !== '').join('\n').replace(/\n{3,}/g, '\n\n');
}

/* ─── Stored ZIP (method 0) with CRC32 — zero runtime dependencies ───────── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * @param {Uint8Array} bytes
 * @returns {number} unsigned CRC32
 */
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(n) {
  const b = new Uint8Array(2);
  b[0] = n & 0xff;
  b[1] = (n >>> 8) & 0xff;
  return b;
}

function u32(n) {
  const b = new Uint8Array(4);
  b[0] = n & 0xff;
  b[1] = (n >>> 8) & 0xff;
  b[2] = (n >>> 16) & 0xff;
  b[3] = (n >>> 24) & 0xff;
  return b;
}

function concatBytes(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function encodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  // Node / older environments
  const buf = typeof Buffer !== 'undefined' ? Buffer.from(String(str), 'utf8') : null;
  if (buf) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const s = String(str);
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    let code = s.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return Uint8Array.from(bytes);
}

/**
 * Build a stored (uncompressed) ZIP as Uint8Array.
 * @param {Record<string, string>|Array<{name:string,content:string}>} files
 * @returns {Uint8Array}
 */
export function buildZipUint8Array(files) {
  const entries = Array.isArray(files)
    ? files.map((f) => ({ name: String(f.name), content: String(f.content ?? '') }))
    : Object.entries(files || {}).map(([name, content]) => ({
        name: String(name),
        content: String(content ?? '')
      }));

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const dataBytes = encodeUtf8(entry.content);
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = concatBytes([
      u32(0x04034b50),
      u16(20),
      u16(0x0800), // UTF-8 flag
      u16(0), // stored
      u16(0),
      u16(0),
      u32(checksum),
      u32(size),
      u32(size),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      dataBytes
    ]);

    const centralHeader = concatBytes([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(0),
      u16(0),
      u32(checksum),
      u32(size),
      u32(size),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBytes
    ]);

    localParts.push(localHeader);
    centralParts.push(centralHeader);
    offset += localHeader.length;
  }

  const centralDir = concatBytes(centralParts);
  const end = concatBytes([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0)
  ]);

  return concatBytes([...localParts, centralDir, end]);
}

/**
 * @param {Record<string, string>|Array<{name:string,content:string}>} files
 * @returns {Blob}
 */
export function buildZipBlob(files) {
  const bytes = buildZipUint8Array(files);
  if (typeof Blob !== 'undefined') {
    return new Blob([bytes], { type: 'application/zip' });
  }
  // Node tests: return a Blob-like shim with arrayBuffer()
  return {
    type: 'application/zip',
    size: bytes.length,
    async arrayBuffer() {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
    _bytes: bytes
  };
}

/**
 * Build the complete agent pack (files + zip bytes + token stats).
 * @param {object} spec
 */
export function exportAgentPack(spec) {
  const files = buildFileMap(spec);
  const agentsTokens = estimateTokens(files['AGENTS.md']);
  if (agentsTokens > AGENTS_MD_TOKEN_BUDGET) {
    throw new Error(`AGENTS.md exceeds token budget (${agentsTokens} > ${AGENTS_MD_TOKEN_BUDGET})`);
  }
  const zipBytes = buildZipUint8Array(files);
  const workspace = normalizeWorkspace(spec);
  const requirements = extractRequirements(workspace);
  const tasks = extractTasks(workspace, requirements);
  return {
    files,
    zipBytes,
    zipBlob: buildZipBlob(files),
    agentsTokens,
    tasks,
    requirements,
    title: workspace.title
  };
}

export default {
  AGENTS_MD_TOKEN_BUDGET,
  AGENT_PACK_FILES,
  estimateTokens,
  parseSection,
  normalizeWorkspace,
  extractRequirements,
  extractTasks,
  enforceTokenBudget,
  buildAgentsMd,
  buildClaudeMd,
  buildPrdMd,
  buildTasksMd,
  buildFileMap,
  buildTaskPrompt,
  crc32,
  buildZipUint8Array,
  buildZipBlob,
  exportAgentPack
};
