/**
 * Homepage interactive demo data — Pipeflow CRM Spec 2.0 walkthrough.
 * Self-contained greenfield sample (no Track 1 imports).
 */

export const DEMO_PROJECT = {
  id: 'saas-crm',
  title: 'Pipeflow CRM',
  tagline: 'B2B pipeline & deal CRM for founder-led sales teams',
  brief: {
    problem:
      'Small B2B sales teams lose deals in spreadsheets and shared inboxes. Ownership is unclear and follow-ups slip.',
    targetUsers: 'Founder-led B2B teams of 2–15 sellers who need a visual pipeline without Salesforce ceremony.',
    valueProposition:
      'Pipeflow gives small sales teams a clean deal board, activity logging, and stage reporting.',
    goals: [
      'Visual pipeline with drag-and-drop stage moves',
      'Lead capture and ownership assignment',
      'Follow-up timers for stale deals'
    ]
  },
  screens: [
    {
      id: 'SCR-001',
      name: 'Workspace Setup',
      route: '/onboarding',
      purpose: 'Create workspace, set currency, invite teammates.',
      layout: 'centered-form',
      components: [
        { label: 'Company / workspace name', reqIds: ['REQ-001'] },
        { label: 'Invite teammates', reqIds: ['REQ-001'] },
        { label: 'Open pipeline', reqIds: ['REQ-001'] }
      ]
    },
    {
      id: 'SCR-002',
      name: 'Pipeline Board',
      route: '/pipeline',
      purpose: 'Primary deal board with stages, filters, and stale badges.',
      layout: 'kanban-columns',
      components: [
        { label: 'Owner / amount / stale filters', reqIds: ['REQ-003', 'REQ-005'] },
        { label: 'Deal stage columns', reqIds: ['REQ-003'] },
        { label: 'Add lead', reqIds: ['REQ-002'] }
      ]
    },
    {
      id: 'SCR-003',
      name: 'Lead Capture Form',
      route: '/leads/new',
      purpose: 'Manual lead entry with ownership assignment.',
      layout: 'two-column-form',
      components: [
        { label: 'Contact, company, amount', reqIds: ['REQ-002'] },
        { label: 'Assign owner', reqIds: ['REQ-002'] }
      ]
    },
    {
      id: 'SCR-004',
      name: 'Deal Detail',
      route: '/deals/:dealId',
      purpose: 'Deal header, contacts, stage history, and activity timeline.',
      layout: 'detail-split',
      components: [
        { label: 'Deal name, amount, stage', reqIds: ['REQ-003', 'REQ-004'] },
        { label: 'Activity log', reqIds: ['REQ-004'] },
        { label: 'Next follow-up', reqIds: ['REQ-004', 'REQ-005'] }
      ]
    },
    {
      id: 'SCR-005',
      name: 'Manager Reports',
      route: '/reports',
      purpose: 'Stage funnel, win rate, and stale-deal digest.',
      layout: 'dashboard-grid',
      components: [
        { label: 'Stage conversion funnel', reqIds: ['REQ-006'] },
        { label: 'Stale deals digest', reqIds: ['REQ-005'] }
      ]
    }
  ],
  requirements: {
    'REQ-001': {
      title: 'Workspace & team onboarding',
      acceptance: [
        'Owner can create a workspace with company name and currency',
        'Invites send magic-link email and land on the pipeline board',
        'Roles enforce who can edit stages vs. only log activities'
      ]
    },
    'REQ-002': {
      title: 'Lead capture',
      acceptance: [
        'Manual lead form validates email and company',
        'Public form token creates a lead in the default stage',
        'New leads appear on the board under the assigned rep'
      ]
    },
    'REQ-003': {
      title: 'Deal pipeline board',
      acceptance: [
        'Default stages: Lead, Qualified, Proposal, Negotiation, Won, Lost',
        'Dragging a card updates stage and writes an activity',
        'Filters support owner, amount range, and stale-only'
      ]
    },
    'REQ-004': {
      title: 'Deal detail & activity log',
      acceptance: [
        'Reps can log call, note, and email activities',
        'Stage history shows who moved the deal and when',
        'Next follow-up date is editable and visible on the card'
      ]
    },
    'REQ-005': {
      title: 'Follow-up nudges',
      acceptance: [
        'Stale deals highlight after the configured threshold',
        'Managers see a digest of deals lacking next activity',
        'Reps can snooze a nudge once without clearing the follow-up'
      ]
    },
    'REQ-006': {
      title: 'Stage conversion reporting',
      acceptance: [
        'Funnel chart shows conversion between consecutive stages',
        'Win rate is filterable by owner and date range',
        'Report opens in under 2 seconds for a 1k-deal workspace'
      ]
    }
  },
  matrix: [
    { req: 'REQ-001', screen: 'SCR-001', task: 'TASK-001', state: 'verified', tone: 'ok' },
    { req: 'REQ-002', screen: 'SCR-003', task: 'TASK-002', state: 'done', tone: 'ok' },
    { req: 'REQ-003', screen: 'SCR-002', task: 'TASK-003', state: 'in_dev', tone: 'info' },
    { req: 'REQ-005', screen: 'SCR-005', task: 'TASK-005', state: 'approved', tone: 'warn' },
    { req: 'REQ-006', screen: 'SCR-005', task: 'TASK-006', state: 'draft', tone: 'danger' }
  ],
  drift: {
    id: 'DRIFT-001',
    summary: 'Pipeline board filters omit stale-only — conflicts with REQ-005 acceptance.',
    severity: 'medium'
  },
  proposal: {
    id: 'PROP-001',
    title: 'Add bulk stage move for managers',
    impact: 'Touches SCR-002, REQ-003, TASK-003 — regenerates agent prompt for Cursor.'
  },
  ideArtifacts: {
    agentsMd: `# AGENTS.md — Pipeflow CRM

You are implementing Pipeflow against Specifys Spec 2.0.

## Source of truth
- Requirements live as REQ-### in the Specifys Workspace Control Plane.
- Prefer MCP tools (list_requirements, get_requirement, sync_task) over guessing.
- Never invent acceptance criteria.

## Current focus
- REQ-003 (in_dev) — Deal pipeline board
- Screens: SCR-002 Pipeline Board
`,
    cursorRules: `---
description: Specifys Control Plane rules for Pipeflow CRM
globs:
  - "**/*"
alwaysApply: true
---

# Specifys — Pipeflow CRM

Honor REQ-### states from the live Workspace. Use MCP before changing product behavior.
`,
    claudeCmd: 'claude mcp add --transport http specifys https://www.specifys-ai.com/api/v2/mcp'
  }
};

export const STAGES = [
  { id: 'brief', label: 'Visual Spec 2.0', detail: 'Brief + Screen Map' },
  { id: 'wireframes', label: 'REQ-Linked Wireframes', detail: 'Clickable acceptance chips' },
  { id: 'workspace', label: 'Workspace Control Plane', detail: 'Mission Control preview' },
  { id: 'sync', label: '1-Click IDE MCP Sync', detail: 'AGENTS.md · rules · MCP' }
];
