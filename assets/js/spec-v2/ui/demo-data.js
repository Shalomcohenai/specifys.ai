/**
 * Embedded Spec 2.0 demo dataset — page works offline before /api/v2/specs lands.
 */

/** @typedef {'draft'|'approved'|'in_dev'|'done'|'verified'} ReqStatus */
/** @typedef {'todo'|'in_progress'|'done'} TaskStatus */
/** @typedef {'default'|'loading'|'empty'|'error'} WireframeState */

export const DEMO_SPEC_ID = 'demo-relaydesk-v2';

/** @returns {import('./types.js').SpecV2Document} */
export function createDemoSpecV2() {
  return {
    id: DEMO_SPEC_ID,
    title: 'RelayDesk — Support Inbox Control Plane',
    version: '2.0',
    legacyAvailable: true,
    upgraded: true,
    brief: {
      vision: 'Unify shared inboxes so support teams resolve threads before SLA breach.',
      targetUsers: 'Support leads and agents at B2B SaaS companies (5–50 seats).',
      coreValue: 'One visual source of truth from screen map → requirements → agent tasks.',
      constraints: [
        'Must ship with Spec 2.0 visual UI before Wave 2 API mount',
        'No destructive overwrite of legacy 7-section specs',
        'Keyboard-accessible inspector and screen map'
      ],
      successMetrics: [
        'Time-to-first-agent-brief under 2 minutes',
        '≥80% of REQ chips bi-directionally linked to screens/APIs',
        'Upgrade banner CTR measured for legacy cohorts'
      ]
    },
    screens: [
      {
        id: 'SCR-001',
        name: 'Inbox',
        description: 'Primary thread list with SLA badges and filters.',
        requirementIds: ['REQ-001', 'REQ-002'],
        apiIds: ['API-001'],
        taskIds: ['TASK-001'],
        userFlowNextIds: ['SCR-002', 'SCR-003'],
        position: { x: 80, y: 120 },
        wireframe: {
          layout: 'sidebar-main',
          components: [
            { id: 'wf-inbox-header', type: 'header', label: 'Inbox · Open threads', requirementIds: ['REQ-001'] },
            { id: 'wf-inbox-filters', type: 'form', label: 'Filter chips · Status / SLA / Assignee', requirementIds: ['REQ-002'] },
            { id: 'wf-inbox-table', type: 'table', label: 'Thread list', requirementIds: ['REQ-001', 'REQ-002'] },
            { id: 'wf-inbox-cta', type: 'cta', label: 'Connect mailbox', requirementIds: ['REQ-003'] }
          ],
          states: {
            default: { banner: null, rows: 8, cta: 'Connect mailbox' },
            loading: { banner: 'Loading threads…', rows: 0, cta: null },
            empty: { banner: 'No open threads — connect email or wait for customers.', rows: 0, cta: 'Connect mailbox' },
            error: { banner: 'Could not load inbox. Retry or check email connection.', rows: 0, cta: 'Retry' }
          }
        }
      },
      {
        id: 'SCR-002',
        name: 'Thread Detail',
        description: 'Conversation timeline with macros and SLA clock.',
        requirementIds: ['REQ-001', 'REQ-004'],
        apiIds: ['API-002', 'API-003'],
        taskIds: ['TASK-002'],
        userFlowNextIds: ['SCR-001'],
        position: { x: 360, y: 60 },
        wireframe: {
          layout: 'split',
          components: [
            { id: 'wf-thread-header', type: 'header', label: 'Thread · Customer + SLA', requirementIds: ['REQ-001'] },
            { id: 'wf-thread-timeline', type: 'card', label: 'Message timeline', requirementIds: ['REQ-004'] },
            { id: 'wf-thread-composer', type: 'form', label: 'Reply composer + macros', requirementIds: ['REQ-004'] },
            { id: 'wf-thread-sidebar', type: 'sidebar', label: 'Customer context', requirementIds: ['REQ-001'] }
          ],
          states: {
            default: { banner: null, rows: 5, cta: 'Send reply' },
            loading: { banner: 'Syncing thread…', rows: 0, cta: null },
            empty: { banner: 'No messages yet.', rows: 0, cta: 'Start reply' },
            error: { banner: 'Failed to load messages.', rows: 0, cta: 'Retry' }
          }
        }
      },
      {
        id: 'SCR-003',
        name: 'Settings · Mailboxes',
        description: 'Connect and verify support mailboxes.',
        requirementIds: ['REQ-003'],
        apiIds: ['API-004'],
        taskIds: ['TASK-003'],
        userFlowNextIds: ['SCR-001'],
        position: { x: 360, y: 220 },
        wireframe: {
          layout: 'stack',
          components: [
            { id: 'wf-settings-header', type: 'header', label: 'Mailboxes', requirementIds: ['REQ-003'] },
            { id: 'wf-settings-form', type: 'form', label: 'IMAP / OAuth connect form', requirementIds: ['REQ-003'] },
            { id: 'wf-settings-card', type: 'card', label: 'Connected accounts', requirementIds: ['REQ-003'] },
            { id: 'wf-settings-cta', type: 'cta', label: 'Verify connection', requirementIds: ['REQ-003'] }
          ],
          states: {
            default: { banner: null, rows: 2, cta: 'Verify connection' },
            loading: { banner: 'Verifying…', rows: 0, cta: null },
            empty: { banner: 'No mailboxes connected.', rows: 0, cta: 'Add mailbox' },
            error: { banner: 'Verification failed.', rows: 0, cta: 'Retry' }
          }
        }
      }
    ],
    requirements: [
      {
        id: 'REQ-001',
        title: 'Thread list with SLA badges',
        description: 'Agents see open threads ranked by SLA urgency.',
        status: 'approved',
        acceptanceCriteria: [
          'Each row shows subject, customer, assignee, and SLA countdown',
          'Breached threads sort above warning and healthy',
          'Keyboard focus order follows visual row order'
        ],
        screenIds: ['SCR-001', 'SCR-002'],
        apiIds: ['API-001', 'API-002'],
        taskIds: ['TASK-001', 'TASK-002']
      },
      {
        id: 'REQ-002',
        title: 'Inbox filters',
        description: 'Filter threads by status, SLA band, and assignee.',
        status: 'in_dev',
        acceptanceCriteria: [
          'Filters combine as AND',
          'Active filters are visible and clearable',
          'Empty filter result shows empty state copy'
        ],
        screenIds: ['SCR-001'],
        apiIds: ['API-001'],
        taskIds: ['TASK-001']
      },
      {
        id: 'REQ-003',
        title: 'Mailbox connection',
        description: 'Support leads connect IMAP or OAuth mailboxes.',
        status: 'draft',
        acceptanceCriteria: [
          'OAuth and IMAP paths are both available',
          'Failed verification surfaces actionable error',
          'Successful connect returns agent to Inbox'
        ],
        screenIds: ['SCR-003', 'SCR-001'],
        apiIds: ['API-004'],
        taskIds: ['TASK-003']
      },
      {
        id: 'REQ-004',
        title: 'Reply composer with macros',
        description: 'Agents reply with reusable macros and attachments.',
        status: 'done',
        acceptanceCriteria: [
          'Macro insert preserves caret position',
          'Send disables while in-flight',
          'Failed send restores draft text'
        ],
        screenIds: ['SCR-002'],
        apiIds: ['API-003'],
        taskIds: ['TASK-002']
      },
      {
        id: 'REQ-005',
        title: 'Spec 2.0 upgrade path',
        description: 'Legacy specs can upgrade to Spec 2.0 without data loss.',
        status: 'verified',
        acceptanceCriteria: [
          'Banner appears when legacyAvailable && !upgraded',
          'Upgrade is non-destructive',
          'Demo mode works offline'
        ],
        screenIds: [],
        apiIds: ['API-005'],
        taskIds: ['TASK-004']
      }
    ],
    architecture: {
      nodes: [
        { id: 'N-web', label: 'Spec 2.0 UI', type: 'frontend' },
        { id: 'N-api', label: 'Control Plane API', type: 'backend' },
        { id: 'N-db', label: 'Spec Store', type: 'data' },
        { id: 'N-agent', label: 'Agent Runtime', type: 'worker' },
        { id: 'N-mail', label: 'Mailbox Providers', type: 'external' }
      ],
      edges: [
        { id: 'E-1', from: 'N-web', to: 'N-api', label: 'HTTPS /api/v2' },
        { id: 'E-2', from: 'N-api', to: 'N-db', label: 'read/write' },
        { id: 'E-3', from: 'N-api', to: 'N-agent', label: 'task briefs' },
        { id: 'E-4', from: 'N-api', to: 'N-mail', label: 'OAuth / IMAP' }
      ]
    },
    dataModels: [
      {
        id: 'ENT-Thread',
        name: 'Thread',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'subject', type: 'string', required: true },
          { name: 'status', type: 'enum', required: true },
          { name: 'slaDueAt', type: 'datetime', required: true },
          { name: 'assigneeId', type: 'string', required: false }
        ],
        relations: [
          { to: 'ENT-Message', type: 'one-to-many', label: 'has messages' },
          { to: 'ENT-Mailbox', type: 'many-to-one', label: 'from mailbox' }
        ]
      },
      {
        id: 'ENT-Message',
        name: 'Message',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'threadId', type: 'string', required: true },
          { name: 'body', type: 'text', required: true },
          { name: 'direction', type: 'enum', required: true }
        ],
        relations: [{ to: 'ENT-Thread', type: 'many-to-one', label: 'belongs to thread' }]
      },
      {
        id: 'ENT-Mailbox',
        name: 'Mailbox',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'provider', type: 'enum', required: true },
          { name: 'verified', type: 'boolean', required: true }
        ],
        relations: [{ to: 'ENT-Thread', type: 'one-to-many', label: 'owns threads' }]
      }
    ],
    apis: [
      {
        id: 'API-001',
        method: 'GET',
        path: '/api/v2/threads',
        auth: 'bearer',
        summary: 'List inbox threads with SLA filters',
        requestSchema: { type: 'object', properties: { status: { type: 'string' }, sla: { type: 'string' } } },
        responseSchema: { type: 'object', properties: { items: { type: 'array' } } },
        requirementIds: ['REQ-001', 'REQ-002']
      },
      {
        id: 'API-002',
        method: 'GET',
        path: '/api/v2/threads/:id',
        auth: 'bearer',
        summary: 'Fetch thread detail',
        requestSchema: { type: 'object', properties: { id: { type: 'string' } } },
        responseSchema: { type: 'object', properties: { thread: { type: 'object' } } },
        requirementIds: ['REQ-001']
      },
      {
        id: 'API-003',
        method: 'POST',
        path: '/api/v2/threads/:id/replies',
        auth: 'bearer',
        summary: 'Send agent reply',
        requestSchema: { type: 'object', properties: { body: { type: 'string' }, macroId: { type: 'string' } } },
        responseSchema: { type: 'object', properties: { messageId: { type: 'string' } } },
        requirementIds: ['REQ-004']
      },
      {
        id: 'API-004',
        method: 'POST',
        path: '/api/v2/mailboxes',
        auth: 'bearer',
        summary: 'Connect mailbox',
        requestSchema: { type: 'object', properties: { provider: { type: 'string' }, credentials: { type: 'object' } } },
        responseSchema: { type: 'object', properties: { mailboxId: { type: 'string' }, verified: { type: 'boolean' } } },
        requirementIds: ['REQ-003']
      },
      {
        id: 'API-005',
        method: 'POST',
        path: '/api/v2/specs/:specId/upgrade',
        auth: 'bearer',
        summary: 'Upgrade legacy spec to Spec 2.0',
        requestSchema: { type: 'object', properties: { specId: { type: 'string' } } },
        responseSchema: { type: 'object', properties: { upgraded: { type: 'boolean' }, spec: { type: 'object' } } },
        requirementIds: ['REQ-005']
      }
    ],
    tasks: [
      {
        id: 'TASK-001',
        title: 'Build inbox list + filters',
        description: 'Implement SCR-001 table and filter chips wired to API-001.',
        status: 'in_progress',
        requirementIds: ['REQ-001', 'REQ-002'],
        agentBrief: 'Implement RelayDesk Inbox (SCR-001): virtualized thread table, SLA badges, AND filters for status/SLA/assignee. Wire to GET /api/v2/threads. Cover empty/loading/error wireframe states.'
      },
      {
        id: 'TASK-002',
        title: 'Thread detail + reply composer',
        description: 'Ship SCR-002 timeline and macros.',
        status: 'todo',
        requirementIds: ['REQ-001', 'REQ-004'],
        agentBrief: 'Build Thread Detail (SCR-002): message timeline, reply composer with macros, customer sidebar. Use GET thread + POST replies. Preserve draft on failed send.'
      },
      {
        id: 'TASK-003',
        title: 'Mailbox connect settings',
        description: 'OAuth/IMAP connect flow on SCR-003.',
        status: 'todo',
        requirementIds: ['REQ-003'],
        agentBrief: 'Implement Mailboxes settings (SCR-003) with OAuth and IMAP paths, verification errors, and redirect back to Inbox on success.'
      },
      {
        id: 'TASK-004',
        title: 'Legacy upgrade banner',
        description: 'Surface 1-click upgrade when legacyAvailable && !upgraded.',
        status: 'done',
        requirementIds: ['REQ-005'],
        agentBrief: 'Add non-destructive Upgrade Legacy Spec banner calling POST /api/v2/specs/:specId/upgrade with demo/offline fallback.'
      }
    ],
    goToMarket: null
  };
}

/** Demo GTM payload used by offline generate fallback. */
export function createDemoGoToMarket() {
  return {
    generatedAt: new Date().toISOString(),
    positioning: 'The visual-first AI specification workspace for teams shipping with agents.',
    channels: ['Founder-led demos', 'Cursor/Windsurf community', 'SEO for "AI PRD" queries'],
    geoSeo: {
      primaryQueries: ['AI app specification generator', 'visual PRD for vibe coding', 'agent-ready software spec'],
      contentPillars: ['Spec 2.0 walkthroughs', 'Control plane deep dives', 'Legacy upgrade stories']
    },
    launchPlan: [
      { phase: 'Week 0', goals: ['Ship Spec 2.0 UI demo'], tactics: ['Public /pages/spec-v2.html'] },
      { phase: 'Week 2', goals: ['Upgrade cohort activation'], tactics: ['In-product upgrade banner'] }
    ]
  };
}
