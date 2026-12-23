/**
 * Shared homepage demo data — Habitide control-plane sample + 6 real templates.
 * Template ids/titles match UNIFIED_TEMPLATE_META in assets/js/spec-v2/ui/handoff-map.js.
 * Numbers inside the hero/demo windows are illustrative and labeled DEMO DATA.
 */

/** @typedef {{ id: string, title: string, kind: 'spec-example' | 'workspace-template', shortTitle: string, blurb: string }} HomeTemplate */

/** Exact catalog from handoff-map UNIFIED_TEMPLATE_META (keep in sync). */
export const HOME_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'saas-crm',
    title: 'Pipeflow CRM',
    kind: 'spec-example',
    shortTitle: 'Pipeflow CRM',
    blurb: 'B2B pipeline Spec 2.0 with SCR-001–SCR-005 and REQ-linked wireframes.'
  }),
  Object.freeze({
    id: 'habit-tracker-mobile',
    title: 'Streakly',
    kind: 'spec-example',
    shortTitle: 'Streakly',
    blurb: 'Mobile habit product brief, screens, and acceptance-mapped wireframes.'
  }),
  Object.freeze({
    id: 'ai-support-agent',
    title: 'Aether Assist',
    kind: 'spec-example',
    shortTitle: 'Aether Assist',
    blurb: 'AI support agent Spec 2.0 with knowledge-base flows and escalation screens.'
  }),
  Object.freeze({
    id: 'saas-mvp',
    title: 'LaunchPad — B2B SaaS MVP',
    kind: 'workspace-template',
    shortTitle: 'LaunchPad',
    blurb: 'B2B SaaS MVP Control Plane — auth, billing, analytics, IDE-synced REQ/TASK state.'
  }),
  Object.freeze({
    id: 'mobile-app',
    title: 'Habitide — Habit & Health Companion',
    kind: 'workspace-template',
    shortTitle: 'Habitide',
    blurb: 'Habit & health companion Control Plane with offline-first requirements.'
  }),
  Object.freeze({
    id: 'ai-agent-tool',
    title: 'ReviewerMCP — AI Code-Review & MCP Agent Tool',
    kind: 'workspace-template',
    shortTitle: 'ReviewerMCP',
    blurb: 'AI code-review MCP agent tool with drift detection and task launcher.'
  })
]);

/** Habitide sample used by the hero App Development Control Plane (DEMO DATA). */
export const CONTROL_PLANE_SAMPLE = Object.freeze({
  projectTitle: 'Habitide',
  chromeTitle: 'Habitide — app in development',
  coverage: 86,
  lifecycle: Object.freeze([
    Object.freeze({ id: 'requirements', label: 'Requirements', status: 'done', detail: '12' }),
    Object.freeze({ id: 'screens', label: 'Screens', status: 'done', detail: '8' }),
    Object.freeze({ id: 'tasks', label: 'Tasks', status: 'active', detail: '14 / 21 done' }),
    Object.freeze({ id: 'drift', label: 'Drift & Proposals', status: 'alert', detail: '2' }),
    Object.freeze({ id: 'synced', label: 'Synced to IDE', status: 'done', detail: '' })
  ]),
  thread: Object.freeze({
    req: Object.freeze({ id: 'REQ-003', title: 'Offline habit logging' }),
    screen: Object.freeze({ id: 'SCR-002', title: 'Today view' }),
    task: Object.freeze({ id: 'TASK-003', title: 'Local-first sync queue', state: 'In progress' })
  }),
  drift: Object.freeze({
    chip: 'Drift detected',
    summary: 'SCR-002 changed in code, REQ-003 not updated',
    proposal: Object.freeze({
      id: '#2',
      title: 'Update REQ-003 to include sync-conflict state',
      impact: Object.freeze(['1 screen', '2 tasks'])
    })
  }),
  agentPrompt: Object.freeze([
    'Implement TASK-003 against SCR-002',
    'Honor REQ-003 offline habit logging',
    'Write progress back via Remote MCP'
  ]),
  ideTargets: Object.freeze(['Cursor', 'Claude Code', 'Codex'])
});

/** Per-template preview panels for the interactive live demo. */
export const TEMPLATE_PREVIEWS = Object.freeze({
  'saas-crm': Object.freeze({
    brief: 'Pipeflow CRM — B2B pipeline & deal board for founder-led sales teams.',
    screens: Object.freeze([
      'SCR-001 Workspace Setup',
      'SCR-002 Pipeline Board',
      'SCR-003 Lead Capture',
      'SCR-004 Deal Detail',
      'SCR-005 Manager Reports'
    ]),
    coverage: 82,
    thread: 'REQ-003 → SCR-002 → TASK-003',
    drift: 'Pipeline filters omit stale-only — conflicts with REQ-005.',
    focus: 'Deal pipeline board'
  }),
  'habit-tracker-mobile': Object.freeze({
    brief: 'Streakly — mobile habit streaks with reminders and weekly review.',
    screens: Object.freeze([
      'SCR-001 Onboarding',
      'SCR-002 Today',
      'SCR-003 Streak Detail',
      'SCR-004 Insights'
    ]),
    coverage: 78,
    thread: 'REQ-002 → SCR-002 → TASK-004',
    drift: 'Reminder copy diverged from REQ-002 acceptance.',
    focus: 'Today habit check-in'
  }),
  'ai-support-agent': Object.freeze({
    brief: 'Aether Assist — AI support agent with knowledge base and escalation.',
    screens: Object.freeze([
      'SCR-001 Inbox',
      'SCR-002 Conversation',
      'SCR-003 Knowledge',
      'SCR-004 Escalation'
    ]),
    coverage: 88,
    thread: 'REQ-004 → SCR-002 → TASK-006',
    drift: 'Escalation SLA chip missing on Conversation screen.',
    focus: 'Conversation + escalation handoff'
  }),
  'saas-mvp': Object.freeze({
    brief: 'LaunchPad — B2B SaaS MVP with auth, billing, and analytics.',
    screens: Object.freeze([
      'SCR-001 Sign in',
      'SCR-002 Dashboard',
      'SCR-003 Billing',
      'SCR-004 Analytics'
    ]),
    coverage: 74,
    thread: 'REQ-001 → SCR-002 → TASK-002',
    drift: 'Billing plan labels drifted from REQ-007.',
    focus: 'Dashboard activation metrics'
  }),
  'mobile-app': Object.freeze({
    brief: 'Habitide — habit & health companion with offline-first logging.',
    screens: Object.freeze([
      'SCR-001 Welcome',
      'SCR-002 Today view',
      'SCR-003 Habit editor',
      'SCR-004 Sync status'
    ]),
    coverage: 86,
    thread: 'REQ-003 → SCR-002 → TASK-003',
    drift: 'SCR-002 changed in code, REQ-003 not updated.',
    focus: 'Offline habit logging'
  }),
  'ai-agent-tool': Object.freeze({
    brief: 'ReviewerMCP — AI code-review MCP agent with drift detection.',
    screens: Object.freeze([
      'SCR-001 Review queue',
      'SCR-002 Finding detail',
      'SCR-003 MCP tools',
      'SCR-004 Settings'
    ]),
    coverage: 80,
    thread: 'REQ-005 → SCR-001 → TASK-008',
    drift: 'Finding severity map missing from agent prompt pack.',
    focus: 'Review queue + MCP tools'
  })
});

export const DEMO_STAGES = Object.freeze([
  Object.freeze({ id: 'brief', label: 'Spec 2.0 brief', product: 'spec' }),
  Object.freeze({ id: 'screens', label: 'Screens', product: 'spec' }),
  Object.freeze({ id: 'traceability', label: 'Traceability', product: 'workspace' }),
  Object.freeze({ id: 'drift', label: 'Drift & Proposals', product: 'workspace' }),
  Object.freeze({ id: 'ide', label: 'IDE sync', product: 'workspace' })
]);

export function productHref(template, product) {
  const id = template?.id || 'mobile-app';
  if (product === 'spec') {
    return `/pages/spec-v2.html?demo=1&id=${encodeURIComponent(id)}`;
  }
  if (product === 'workspace') {
    return `/pages/workspace.html?demo=1&id=${encodeURIComponent(id)}`;
  }
  if (template?.kind === 'spec-example') {
    return `/pages/spec-v2.html?demo=1&id=${encodeURIComponent(id)}`;
  }
  return `/pages/workspace.html?demo=1&id=${encodeURIComponent(id)}`;
}

export function openProductHref(template, stageId) {
  const stage = DEMO_STAGES.find((s) => s.id === stageId) || DEMO_STAGES[0];
  return productHref(template, stage.product);
}
