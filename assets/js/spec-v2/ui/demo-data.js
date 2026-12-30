/**
 * Spec 2.0 demo / preview helpers.
 * Default demo is the clean saas-crm example — never RelayDesk.
 */

import { adaptSpecV2Example } from './example-adapter.js?v=20261228c';
import { getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js?v=20261230m';

export const DEMO_SPEC_ID = 'saas-crm';

/**
 * Default offline Spec 2.0 document (clean catalog example).
 * @returns {object}
 */
export function createDemoSpecV2() {
  const example = getSpecV2Example(DEMO_SPEC_ID);
  if (example) {
    return adaptSpecV2Example(example);
  }
  return buildHonestPreviewSpec({
    idea: 'A B2B pipeline CRM for founder-led sales teams.',
    title: 'LaunchPad CRM preview'
  });
}

/**
 * Honest contextual preview for signed-out / offline generation.
 * Builds a clean shell tailored to the user's idea — never clones Pipeflow screens.
 * @param {{ idea?: string, title?: string }} input
 */
export function buildHonestPreviewSpec(input = {}) {
  const idea = String(input.idea || 'New product idea').trim() || 'New product idea';
  const title = String(input.title || '').trim() || `Preview · ${idea.slice(0, 48)}`;
  const now = new Date().toISOString();
  const short = title.length > 42 ? `${title.slice(0, 42)}…` : title;

  const requirements = [
    {
      id: 'REQ-001',
      title: `Core experience for ${short}`,
      description: `Users can complete the primary job described in: ${idea}`,
      status: 'approved',
      priority: 'P0',
      acceptanceCriteria: [
        `Primary flow matches the idea: ${idea.slice(0, 120)}`,
        'Empty, loading, and error states are defined',
        'Success state is reachable without dead ends'
      ],
      screenIds: ['SCR-001', 'SCR-002'],
      apiIds: ['API-001'],
      taskIds: ['TASK-001']
    },
    {
      id: 'REQ-002',
      title: 'Account & workspace entry',
      description: 'Users can create or join a workspace and land on the home surface.',
      status: 'draft',
      priority: 'P1',
      acceptanceCriteria: [
        'Sign-in / continue path is clear',
        'First-run onboarding explains the product in one screen'
      ],
      screenIds: ['SCR-003'],
      apiIds: ['API-002'],
      taskIds: ['TASK-002']
    },
    {
      id: 'REQ-003',
      title: 'Settings & preferences',
      description: 'Operators can adjust basics without leaving the product.',
      status: 'draft',
      priority: 'P2',
      acceptanceCriteria: ['Settings persist across sessions', 'Destructive actions require confirm'],
      screenIds: ['SCR-004'],
      apiIds: [],
      taskIds: ['TASK-003']
    }
  ];

  const screens = [
    {
      id: 'SCR-001',
      name: 'Home',
      description: `Primary surface for ${short}`,
      requirementIds: ['REQ-001'],
      apiIds: ['API-001'],
      taskIds: ['TASK-001'],
      position: { x: 80, y: 80 },
      wireframe: {
        layout: 'app-shell',
        components: [
          {
            id: 'wf-home-bar',
            type: 'app-bar',
            label: short,
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-home-nav',
            type: 'sidebar',
            label: 'Primary nav',
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-home-metrics',
            type: 'metrics-row',
            label: 'Key metrics',
            sampleRows: [
              ['Active workspaces', '128', 'Open'],
              ['Tasks this week', '42', 'On track']
            ],
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-home-cta',
            type: 'primary-button',
            label: 'Get started',
            requirementIds: ['REQ-001']
          }
        ],
        states: {
          default: { banner: null, rows: 4, cta: 'Get started' },
          loading: { banner: `Loading ${short}…`, rows: 0, cta: null },
          empty: { banner: 'Nothing here yet — create your first item.', rows: 0, cta: 'Create' },
          error: { banner: 'Could not load home. Retry.', rows: 0, cta: 'Retry' }
        }
      }
    },
    {
      id: 'SCR-002',
      name: 'Detail',
      description: `Detail view for the core object in ${short}`,
      requirementIds: ['REQ-001'],
      apiIds: ['API-001'],
      taskIds: ['TASK-001'],
      position: { x: 360, y: 80 },
      wireframe: {
        layout: 'split',
        components: [
          {
            id: 'wf-detail-header',
            type: 'header',
            label: 'Record header',
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-detail-form',
            type: 'form',
            label: 'Editable fields',
            example: 'Northwind Studio · Maya Chen',
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-detail-table',
            type: 'table',
            label: 'Related activity',
            sampleRows: [
              ['Proposal sent', 'Tue · Maya', 'Opened'],
              ['Follow-up call', 'Mon · Jordan', 'Logged'],
              ['Note added', 'Fri · Sam', 'New']
            ],
            requirementIds: ['REQ-001']
          }
        ],
        states: {
          default: { banner: null, rows: 3, cta: 'Save' },
          loading: { banner: 'Loading record…', rows: 0, cta: null },
          empty: { banner: 'Select a record to inspect.', rows: 0, cta: null },
          error: { banner: 'Record unavailable.', rows: 0, cta: 'Back' }
        }
      }
    },
    {
      id: 'SCR-003',
      name: 'Onboarding',
      description: 'First-run entry for new workspaces',
      requirementIds: ['REQ-002'],
      apiIds: ['API-002'],
      taskIds: ['TASK-002'],
      position: { x: 80, y: 260 },
      wireframe: {
        layout: 'centered-form',
        components: [
          {
            id: 'wf-onb-title',
            type: 'header',
            label: `Welcome to ${short}`,
            requirementIds: ['REQ-002']
          },
          {
            id: 'wf-onb-input',
            type: 'text-input',
            label: 'Workspace name',
            example: 'Northwind Studio',
            requirementIds: ['REQ-002']
          },
          {
            id: 'wf-onb-cta',
            type: 'primary-button',
            label: 'Continue',
            requirementIds: ['REQ-002']
          }
        ],
        states: {
          default: { banner: null, rows: 3, cta: 'Continue' },
          loading: { banner: 'Creating workspace…', rows: 0, cta: null },
          empty: { banner: null, rows: 0, cta: 'Continue' },
          error: { banner: 'Could not create workspace.', rows: 0, cta: 'Retry' }
        }
      }
    },
    {
      id: 'SCR-004',
      name: 'Settings',
      description: 'Preferences and workspace controls',
      requirementIds: ['REQ-003'],
      apiIds: [],
      taskIds: ['TASK-003'],
      position: { x: 360, y: 260 },
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'wf-set-nav',
            type: 'sidebar',
            label: 'Settings sections',
            requirementIds: ['REQ-003']
          },
          {
            id: 'wf-set-form',
            type: 'form',
            label: 'Preferences',
            example: 'maya@northwind.example · weekly digest on',
            requirementIds: ['REQ-003']
          },
          {
            id: 'wf-set-cta',
            type: 'primary-button',
            label: 'Save changes',
            requirementIds: ['REQ-003']
          }
        ],
        states: {
          default: { banner: null, rows: 3, cta: 'Save changes' },
          loading: { banner: 'Saving…', rows: 0, cta: null },
          empty: { banner: 'No settings available.', rows: 0, cta: null },
          error: { banner: 'Save failed.', rows: 0, cta: 'Retry' }
        }
      }
    },
    {
      id: 'SCR-005',
      name: 'Activity',
      description: 'Timeline of recent actions',
      requirementIds: ['REQ-001'],
      apiIds: ['API-001'],
      taskIds: [],
      position: { x: 640, y: 160 },
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'wf-act-header',
            type: 'header',
            label: 'Activity feed',
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-act-list',
            type: 'list',
            label: 'Recent events',
            sampleRows: [
              ['Maya invited Jordan', 'Today', 'Done'],
              ['Billing trial started', 'Yesterday', 'Active'],
              ['REQ-002 marked ready', 'Mon', 'Open']
            ],
            requirementIds: ['REQ-001']
          },
          {
            id: 'wf-act-card',
            type: 'card',
            label: 'Highlight',
            sampleRows: [
              ['Biggest win', '3 deals closed', 'Active'],
              ['Next focus', 'Invite flow polish', 'Open']
            ],
            requirementIds: ['REQ-001']
          }
        ],
        states: {
          default: { banner: null, rows: 3, cta: null },
          loading: { banner: 'Loading activity…', rows: 0, cta: null },
          empty: { banner: 'No activity yet.', rows: 0, cta: 'Refresh' },
          error: { banner: 'Activity unavailable.', rows: 0, cta: 'Retry' }
        }
      }
    }
  ];

  return {
    id: `preview-${Date.now().toString(36)}`,
    title,
    version: '2.0',
    preview: true,
    legacyAvailable: false,
    upgraded: true,
    brief: {
      vision: idea,
      problem: idea,
      targetUsers: 'Early users exploring this product idea',
      coreValue: idea,
      valueProposition: idea,
      coreGoals: [`Deliver the core job: ${idea.slice(0, 100)}`, 'Keep the first session under 5 minutes'],
      nonGoals: ['Full AI generation (sign in required)', 'Production billing'],
      constraints: ['Interactive preview only — sign in for live AI Spec 2.0'],
      successMetrics: ['User understands the product in one session']
    },
    screens,
    requirements,
    architecture: {
      summary: `Preview architecture for ${short}: browser app → API → datastore.`,
      nodes: [
        { id: 'web', label: 'Web app', kind: 'client' },
        { id: 'api', label: 'API', kind: 'service' },
        { id: 'db', label: 'Database', kind: 'data' }
      ],
      edges: [
        { from: 'web', to: 'api' },
        { from: 'api', to: 'db' }
      ]
    },
    dataModels: [
      {
        id: 'DM-001',
        name: 'PrimaryRecord',
        fields: ['id', 'title', 'status', 'updatedAt']
      }
    ],
    apis: [
      {
        id: 'API-001',
        method: 'GET',
        path: '/api/v1/records',
        summary: `List core records for ${short}`,
        requirementIds: ['REQ-001']
      },
      {
        id: 'API-002',
        method: 'POST',
        path: '/api/v1/workspaces',
        summary: 'Create workspace',
        requirementIds: ['REQ-002']
      }
    ],
    tasks: [
      {
        id: 'TASK-001',
        title: `Implement Home + Detail for ${short}`,
        description: 'Ship SCR-001 and SCR-002 against REQ-001.',
        status: 'todo',
        requirementIds: ['REQ-001'],
        agentBrief: `Build Home and Detail for "${title}" based on: ${idea}`
      },
      {
        id: 'TASK-002',
        title: 'Onboarding entry',
        description: 'Ship SCR-003 workspace entry.',
        status: 'todo',
        requirementIds: ['REQ-002'],
        agentBrief: 'Implement onboarding form and workspace create API.'
      },
      {
        id: 'TASK-003',
        title: 'Settings shell',
        description: 'Ship SCR-004 preferences.',
        status: 'todo',
        requirementIds: ['REQ-003'],
        agentBrief: 'Implement settings form with persist + confirm on destructive actions.'
      }
    ],
    goToMarket: null,
    meta: {
      createdAt: now,
      updatedAt: now,
      previewNotice: 'Interactive preview — sign in to generate your live AI Spec 2.0'
    }
  };
}

/** Demo GTM payload used by offline generate fallback. */
export function createDemoGoToMarket() {
  return {
    generatedAt: new Date().toISOString(),
    positioning: 'The visual-first AI specification workspace for teams shipping with agents.',
    channels: ['Founder-led demos', 'Cursor/Claude Code community', 'SEO for "AI PRD" queries'],
    geoSeo: {
      primaryQueries: [
        'AI app specification generator',
        'visual PRD for vibe coding',
        'agent-ready software spec'
      ],
      contentPillars: [
        'Founder narratives: from idea to agent-ready Spec 2.0',
        'Playbooks for IDE-synced delivery (Cursor, Claude Code, Codex)',
        'Customer stories: shipping MVPs without spec drift'
      ]
    },
    launchPlan: [
      {
        phase: 'Step 1 — Awareness',
        goals: ['Publish a public Spec 2.0 demo'],
        tactics: [
          'Ship /pages/spec-v2.html with 3 clean examples',
          'Record a 90-second Screen Map walkthrough',
          'Seed founder LinkedIn posts on visual specs'
        ]
      },
      {
        phase: 'Step 2 — Activation',
        goals: ['Convert signed-in users to first live generation'],
        tactics: [
          'Inline Sign-In CTA on New Spec 2.0',
          'Honest interactive preview for guests',
          '1-click Open in Control Plane Workspace'
        ]
      },
      {
        phase: 'Step 3 — Retention',
        goals: ['Weekly active workspace sessions'],
        tactics: [
          'Compile Agent Prompt modal with IDE targets',
          'Drift scan reminders in Mission Control',
          'Export Agent Pack (AGENTS.md + .cursor/rules)'
        ]
      }
    ]
  };
}
