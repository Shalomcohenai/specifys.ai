/**
 * Offline / E2E demo workspace for Workspace v2 control plane.
 */

import { REQ_STATUSES } from './constants.js';

/**
 * @param {string} [specId]
 * @returns {object}
 */
export function createDemoWorkspace(specId = 'demo-relaydesk') {
  const now = '2026-12-20T12:00:00.000Z';
  const earlier = '2026-12-18T09:00:00.000Z';
  const taskDoneAt = '2026-12-19T16:00:00.000Z';

  const requirements = [
    {
      id: 'REQ-001',
      title: 'View open support threads',
      description: 'Agents can see open threads sorted by urgency with SLA badges.',
      status: 'In Dev',
      priority: 'High',
      acceptanceCriteria: [
        'Open and Pending threads appear in the inbox',
        'SLA breach badge shows when first-response target is exceeded'
      ],
      updatedAt: now,
      linkedTaskIds: ['TASK-001', 'TASK-004']
    },
    {
      id: 'REQ-002',
      title: 'Insert reply macros',
      description: 'Agents insert saved macros into the reply editor.',
      status: 'Approved',
      priority: 'Medium',
      acceptanceCriteria: ['Macro picker lists saved macros', 'Inserted text lands at cursor'],
      updatedAt: earlier,
      linkedTaskIds: ['TASK-002']
    },
    {
      id: 'REQ-003',
      title: 'First-response SLA timers',
      description: 'Track first-response timers and surface breaches.',
      status: 'Done',
      priority: 'High',
      acceptanceCriteria: ['Timer starts on inbound mail', 'Breach state is visible'],
      updatedAt: '2026-12-21T10:00:00.000Z',
      linkedTaskIds: ['TASK-003']
    },
    {
      id: 'REQ-004',
      title: 'Shared team mailbox auth',
      description: 'Connect a shared mailbox via OAuth.',
      status: 'Draft',
      priority: 'Critical',
      acceptanceCriteria: ['OAuth connect flow completes', 'Mailbox appears in workspace'],
      updatedAt: earlier,
      linkedTaskIds: []
    },
    {
      id: 'REQ-005',
      title: 'Audit trail for macro edits',
      description: 'Record who changed macros and when.',
      status: 'Verified',
      priority: 'Low',
      acceptanceCriteria: ['Edits appear in audit log'],
      updatedAt: earlier,
      linkedTaskIds: ['TASK-005']
    }
  ];

  const tasks = [
    {
      id: 'TASK-001',
      title: 'Build open-threads inbox list',
      description: 'Implement the inbox list with urgency sort and SLA badge.',
      status: 'in_progress',
      priority: 1,
      requirementIds: ['REQ-001'],
      blockedBy: [],
      updatedAt: now
    },
    {
      id: 'TASK-002',
      title: 'Macro picker + insert',
      description: 'Add macro picker UI and insert-at-cursor behavior.',
      status: 'todo',
      priority: 2,
      requirementIds: ['REQ-002'],
      blockedBy: [],
      updatedAt: earlier
    },
    {
      id: 'TASK-003',
      title: 'SLA timer service',
      description: 'Persist first-response timers and compute breach state.',
      status: 'done',
      priority: 1,
      requirementIds: ['REQ-003'],
      blockedBy: [],
      completedAt: taskDoneAt,
      updatedAt: taskDoneAt
    },
    {
      id: 'TASK-004',
      title: 'Thread detail panel',
      description: 'Show selected thread body, metadata, and reply composer.',
      status: 'todo',
      priority: 3,
      requirementIds: ['REQ-001'],
      blockedBy: ['TASK-001'],
      updatedAt: earlier
    },
    {
      id: 'TASK-005',
      title: 'Macro audit log UI',
      description: 'Read-only audit trail for macro edits.',
      status: 'done',
      priority: 4,
      requirementIds: ['REQ-005'],
      blockedBy: [],
      completedAt: earlier,
      updatedAt: earlier
    }
  ];

  return {
    id: specId,
    title: 'RelayDesk',
    version: 2,
    mode: 'demo',
    overview: {
      ideaSummary:
        'RelayDesk is a shared inbox for small support teams with macros and lightweight SLAs.',
      valueProposition: 'Resolve customer email faster without a heavy helpdesk.',
      nonGoals: ['Full CRM', 'Phone support']
    },
    architecture: {
      summary: 'Next.js frontend, NestJS API, Postgres, Redis for timers.',
      components: [
        { name: 'Web App', role: 'Inbox UI + macros' },
        { name: 'API', role: 'Auth, mail sync, SLA' },
        { name: 'Worker', role: 'Inbound mail + timer ticks' }
      ],
      mermaid: 'flowchart LR\n  UI-->API\n  API-->DB\n  Worker-->API'
    },
    technical: {
      frontend: 'Next.js + TypeScript',
      backend: 'NestJS',
      database: 'Postgres',
      hosting: 'Vercel + Render'
    },
    requirements,
    tasks,
    chat: {
      threadId: null,
      messages: [],
      suggestedActions: []
    },
    versions: [
      {
        id: 'ver_demo_1',
        timestamp: earlier,
        actor: 'demo',
        label: 'Initial living board',
        snapshot: {
          requirements: structuredClone(requirements).map((r) =>
            r.id === 'REQ-003' ? { ...r, status: 'Approved', updatedAt: earlier } : r
          ),
          tasks: structuredClone(tasks)
        }
      }
    ],
    proposals: [
      {
        id: 'prop_demo_1',
        source: 'cursor',
        createdAt: now,
        status: 'pending',
        requirementId: 'REQ-002',
        title: 'Expand macro variables',
        summary: 'IDE proposes adding {{customer.name}} and {{ticket.id}} placeholders.',
        proposedChange: {
          title: 'Insert reply macros with variables',
          description:
            'Agents insert saved macros into the reply editor, with {{customer.name}} and {{ticket.id}} substitution.',
          acceptanceCriteria: [
            'Macro picker lists saved macros',
            'Inserted text lands at cursor',
            'Variables substitute from thread context'
          ],
          status: 'Approved'
        }
      },
      {
        id: 'prop_demo_2',
        source: 'claude',
        createdAt: now,
        status: 'pending',
        requirementId: 'REQ-004',
        title: 'Clarify OAuth scopes',
        summary: 'Claude proposes documenting required Gmail scopes.',
        proposedChange: {
          description:
            'Connect a shared mailbox via OAuth. Document gmail.readonly and gmail.send scopes.',
          status: 'Draft'
        }
      }
    ],
    driftAlerts: [],
    acknowledgedDriftIds: [],
    share: { enabled: false, token: null, url: null },
    tokens: [],
    meta: {
      createdAt: earlier,
      updatedAt: now,
      reqStatuses: REQ_STATUSES.slice()
    }
  };
}

/**
 * Minimal empty workspace skeleton.
 * @param {string} specId
 * @param {string} [title]
 */
export function createEmptyWorkspace(specId, title = 'Untitled Spec') {
  return {
    id: specId,
    title,
    version: 2,
    mode: 'live',
    overview: { ideaSummary: '', valueProposition: '', nonGoals: [] },
    architecture: { summary: '', components: [], mermaid: '' },
    technical: {},
    requirements: [],
    tasks: [],
    chat: { threadId: null, messages: [], suggestedActions: [] },
    versions: [],
    proposals: [],
    driftAlerts: [],
    acknowledgedDriftIds: [],
    share: { enabled: false, token: null, url: null },
    tokens: [],
    meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  };
}
