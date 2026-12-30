/**
 * Adapt Workspace v2 control-plane templates into Spec 2.0 UI document shape.
 */

import { adaptSpecV2Example } from './example-adapter.js?v=20261228c';
import { getControlPlaneTemplate } from '../../workspace-v2/telemetry/templates-loader.js?v=20261230f';
import { canonicalizeProjectId, isWorkspaceTemplateId } from './handoff-map.js?v=20261228c';

/** Domain-specific architecture + API richness for the three workspace-native templates. */
const DOMAIN_BY_ID = Object.freeze({
  'saas-mvp': {
    architecture: {
      summary: 'LaunchPad multi-tenant SaaS control plane: web app, API, Postgres, Stripe webhooks, and analytics jobs.',
      nodes: [
        {
          id: 'node-web',
          label: 'LaunchPad Web App',
          layer: 'client',
          tech: 'Next.js App Router',
          description: 'Auth-gated /app shell, billing, and activation dashboards.'
        },
        {
          id: 'node-api',
          label: 'LaunchPad API',
          layer: 'backend',
          tech: 'Node.js + Express',
          description: 'Tenants, seats, plans, RBAC, and usage events.'
        },
        {
          id: 'node-db',
          label: 'Primary Database',
          layer: 'data',
          tech: 'PostgreSQL',
          description: 'Workspaces, memberships, subscriptions, and audit log.'
        },
        {
          id: 'node-billing',
          label: 'Stripe + Webhooks',
          layer: 'integration',
          tech: 'Stripe Checkout',
          description: 'Checkout sessions, customer portal, and subscription lifecycle.'
        },
        {
          id: 'node-jobs',
          label: 'Usage Analytics Worker',
          layer: 'jobs',
          tech: 'BullMQ + Redis',
          description: 'Rolls up activation metrics and security activity digests.'
        }
      ],
      edges: [
        { from: 'node-web', to: 'node-api', label: 'Authenticated SaaS API calls', protocol: 'HTTPS/JSON' },
        { from: 'node-api', to: 'node-db', label: 'Read/write tenants and seats', protocol: 'SQL' },
        { from: 'node-api', to: 'node-billing', label: 'Create Checkout + portal sessions', protocol: 'HTTPS' },
        { from: 'node-billing', to: 'node-api', label: 'Subscription webhook events', protocol: 'HTTPS' },
        { from: 'node-api', to: 'node-jobs', label: 'Enqueue usage rollups', protocol: 'Queue' },
        { from: 'node-jobs', to: 'node-db', label: 'Aggregate activation metrics', protocol: 'SQL' }
      ],
      dataModels: [
        {
          name: 'Workspace',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'name', type: 'string', required: true },
            { name: 'planId', type: 'string' },
            { name: 'trialEndsAt', type: 'datetime' },
            { name: 'createdAt', type: 'datetime', required: true }
          ],
          relations: [
            { type: 'has many', to: 'Membership', label: 'seats' },
            { type: 'has one', to: 'Subscription', label: 'billing' }
          ]
        },
        {
          name: 'Membership',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'workspaceId', type: 'uuid', required: true },
            { name: 'userId', type: 'uuid', required: true },
            { name: 'role', type: 'enum', required: true },
            { name: 'invitedAt', type: 'datetime' }
          ],
          relations: [
            { type: 'belongs to', to: 'Workspace', label: 'tenant' },
            { type: 'belongs to', to: 'User', label: 'member' }
          ]
        },
        {
          name: 'Subscription',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'workspaceId', type: 'uuid', required: true },
            { name: 'stripeCustomerId', type: 'string' },
            { name: 'status', type: 'enum', required: true },
            { name: 'currentPeriodEnd', type: 'datetime' }
          ],
          relations: [{ type: 'belongs to', to: 'Workspace', label: 'tenant' }]
        },
        {
          name: 'UsageEvent',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'workspaceId', type: 'uuid', required: true },
            { name: 'name', type: 'string', required: true },
            { name: 'props', type: 'json' },
            { name: 'occurredAt', type: 'datetime', required: true }
          ],
          relations: [{ type: 'belongs to', to: 'Workspace', label: 'tenant' }]
        }
      ]
    },
    apiContract: {
      basePath: '/api/v2/launchpad',
      authScheme: 'Bearer JWT',
      endpoints: [
        {
          id: 'API-001',
          method: 'POST',
          path: '/auth/signup',
          summary: 'Email or Google signup → pending verification',
          auth: 'public',
          requirementIds: ['REQ-001']
        },
        {
          id: 'API-002',
          method: 'POST',
          path: '/workspaces',
          summary: 'Provision a multi-tenant workspace on first login',
          requirementIds: ['REQ-002']
        },
        {
          id: 'API-003',
          method: 'POST',
          path: '/billing/checkout',
          summary: 'Create Stripe Checkout for plan upgrade',
          requirementIds: ['REQ-003']
        },
        {
          id: 'API-004',
          method: 'POST',
          path: '/public/stripe/webhooks',
          summary: 'Stripe subscription lifecycle webhooks',
          auth: 'public',
          requirementIds: ['REQ-003']
        },
        {
          id: 'API-005',
          method: 'GET',
          path: '/analytics/activation',
          summary: 'Activation funnel metrics for the workspace',
          requirementIds: ['REQ-004']
        },
        {
          id: 'API-006',
          method: 'PUT',
          path: '/memberships/:id/role',
          summary: 'Update seat RBAC role',
          requirementIds: ['REQ-005']
        },
        {
          id: 'API-007',
          method: 'GET',
          path: '/security/activity',
          summary: 'Security activity log for admins',
          requirementIds: ['REQ-006']
        },
        {
          id: 'API-008',
          method: 'GET',
          path: '/public/share/:token',
          summary: 'Public read-only share fetch',
          auth: 'public',
          requirementIds: ['REQ-001']
        }
      ]
    },
    goToMarketFallback: {
      positioning:
        'The Control-Plane-ready B2B SaaS starter for founders who want auth, billing, and activation metrics before the first paid seat.',
      icp: {
        title: 'Seed-stage B2B SaaS founders (2–15)',
        buyerPersona: 'Technical founder shipping an internal-tools or workflow product to SMB operators',
        firmographics: ['Pre-seed to Series A', 'ACV $1k–$25k', 'Selling to SMB operators']
      },
      acquisitionChannels: [
        'Indie Hackers + founder Twitter/LinkedIn builds-in-public',
        'Product Hunt launch with Stripe trial CTA',
        'Partnerships with fractional CTOs and accelerators'
      ],
      seoGeoKeywordThemes: [
        'multi-tenant SaaS starter kit',
        'Stripe Checkout SaaS boilerplate',
        'B2B SaaS activation metrics dashboard'
      ],
      contentPillars: [
        'Time-to-first-paid-seat playbooks',
        'RBAC + tenant isolation patterns',
        'Spec-to-IDE agent workflows for SaaS MVPs'
      ],
      launchChecklist: [
        {
          phase: 'Step 1 — Launch prep',
          goals: ['Ship Checkout + trial'],
          tactics: ['Record 90s auth→billing demo', 'Publish webhook docs']
        },
        {
          phase: 'Step 2 — Demand',
          goals: ['Seed waitlist'],
          tactics: ['10 ICP founder interviews', 'Indie Hackers launch thread']
        },
        {
          phase: 'Step 3 — Convert',
          goals: ['First paid cohort'],
          tactics: ['Founder onboarding calls', 'Activation email sequence']
        }
      ]
    }
  },
  'mobile-app': {
    architecture: {
      summary: 'Habitide mobile companion: React Native client, sync API, Postgres, offline queue worker, and notification scheduler.',
      nodes: [
        {
          id: 'node-mobile',
          label: 'Habitide Mobile',
          layer: 'client',
          tech: 'React Native',
          description: 'Habit create/log screens with offline-first cache.'
        },
        {
          id: 'node-api',
          label: 'Habitide Sync API',
          layer: 'backend',
          tech: 'Node.js + Express',
          description: 'Idempotent habit sync, streaks, and consent-gated insights.'
        },
        {
          id: 'node-db',
          label: 'Primary Database',
          layer: 'data',
          tech: 'PostgreSQL',
          description: 'Habits, logs, streaks, consents, and export jobs.'
        },
        {
          id: 'node-queue',
          label: 'Offline Sync Worker',
          layer: 'jobs',
          tech: 'BullMQ + Redis',
          description: 'Replays offline queues with idempotent keys.'
        },
        {
          id: 'node-notify',
          label: 'Notification Scheduler',
          layer: 'jobs',
          tech: 'APNs / FCM',
          description: 'Quiet-hours-aware local/push reminders.'
        }
      ],
      edges: [
        { from: 'node-mobile', to: 'node-api', label: 'Authenticated habit sync', protocol: 'HTTPS/JSON' },
        { from: 'node-api', to: 'node-db', label: 'Persist habits and streaks', protocol: 'SQL' },
        { from: 'node-mobile', to: 'node-queue', label: 'Enqueue offline mutations', protocol: 'Queue' },
        { from: 'node-queue', to: 'node-api', label: 'Replay idempotent batches', protocol: 'HTTPS' },
        { from: 'node-api', to: 'node-notify', label: 'Schedule quiet-hours nudges', protocol: 'Queue' },
        { from: 'node-notify', to: 'node-mobile', label: 'Push / local reminders', protocol: 'Push' }
      ],
      dataModels: [
        {
          name: 'Habit',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'userId', type: 'uuid', required: true },
            { name: 'title', type: 'string', required: true },
            { name: 'cadence', type: 'enum', required: true },
            { name: 'quietHours', type: 'json' }
          ],
          relations: [
            { type: 'has many', to: 'HabitLog', label: 'logs' },
            { type: 'has one', to: 'Streak', label: 'current streak' }
          ]
        },
        {
          name: 'HabitLog',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'habitId', type: 'uuid', required: true },
            { name: 'loggedAt', type: 'datetime', required: true },
            { name: 'clientMutationId', type: 'string', required: true },
            { name: 'source', type: 'enum' }
          ],
          relations: [{ type: 'belongs to', to: 'Habit', label: 'habit' }]
        },
        {
          name: 'Streak',
          fields: [
            { name: 'habitId', type: 'uuid', required: true },
            { name: 'currentCount', type: 'number', required: true },
            { name: 'bestCount', type: 'number' },
            { name: 'recoveredAt', type: 'datetime' }
          ],
          relations: [{ type: 'belongs to', to: 'Habit', label: 'habit' }]
        },
        {
          name: 'Consent',
          fields: [
            { name: 'userId', type: 'uuid', required: true },
            { name: 'insightsOptIn', type: 'boolean', required: true },
            { name: 'updatedAt', type: 'datetime', required: true }
          ],
          relations: [{ type: 'belongs to', to: 'User', label: 'owner' }]
        }
      ]
    },
    apiContract: {
      basePath: '/api/v2/habitide',
      authScheme: 'Bearer JWT',
      endpoints: [
        {
          id: 'API-001',
          method: 'POST',
          path: '/habits',
          summary: 'Create a habit with cadence and quiet hours',
          requirementIds: ['REQ-001']
        },
        {
          id: 'API-002',
          method: 'POST',
          path: '/habits/:id/logs',
          summary: 'Log a habit completion (idempotent clientMutationId)',
          requirementIds: ['REQ-002']
        },
        {
          id: 'API-003',
          method: 'POST',
          path: '/sync/batch',
          summary: 'Replay offline mutation batch',
          requirementIds: ['REQ-002']
        },
        {
          id: 'API-004',
          method: 'GET',
          path: '/habits/:id/streak',
          summary: 'Current streak + recovery coaching copy',
          requirementIds: ['REQ-003']
        },
        {
          id: 'API-005',
          method: 'PUT',
          path: '/consents/insights',
          summary: 'Consent-gated insights opt-in',
          requirementIds: ['REQ-004']
        },
        {
          id: 'API-006',
          method: 'POST',
          path: '/notifications/schedule',
          summary: 'Schedule quiet-hours-aware reminders',
          requirementIds: ['REQ-005']
        },
        {
          id: 'API-007',
          method: 'POST',
          path: '/account/export',
          summary: 'Request account data export',
          requirementIds: ['REQ-006']
        },
        {
          id: 'API-008',
          method: 'DELETE',
          path: '/account',
          summary: 'Hard-delete account and habit data',
          requirementIds: ['REQ-006']
        },
        {
          id: 'API-009',
          method: 'GET',
          path: '/public/share/:token',
          summary: 'Public read-only share fetch',
          auth: 'public',
          requirementIds: ['REQ-001']
        }
      ]
    },
    goToMarketFallback: {
      positioning:
        'The habit companion that coaches recovery without nagging — offline-first logging with consent-gated insights.',
      icp: {
        title: 'Health-conscious professionals 25–45',
        buyerPersona: 'Busy professional rebuilding habits after burnout who wants coaching, not shame',
        firmographics: ['Consumer subscription', 'iOS + Android', 'English-first markets']
      },
      acquisitionChannels: [
        'App Store featuring + TestFlight waitlist',
        'Creator partnerships with habit/productivity YouTubers',
        'Reddit r/getdisciplined and r/Habitica adjacent communities'
      ],
      seoGeoKeywordThemes: [
        'offline habit tracker app',
        'streak recovery coaching',
        'quiet hours habit reminders'
      ],
      contentPillars: [
        'Streak recovery without shame',
        'Offline-first mobile UX patterns',
        'Consent-first health insights'
      ],
      launchChecklist: [
        {
          phase: 'Step 1 — Launch prep',
          goals: ['Ship offline queue'],
          tactics: ['Record offline→sync demo', 'Privacy policy for insights']
        },
        {
          phase: 'Step 2 — Demand',
          goals: ['Seed waitlist'],
          tactics: ['Creator seeding kit', 'App Store screenshots A/B']
        },
        {
          phase: 'Step 3 — Convert',
          goals: ['Trial → paid'],
          tactics: ['Soft paywall after day 7', 'Export CTA for trust']
        }
      ]
    }
  },
  'ai-agent-tool': {
    architecture: {
      summary: 'ReviewerMCP: MCP server for IDE agents, requirement-grounded review, drift reporter, and GitHub Action bridge.',
      nodes: [
        {
          id: 'node-ide',
          label: 'IDE Agents',
          layer: 'client',
          tech: 'Cursor / Claude / Codex',
          description: 'Consumes MCP tools with scoped IDE tokens.'
        },
        {
          id: 'node-mcp',
          label: 'ReviewerMCP Server',
          layer: 'backend',
          tech: 'MCP + Node.js',
          description: 'Tool schemas for review, drift, and next-task launch.'
        },
        {
          id: 'node-api',
          label: 'Control Plane API',
          layer: 'backend',
          tech: 'Node.js + Express',
          description: 'Requirements, tasks, and proposal snapshots.'
        },
        {
          id: 'node-db',
          label: 'Primary Database',
          layer: 'data',
          tech: 'PostgreSQL',
          description: 'REQ/TASK graph, drift alerts, and review findings.'
        },
        {
          id: 'node-ci',
          label: 'GitHub Action Bridge',
          layer: 'integration',
          tech: 'GitHub Actions',
          description: 'CI template that posts requirement-grounded reviews.'
        }
      ],
      edges: [
        { from: 'node-ide', to: 'node-mcp', label: 'MCP tool calls (scoped token)', protocol: 'MCP' },
        { from: 'node-mcp', to: 'node-api', label: 'Fetch REQs + write findings', protocol: 'HTTPS/JSON' },
        { from: 'node-api', to: 'node-db', label: 'Persist drift and reviews', protocol: 'SQL' },
        { from: 'node-ci', to: 'node-mcp', label: 'CI review job invoke', protocol: 'HTTPS' },
        { from: 'node-mcp', to: 'node-ide', label: 'Next agent task prompts', protocol: 'MCP' }
      ],
      dataModels: [
        {
          name: 'ReviewFinding',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'requirementId', type: 'string', required: true },
            { name: 'severity', type: 'enum', required: true },
            { name: 'summary', type: 'string', required: true },
            { name: 'filePath', type: 'string' }
          ],
          relations: [
            { type: 'belongs to', to: 'Requirement', label: 'grounds' },
            { type: 'has many', to: 'DriftAlert', label: 'may open' }
          ]
        },
        {
          name: 'DriftAlert',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'requirementId', type: 'string', required: true },
            { name: 'severity', type: 'enum', required: true },
            { name: 'summary', type: 'string', required: true },
            { name: 'status', type: 'enum', required: true }
          ],
          relations: [{ type: 'belongs to', to: 'Requirement', label: 'target' }]
        },
        {
          name: 'IdeToken',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'workspaceId', type: 'uuid', required: true },
            { name: 'scopes', type: 'json', required: true },
            { name: 'expiresAt', type: 'datetime', required: true }
          ],
          relations: [{ type: 'belongs to', to: 'Workspace', label: 'tenant' }]
        },
        {
          name: 'AgentTaskLaunch',
          fields: [
            { name: 'id', type: 'uuid', required: true },
            { name: 'taskId', type: 'string', required: true },
            { name: 'ide', type: 'enum', required: true },
            { name: 'promptHash', type: 'string' },
            { name: 'launchedAt', type: 'datetime', required: true }
          ],
          relations: [{ type: 'belongs to', to: 'Task', label: 'task' }]
        }
      ]
    },
    apiContract: {
      basePath: '/api/v2/reviewer-mcp',
      authScheme: 'Bearer IDE token',
      endpoints: [
        {
          id: 'API-001',
          method: 'POST',
          path: '/mcp/tools/list',
          summary: 'List MCP tool schemas for the IDE',
          requirementIds: ['REQ-001']
        },
        {
          id: 'API-002',
          method: 'POST',
          path: '/auth/ide-token',
          summary: 'Mint scoped IDE token',
          requirementIds: ['REQ-002']
        },
        {
          id: 'API-003',
          method: 'POST',
          path: '/reviews/requirement-grounded',
          summary: 'Run requirement-grounded code review',
          requirementIds: ['REQ-003']
        },
        {
          id: 'API-004',
          method: 'POST',
          path: '/drift/report',
          summary: 'Publish drift alert from review findings',
          requirementIds: ['REQ-004']
        },
        {
          id: 'API-005',
          method: 'POST',
          path: '/tasks/next/launch',
          summary: 'Compile and launch next agent task prompt',
          requirementIds: ['REQ-005']
        },
        {
          id: 'API-006',
          method: 'POST',
          path: '/public/github/action',
          summary: 'GitHub Action webhook entry for CI reviews',
          auth: 'public',
          requirementIds: ['REQ-006']
        },
        {
          id: 'API-007',
          method: 'GET',
          path: '/reviews/:id',
          summary: 'Fetch review finding detail',
          requirementIds: ['REQ-003']
        },
        {
          id: 'API-008',
          method: 'GET',
          path: '/public/share/:token',
          summary: 'Public read-only share fetch',
          auth: 'public',
          requirementIds: ['REQ-001']
        }
      ]
    },
    goToMarketFallback: {
      positioning:
        'Requirement-grounded AI code review for teams whose agents must implement against an approved Spec — not style nits.',
      icp: {
        title: 'Product-engineering teams using Cursor/Claude (5–40)',
        buyerPersona: 'Eng manager or staff engineer who owns Spec↔PR fidelity and agent workflows',
        firmographics: ['Series A–C SaaS', 'GitHub-centric', 'Already using AI coding agents']
      },
      acquisitionChannels: [
        'GitHub Marketplace Action listing',
        'Cursor / MCP directory featuring',
        'DevRel demos at AI eng meetups'
      ],
      seoGeoKeywordThemes: [
        'requirement grounded code review',
        'MCP code review server',
        'spec drift detection for AI agents'
      ],
      contentPillars: [
        'Spec drift narratives from real PRs',
        'MCP tool design for IDE agents',
        'CI + IDE dual-path review'
      ],
      launchChecklist: [
        {
          phase: 'Step 1 — Launch prep',
          goals: ['Ship MCP schemas'],
          tactics: ['Publish Action template', 'Record IDE review demo']
        },
        {
          phase: 'Step 2 — Demand',
          goals: ['Seed design partners'],
          tactics: ['5 staff-eng design partners', 'MCP directory submission']
        },
        {
          phase: 'Step 3 — Convert',
          goals: ['Team seats'],
          tactics: ['Team token plans', 'Drift dashboard landing page']
        }
      ]
    }
  }
});

const TASK_ESTIMATES_BY_ID = Object.freeze({
  'saas-mvp': {
    'TASK-001': '5h',
    'TASK-002': '8h',
    'TASK-003': '6h',
    'TASK-004': '5h',
    'TASK-005': '4h',
    'TASK-006': '3h'
  },
  'mobile-app': {
    'TASK-001': '6h',
    'TASK-002': '8h',
    'TASK-003': '5h',
    'TASK-004': '4h',
    'TASK-005': '4h',
    'TASK-006': '3h'
  },
  'ai-agent-tool': {
    'TASK-001': '6h',
    'TASK-002': '4h',
    'TASK-003': '8h',
    'TASK-004': '5h',
    'TASK-005': '4h',
    'TASK-006': '3h'
  }
});

/**
 * @param {object} template
 * @returns {object}
 */
export function adaptWorkspaceTemplateToSpecExample(template) {
  if (!template || typeof template !== 'object') {
    throw new Error('adaptWorkspaceTemplateToSpecExample requires a template');
  }

  const overview = template.overview || {};
  const requirements = Array.isArray(template.requirements) ? template.requirements : [];
  const tasks = Array.isArray(template.tasks) ? template.tasks : [];
  const domain = DOMAIN_BY_ID[template.id] || null;
  const estimateMap = TASK_ESTIMATES_BY_ID[template.id] || {};

  const screens = [
    {
      id: 'SCR-001',
      name: 'Mission Control',
      purpose: 'Requirement coverage, drift, and IDE proposals',
      requirementIds: requirements.slice(0, 2).map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-mc-header',
            type: 'app-bar',
            label: template.title || template.name || 'Workspace',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          },
          {
            id: 'cmp-mc-kpi',
            type: 'metrics',
            label: 'Coverage · Drift · Tasks',
            sampleRows: [
              ['Coverage 86%', '2 drift alerts', 'Watch'],
              ['Next task', 'IDE sync', 'Open']
            ],
            requirementIds: requirements.slice(0, 2).map((r) => r.id)
          },
          {
            id: 'cmp-mc-table',
            type: 'table',
            label: 'Requirements coverage',
            sampleRows: [
              ['REQ-001 Workspace seats', 'Covered · 2 tasks', 'Ready'],
              ['REQ-002 Billing trial', 'Partial · 1 gap', 'In progress'],
              ['REQ-003 Invite flow', 'Covered', 'Ready']
            ],
            requirementIds: requirements.map((r) => r.id).slice(0, 3)
          }
        ]
      }
    },
    {
      id: 'SCR-002',
      name: 'Requirements board',
      purpose: 'Living REQ catalog with acceptance criteria',
      requirementIds: requirements.map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-req-list',
            type: 'card',
            label: 'Requirements',
            sampleRows: [
              ['REQ-001 Seats & roles', 'Must · Ready', 'Active'],
              ['REQ-002 Trial billing', 'Must · In progress', 'Open'],
              ['REQ-004 Audit log', 'Should · Draft', 'Open']
            ],
            requirementIds: requirements.slice(0, 2).map((r) => r.id)
          },
          {
            id: 'cmp-req-form',
            type: 'form',
            label: 'Acceptance criteria',
            example: 'User can invite 5 teammates on trial',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          }
        ]
      }
    },
    {
      id: 'SCR-003',
      name: 'Connect IDE',
      purpose: 'Cursor / Claude / Codex install + project rules',
      requirementIds: requirements.slice(0, 1).map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-ide-cta',
            type: 'button',
            label: 'Install in Cursor',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          },
          {
            id: 'cmp-ide-token',
            type: 'form',
            label: 'Scoped IDE token',
            example: 'ws_live_northwind_demo',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          }
        ]
      }
    }
  ];

  const defaultArchitecture = {
    summary: `${template.title || template.id} control-plane architecture`,
    nodes: [
      { id: 'node-web', label: 'Web App', layer: 'frontend' },
      { id: 'node-api', label: 'API', layer: 'service' },
      { id: 'node-db', label: 'Database', layer: 'data' },
      { id: 'node-ide', label: 'IDE Agents', layer: 'integration' }
    ],
    edges: [
      { from: 'node-web', to: 'node-api', label: 'HTTPS', protocol: 'HTTPS' },
      { from: 'node-api', to: 'node-db', label: 'SQL', protocol: 'SQL' },
      { from: 'node-ide', to: 'node-api', label: 'MCP', protocol: 'MCP' }
    ],
    dataModels: [
      {
        name: 'Requirement',
        fields: ['id', 'title', 'status', 'priority', 'updatedAt'],
        relations: ['has many Task']
      },
      {
        name: 'Task',
        fields: ['id', 'title', 'status', 'requirementId', 'estimate'],
        relations: ['belongs to Requirement']
      }
    ]
  };

  const defaultApi = {
    basePath: `/api/v2/workspace/${template.id}`,
    authScheme: 'Bearer JWT',
    endpoints: [
      {
        id: 'API-001',
        method: 'GET',
        path: '/requirements',
        summary: 'List living requirements',
        requirementIds: requirements.slice(0, 1).map((r) => r.id)
      },
      {
        id: 'API-002',
        method: 'POST',
        path: '/public/share/:token',
        summary: 'Public read-only share fetch',
        auth: 'public',
        requirementIds: requirements.slice(0, 1).map((r) => r.id)
      }
    ]
  };

  const goToMarket =
    template.goToMarket ||
    overview.goToMarket ||
    domain?.goToMarketFallback ||
    null;

  const example = {
    id: template.id,
    schemaVersion: '2.0',
    title: template.title || template.name || template.id,
    tagline: template.subtitle || template.shortDesc || '',
    category: template.category || 'Control Plane',
    defaultView: 'brief_map',
    catalogKind: 'workspace-template',
    templateId: template.id,
    brief: {
      problem: overview.problem || '',
      targetUsers: overview.targetAudience || '',
      valueProposition: overview.coreValueProp || '',
      coreGoals: Array.isArray(overview.successMetrics)
        ? overview.successMetrics.slice(0, 4)
        : [],
      nonGoals: Array.isArray(overview.nonGoals) ? overview.nonGoals : [],
      successMetrics: Array.isArray(overview.successMetrics) ? overview.successMetrics : []
    },
    requirements: requirements.map((req) => ({
      id: req.id,
      title: req.title,
      description: req.description || '',
      priority: mapPriority(req.priority),
      state: req.state || req.status || 'draft',
      acceptanceCriteria: Array.isArray(req.acceptanceCriteria) ? req.acceptanceCriteria : [],
      screenIds: ['SCR-001', 'SCR-002'],
      apiIds: [],
      taskIds: tasks
        .filter((t) => (t.reqIds || t.requirementIds || []).includes(req.id))
        .map((t) => t.id)
    })),
    screens,
    architecture: domain?.architecture || defaultArchitecture,
    apiContract: domain?.apiContract || defaultApi,
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description || '',
      status: task.status || 'todo',
      estimate: task.estimate || estimateMap[task.id] || null,
      requirementIds: task.requirementIds || task.reqIds || [],
      agentPrompt: task.agentPrompt || ''
    })),
    goToMarket
  };

  return adaptSpecV2Example(example);
}

/**
 * @param {string|null|undefined} priority
 */
function mapPriority(priority) {
  const raw = String(priority || '').toLowerCase();
  if (raw === 'must' || raw === 'should' || raw === 'could') return raw;
  if (raw === 'p0' || raw === '0' || raw === 'high') return 'must';
  if (raw === 'p1' || raw === '1' || raw === 'medium') return 'should';
  if (raw === 'p2' || raw === '2' || raw === 'low') return 'could';
  return 'should';
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getWorkspaceTemplateAsSpec(id) {
  const canonical = canonicalizeProjectId(id);
  if (!isWorkspaceTemplateId(canonical)) return null;
  const template = getControlPlaneTemplate(canonical);
  if (!template) return null;
  return adaptWorkspaceTemplateToSpecExample(template);
}
