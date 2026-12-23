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

/**
 * Rich per-template interactive demo panels (5 tabs × 6 templates).
 * Coverage values: 86 / 92 / 81 / 89 / 84 / 94.
 */
export const TEMPLATE_PREVIEWS = Object.freeze({
  'saas-crm': Object.freeze({
    shortTitle: 'Pipeflow CRM',
    coverage: 86,
    brief: Object.freeze({
      summary: 'B2B pipeline & deal board for founder-led sales teams.',
      targetUsers: 'Founder-led B2B sales teams closing mid-market deals',
      coreOutcome: 'Every deal stage stays linked to REQ/SCR/TASK IDs agents can execute',
      stack: 'Next.js · Postgres · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Workspace invite & roles', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-002', title: 'Kanban pipeline board', priority: 'P0', screens: 2, tasks: 4 }),
        Object.freeze({ id: 'REQ-003', title: 'Lead capture forms', priority: 'P1', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-004', title: 'Manager win-rate reports', priority: 'P1', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Deal cards move across stages without losing REQ links',
        'Stale-only filter matches REQ-005 acceptance copy',
        'Manager report exports CSV for the active pipeline'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Workspace Setup', reqs: Object.freeze(['REQ-001']), layout: 'form' }),
      Object.freeze({ id: 'SCR-002', title: 'Pipeline Board', reqs: Object.freeze(['REQ-002', 'REQ-005']), layout: 'board' }),
      Object.freeze({ id: 'SCR-003', title: 'Deal Detail', reqs: Object.freeze(['REQ-002', 'REQ-003']), layout: 'detail' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-001', status: 'Done' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-003', status: 'In progress' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-003', task: 'TASK-005', status: 'Done' }),
      Object.freeze({ req: 'REQ-005', screen: 'SCR-002', task: 'TASK-007', status: 'Drift' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-002',
      req: 'REQ-005',
      summary: 'Pipeline Board filters omit stale-only — conflicts with REQ-005.',
      codeSnippet: 'filters = ["open", "won", "lost"]',
      specSnippet: 'filters MUST include stale-only (REQ-005)',
      proposal: Object.freeze({
        title: 'Restore stale-only filter on SCR-002',
        impact: Object.freeze(['1 screen', '2 tasks'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — Pipeflow CRM\nFollow REQ-002 pipeline board rules.\nNever drop REQ-005 stale-only filter.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/saas-crm"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Implement Kanban columns for SCR-002\nHonor REQ-002 + REQ-005 · Write status via Remote MCP'
    })
  }),

  'habit-tracker-mobile': Object.freeze({
    shortTitle: 'Streakly',
    coverage: 92,
    brief: Object.freeze({
      summary: 'Mobile habit streaks with reminders and weekly review.',
      targetUsers: 'Individuals building daily habits on iOS/Android',
      coreOutcome: 'Streaks stay honest offline and rematerialize after sync',
      stack: 'React Native · SQLite · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Onboarding goals', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-002', title: 'Today check-in', priority: 'P0', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-003', title: 'Streak freeze rules', priority: 'P1', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-004', title: 'Weekly insights', priority: 'P1', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Check-in completes in under two taps on Today',
        'Reminder copy matches REQ-002 acceptance exactly',
        'Weekly insights show streak length without fabricating days'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Onboarding', reqs: Object.freeze(['REQ-001']), layout: 'form' }),
      Object.freeze({ id: 'SCR-002', title: 'Today', reqs: Object.freeze(['REQ-002']), layout: 'list' }),
      Object.freeze({ id: 'SCR-003', title: 'Insights', reqs: Object.freeze(['REQ-004']), layout: 'chart' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-001', status: 'Done' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-004', status: 'In progress' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-002', task: 'TASK-005', status: 'Done' }),
      Object.freeze({ req: 'REQ-004', screen: 'SCR-003', task: 'TASK-006', status: 'Done' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-002',
      req: 'REQ-002',
      summary: 'Reminder copy on Today diverged from REQ-002 acceptance.',
      codeSnippet: 'copy = "Don\'t forget your habits"',
      specSnippet: 'copy = "Check in before midnight (REQ-002)"',
      proposal: Object.freeze({
        title: 'Align Today reminder copy with REQ-002',
        impact: Object.freeze(['1 screen', '1 task'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — Streakly\nHonor offline check-in on SCR-002.\nReminder strings must match REQ-002.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/streakly"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Wire Today check-in queue for SCR-002\nHonor REQ-002 · Sync progress via Remote MCP'
    })
  }),

  'ai-support-agent': Object.freeze({
    shortTitle: 'Aether Assist',
    coverage: 81,
    brief: Object.freeze({
      summary: 'AI support agent with knowledge base and escalation.',
      targetUsers: 'Support leads running AI-assisted inbox triage',
      coreOutcome: 'Every conversation can escalate with SLA context intact',
      stack: 'Node · Vector KB · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Unified inbox', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-002', title: 'Conversation composer', priority: 'P0', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-003', title: 'Knowledge retrieval', priority: 'P1', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-004', title: 'Escalation SLA', priority: 'P0', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Inbox shows AI confidence beside each thread',
        'Escalation SLA chip visible on Conversation (REQ-004)',
        'Knowledge hits cite source docs in the composer'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Inbox', reqs: Object.freeze(['REQ-001']), layout: 'list' }),
      Object.freeze({ id: 'SCR-002', title: 'Conversation', reqs: Object.freeze(['REQ-002', 'REQ-004']), layout: 'detail' }),
      Object.freeze({ id: 'SCR-003', title: 'Escalation', reqs: Object.freeze(['REQ-004']), layout: 'queue' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-002', status: 'Done' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-004', status: 'In progress' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-002', task: 'TASK-005', status: 'Done' }),
      Object.freeze({ req: 'REQ-004', screen: 'SCR-002', task: 'TASK-006', status: 'Drift' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-002',
      req: 'REQ-004',
      summary: 'Escalation SLA chip missing on Conversation screen.',
      codeSnippet: 'header = [avatar, title, status]',
      specSnippet: 'header MUST include SLA chip (REQ-004)',
      proposal: Object.freeze({
        title: 'Add SLA chip to SCR-002 conversation header',
        impact: Object.freeze(['1 screen', '2 tasks'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — Aether Assist\nEscalation always carries REQ-004 SLA.\nCite KB sources in composer replies.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/aether"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Add SLA chip to SCR-002 header\nHonor REQ-004 · Report completion via Remote MCP'
    })
  }),

  'saas-mvp': Object.freeze({
    shortTitle: 'LaunchPad',
    coverage: 89,
    brief: Object.freeze({
      summary: 'B2B SaaS MVP with auth, billing, and analytics.',
      targetUsers: 'Builders shipping a billed SaaS MVP in weeks, not months',
      coreOutcome: 'Activation metrics stay tied to billing plan requirements',
      stack: 'Next.js · Stripe · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Email magic-link auth', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-002', title: 'Activation dashboard', priority: 'P0', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-003', title: 'Plan checkout', priority: 'P0', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-004', title: 'Usage analytics', priority: 'P1', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Signed-in users land on Dashboard with activation KPI',
        'Billing plan labels match REQ-007 copy',
        'Analytics chart excludes demo tenants'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Sign in', reqs: Object.freeze(['REQ-001']), layout: 'form' }),
      Object.freeze({ id: 'SCR-002', title: 'Dashboard', reqs: Object.freeze(['REQ-002']), layout: 'chart' }),
      Object.freeze({ id: 'SCR-003', title: 'Billing', reqs: Object.freeze(['REQ-003', 'REQ-007']), layout: 'detail' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-001', status: 'Done' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-002', status: 'In progress' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-003', task: 'TASK-004', status: 'Done' }),
      Object.freeze({ req: 'REQ-007', screen: 'SCR-003', task: 'TASK-008', status: 'Drift' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-003',
      req: 'REQ-007',
      summary: 'Billing plan labels drifted from REQ-007.',
      codeSnippet: 'plans = ["Starter", "Growth"]',
      specSnippet: 'plans = ["Free", "Pro"] per REQ-007',
      proposal: Object.freeze({
        title: 'Rename Billing plans to match REQ-007',
        impact: Object.freeze(['1 screen', '1 task'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — LaunchPad\nBilling labels must match REQ-007.\nDashboard KPIs exclude demo tenants.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/launchpad"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Fix Billing plan labels on SCR-003\nHonor REQ-007 · Sync via Remote MCP'
    })
  }),

  'mobile-app': Object.freeze({
    shortTitle: 'Habitide',
    coverage: 84,
    brief: Object.freeze({
      summary: 'Habit & health companion with offline-first logging.',
      targetUsers: 'Health-conscious users logging habits with spotty connectivity',
      coreOutcome: 'Offline logs queue safely and reconcile without silent data loss',
      stack: 'Flutter · SQLite · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Welcome & permissions', priority: 'P0', screens: 1, tasks: 1 }),
        Object.freeze({ id: 'REQ-002', title: 'Habit editor', priority: 'P1', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-003', title: 'Offline habit logging', priority: 'P0', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-004', title: 'Sync conflict UI', priority: 'P0', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Today view logs habits while offline',
        'Sync queue surfaces conflict state from REQ-003',
        'Editor validates duration before save'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Welcome', reqs: Object.freeze(['REQ-001']), layout: 'form' }),
      Object.freeze({ id: 'SCR-002', title: 'Today view', reqs: Object.freeze(['REQ-003']), layout: 'list' }),
      Object.freeze({ id: 'SCR-003', title: 'Sync status', reqs: Object.freeze(['REQ-004']), layout: 'queue' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-001', status: 'Done' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-002', task: 'TASK-003', status: 'In progress' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-004', status: 'Done' }),
      Object.freeze({ req: 'REQ-004', screen: 'SCR-003', task: 'TASK-006', status: 'Drift' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-002',
      req: 'REQ-003',
      summary: 'SCR-002 changed in code, REQ-003 not updated.',
      codeSnippet: 'today.showConflict = false',
      specSnippet: 'Today MUST show sync-conflict state (REQ-003)',
      proposal: Object.freeze({
        title: 'Update REQ-003 to include sync-conflict state',
        impact: Object.freeze(['1 screen', '2 tasks'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — Habitide\nOffline logging is mandatory on SCR-002.\nSurface sync conflicts from REQ-003.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/habitide"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Local-first sync queue for SCR-002\nHonor REQ-003 offline habit logging · Remote MCP'
    })
  }),

  'ai-agent-tool': Object.freeze({
    shortTitle: 'ReviewerMCP',
    coverage: 94,
    brief: Object.freeze({
      summary: 'AI code-review MCP agent with drift detection.',
      targetUsers: 'Platform teams wiring AI review into PR workflows',
      coreOutcome: 'Findings stay severity-mapped and MCP-tool addressable',
      stack: 'TypeScript · MCP · Remote MCP',
      requirements: Object.freeze([
        Object.freeze({ id: 'REQ-001', title: 'Review queue', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-002', title: 'Finding detail', priority: 'P0', screens: 1, tasks: 2 }),
        Object.freeze({ id: 'REQ-003', title: 'MCP tool catalog', priority: 'P1', screens: 1, tasks: 3 }),
        Object.freeze({ id: 'REQ-004', title: 'Severity map export', priority: 'P0', screens: 1, tasks: 2 })
      ]),
      acceptance: Object.freeze([
        'Queue lists findings with severity chips',
        'Finding detail links back to REQ IDs',
        'Agent prompt pack includes severity map (REQ-005)'
      ])
    }),
    screens: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Review queue', reqs: Object.freeze(['REQ-001', 'REQ-005']), layout: 'queue' }),
      Object.freeze({ id: 'SCR-002', title: 'Finding detail', reqs: Object.freeze(['REQ-002']), layout: 'detail' }),
      Object.freeze({ id: 'SCR-003', title: 'MCP tools', reqs: Object.freeze(['REQ-003']), layout: 'list' })
    ]),
    traceability: Object.freeze([
      Object.freeze({ req: 'REQ-001', screen: 'SCR-001', task: 'TASK-002', status: 'Done' }),
      Object.freeze({ req: 'REQ-002', screen: 'SCR-002', task: 'TASK-004', status: 'Done' }),
      Object.freeze({ req: 'REQ-003', screen: 'SCR-003', task: 'TASK-006', status: 'In progress' }),
      Object.freeze({ req: 'REQ-005', screen: 'SCR-001', task: 'TASK-008', status: 'Drift' })
    ]),
    drift: Object.freeze({
      screen: 'SCR-001',
      req: 'REQ-005',
      summary: 'Finding severity map missing from agent prompt pack.',
      codeSnippet: 'promptPack.tools = ["lint", "diff"]',
      specSnippet: 'promptPack MUST include severity map (REQ-005)',
      proposal: Object.freeze({
        title: 'Export severity map into agent prompt pack',
        impact: Object.freeze(['1 screen', '2 tasks'])
      })
    }),
    ide: Object.freeze({
      agentsMd: '# AGENTS.md — ReviewerMCP\nSeverity map is required in prompt packs.\nQueue findings must keep REQ links.',
      mcpJson: '{\n  "mcpServers": {\n    "specifys": {\n      "url": "https://mcp.specifys-ai.com/reviewer"\n    }\n  }\n}',
      taskPrompt: 'TASK-003 · Wire severity map into SCR-001 prompt pack\nHonor REQ-005 · Sync via Remote MCP'
    })
  })
});

export const DEMO_STAGES = Object.freeze([
  Object.freeze({ id: 'brief', label: 'Spec 2.0 brief', product: 'spec' }),
  Object.freeze({ id: 'screens', label: 'Screens', product: 'spec' }),
  Object.freeze({ id: 'traceability', label: 'Traceability', product: 'workspace' }),
  Object.freeze({ id: 'drift', label: 'Drift & Proposals', product: 'workspace' }),
  Object.freeze({ id: 'ide', label: 'IDE sync', product: 'workspace' })
]);

export const IDE_AGENTS = Object.freeze(['Cursor', 'Claude Code', 'Codex']);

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
