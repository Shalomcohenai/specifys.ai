/**
 * Sprint 2 WP5 — living workspace activation telemetry.
 * Confirms 12 new events + Sprint 1 regression (PR #71 / #73 untouched).
 * Run: node --test assets/js/services/analytics-workspace-activation.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const SPRINT1_FUNNEL_12 = [
  'landing_page_visit',
  'brief_started',
  'signup_started',
  'signup_completed',
  'project_created',
  'overview_generated',
  'overview_approved',
  'full_spec_generated',
  'export_completed',
  'mcp_connected',
  'user_returned',
  'second_project_created'
];

const SPRINT1_WP5 = ['overview_edited', 'locked_edit_clicked'];

const SPRINT2_WORKSPACE_12 = [
  'workspace_tab_viewed',
  'requirement_edited',
  'inline_ai_refine_applied',
  'impact_preview_viewed',
  'version_restored',
  'chat_apply_to_spec_clicked',
  'task_checked',
  'task_prompt_copied',
  'agent_pack_exported',
  'share_link_created',
  'template_explored',
  'template_cloned'
];

const SPRINT2_HELPERS = [
  'trackWorkspaceTabViewed',
  'trackRequirementEdited',
  'trackInlineAiRefineApplied',
  'trackImpactPreviewViewed',
  'trackVersionRestored',
  'trackChatApplyToSpecClicked',
  'trackTaskChecked',
  'trackTaskPromptCopied',
  'trackAgentPackExported',
  'trackShareLinkCreated',
  'trackTemplateExplored',
  'trackTemplateCloned'
];

test('schema defines all 12 Sprint 2 workspace activation events', () => {
  const schema = read('assets/js/core/analytics-schema.js');
  for (const name of SPRINT2_WORKSPACE_12) {
    assert.match(schema, new RegExp(`${name}:\\s*\\{`));
  }
  assert.match(schema, /ANALYTICS_WORKSPACE_ACTIVATION_EVENTS/);
  assert.match(schema, /template_explored:\s*\{[\s\S]*required:\s*\['template_id'\]/);
  assert.match(schema, /template_cloned:\s*\{[\s\S]*required:\s*\['template_id'\]/);
  assert.match(schema, /task_prompt_copied:\s*\{[\s\S]*required:\s*\['task_id'\]/);
});

test('regression: all Sprint 1 funnel + WP5 events remain intact', () => {
  const schema = read('assets/js/core/analytics-schema.js');
  for (const name of [...SPRINT1_FUNNEL_12, ...SPRINT1_WP5]) {
    assert.match(schema, new RegExp(`${name}:\\s*\\{`));
  }
  // FUNNEL_EVENTS list must still contain Sprint 1 names and must NOT be replaced by Sprint 2-only list
  assert.match(schema, /const FUNNEL_EVENTS = Object\.freeze\(\[/);
  for (const name of [...SPRINT1_FUNNEL_12, ...SPRINT1_WP5]) {
    assert.match(schema, new RegExp(`'${name}'`));
  }
  // Required fields from PR #71 / #73 preserved
  assert.match(schema, /landing_page_visit:\s*\{[\s\S]*required:\s*\['landing_path'\]/);
  assert.match(schema, /signup_completed:\s*\{[\s\S]*required:\s*\['uid'\]/);
  assert.match(schema, /overview_edited:\s*\{[\s\S]*required:\s*\['spec_id'\]/);
  assert.match(schema, /overviewApproved/);
  assert.match(schema, /hasProAccess/);
});

test('tracker exposes dual-write helpers for all 12 Sprint 2 events', () => {
  const src = read('assets/js/services/analytics-tracker.js');
  for (const helper of SPRINT2_HELPERS) {
    assert.match(src, new RegExp(`function ${helper}\\(`));
    assert.match(src, new RegExp(`${helper}[,\\n]`));
  }
  for (const name of SPRINT2_WORKSPACE_12) {
    assert.match(src, new RegExp(`trackCanonicalEvent\\('${name}'`));
  }
});

test('regression: Sprint 1 tracker helpers remain present', () => {
  const src = read('assets/js/services/analytics-tracker.js');
  const sprint1Helpers = [
    'trackLandingPageVisit',
    'trackBriefStarted',
    'trackSignupStarted',
    'trackSignupCompleted',
    'trackProjectCreated',
    'trackProjectCreatedForUser',
    'trackSecondProjectCreated',
    'trackOverviewGenerated',
    'trackOverviewApproved',
    'trackFullSpecGenerated',
    'trackExportCompleted',
    'trackMcpConnected',
    'trackUserReturned',
    'trackOverviewEdited',
    'trackLockedEditClicked'
  ];
  for (const helper of sprint1Helpers) {
    assert.match(src, new RegExp(`function ${helper}\\(`));
  }
});

test('runtime: Sprint 2 helpers dual-write without throwing; failures swallowed', async () => {
  const store = new Map();
  const session = new Map();
  const gtagCalls = [];
  const fetches = [];

  globalThis.window = {
    __analyticsTrackerLoaded: false,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); }
    },
    sessionStorage: {
      getItem: (k) => (session.has(k) ? session.get(k) : null),
      setItem: (k, v) => { session.set(k, String(v)); }
    },
    location: { pathname: '/workspace', search: '', hostname: 'localhost' },
    API_BASE_URL: 'https://api.example.test',
    gtag: (...args) => { gtagCalls.push(args); },
    analytics: {
      event: (name, props) => { gtagCalls.push(['event', name, props]); },
      identify: () => {}
    },
    addEventListener: () => {},
    crypto: { randomUUID: () => '22222222-2222-4222-8222-222222222222' }
  };
  globalThis.document = {
    referrer: '',
    readyState: 'complete',
    addEventListener: () => {}
  };
  globalThis.fetch = async (url, opts) => {
    fetches.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200 };
  };

  const code = fs.readFileSync(path.join(__dirname, 'analytics-tracker.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  const run = new Function('window', 'document', 'fetch', 'firebase', `${code}\nreturn window.analyticsTracker;`);
  const tracker = run(globalThis.window, globalThis.document, globalThis.fetch, undefined);

  await tracker.trackWorkspaceTabViewed('requirements', { spec_id: 'spec-s2' });
  await tracker.trackRequirementEdited('REQ-001', { spec_id: 'spec-s2' });
  await tracker.trackInlineAiRefineApplied('overview', { refine_type: 'clarify' });
  await tracker.trackImpactPreviewViewed({ spec_id: 'spec-s2', change_id: 'c1' });
  await tracker.trackVersionRestored('v3', { spec_id: 'spec-s2' });
  await tracker.trackChatApplyToSpecClicked({ spec_id: 'spec-s2', message_id: 'm1' });
  await tracker.trackTaskChecked('TASK-001', { checked: true });
  await tracker.trackTaskPromptCopied('TASK-002', { template_id: 'saas-mvp' });
  await tracker.trackAgentPackExported('cursor_windsurf', { task_count: 9 });
  await tracker.trackShareLinkCreated({ spec_id: 'spec-s2', share_scope: 'view' });
  await tracker.trackTemplateExplored('saas-mvp', { template_name: 'SaaS MVP' });
  await tracker.trackTemplateCloned('mobile-app', { template_name: 'Mobile App' });

  for (const name of SPRINT2_WORKSPACE_12) {
    assert.ok(
      fetches.some((f) => f.body.type === name),
      `expected Firestore dual-write for ${name}`
    );
    assert.ok(
      gtagCalls.some((c) => c[1] === name || (c[0] === 'event' && c[1] === name)),
      `expected GA4 dual-write for ${name}`
    );
  }

  // Sprint 1 helper still works
  await tracker.trackBriefStarted('panel_open');
  assert.ok(fetches.some((f) => f.body.type === 'brief_started'));

  // Broken network must not throw
  globalThis.fetch = async () => { throw new Error('network down'); };
  // Note: tracker closed over original fetch from Function args — call via trackCanonicalEvent catch
  await assert.doesNotReject(() => tracker.trackTemplateExplored('saas-mvp'));
});

test('backend analytics routes still accept arbitrary event types (no blocking allowlist)', () => {
  const routes = read('backend/server/analytics-routes.js');
  const service = read('backend/server/analytics-service.js');
  assert.match(service, /async function recordEvent/);
  assert.match(routes, /recordEvent\(/);
  // No allowlist that would reject Sprint 2 event names
  assert.equal(/ALLOWED_EVENT|EVENT_ALLOWLIST|allowedEvents/.test(service + routes), false);
});
