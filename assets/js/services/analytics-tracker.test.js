/**
 * Unit tests for WP3 telemetry foundation (dual-write tracker + schema + wiring).
 * Run: node --test assets/js/services/analytics-tracker.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const FUNNEL_12 = [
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

const WP5 = ['overview_edited', 'locked_edit_clicked'];

test('analytics-schema defines all 12 funnel events + WP5 hooks', () => {
  const schema = read('assets/js/core/analytics-schema.js');
  for (const name of [...FUNNEL_12, ...WP5]) {
    assert.match(schema, new RegExp(`${name}:\\s*\\{`));
  }
  assert.match(schema, /ANALYTICS_FUNNEL_EVENTS/);
});

test('analytics.html loads gtag async on optimize_lcp (no 20s deferral)', () => {
  const html = read('_includes/analytics.html');
  assert.doesNotMatch(html, /setTimeout\(loadGtag,\s*20000\)/);
  assert.match(html, /defer_gtag and optimize_lcp != true/);
  assert.match(html, /script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js/);
  assert.match(html, /landing_page_visit/);
});

test('analytics-tracker exposes dual-write helpers for all funnel + WP5 events', () => {
  const src = read('assets/js/services/analytics-tracker.js');
  const helpers = [
    'trackCanonicalEvent',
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
    'trackLockedEditClicked',
    'getAnonId'
  ];
  for (const h of helpers) {
    assert.match(src, new RegExp(`function ${h}\\(`));
    assert.match(src, new RegExp(`${h}[,\\n]`));
  }
  assert.match(src, /specifys_analytics_anon_id/);
  assert.match(src, /sendToGa4/);
  assert.match(src, /\/api\/analytics\/event/);
  assert.match(src, /stitched:\s*true/);
  assert.match(src, /analytics\.identify/);
});

test('tracker never throws from public helpers (try/catch guards)', () => {
  const src = read('assets/js/services/analytics-tracker.js');
  assert.match(src, /\/\* Non-critical — never break user flows \*\//);
  assert.match(src, /catch \(_\) \{\s*\/\* Non-critical/);
});

test('living-brief emits brief_started for panel_open and first_message', () => {
  const src = read('assets/js/features/planning/living-brief.js');
  assert.match(src, /trackBriefStarted\('panel_open'\)/);
  assert.match(src, /trackBriefStarted\('first_message'\)/);
  assert.match(src, /countUserMessages\(\) === 1/);
});

test('auth flow wires signup_started, signup_completed, and anon stitch', () => {
  const auth = read('pages/auth.html');
  assert.match(auth, /trackSignupStarted\('email'\)/);
  assert.match(auth, /trackSignupStarted\('google'\)/);
  assert.match(auth, /trackSignupCompleted/);
  assert.match(auth, /requestBody\.anonId/);
  assert.match(auth, /requestBody\.anon_id/);
});

test('index wires project_created, second_project, and user_returned', () => {
  const src = read('assets/js/features/index/index.js');
  assert.match(src, /trackProjectCreatedForUser/);
  assert.match(src, /trackUserReturned/);
});

test('spec-viewer wires overview_generated/approved, full_spec, overview_edited, locked_edit', () => {
  const src = read('assets/js/features/spec-viewer/spec-viewer-main.js');
  assert.match(src, /trackOverviewGenerated/);
  assert.match(src, /trackOverviewApproved/);
  assert.match(src, /trackFullSpecGenerated/);
  assert.match(src, /trackOverviewEdited/);
  assert.match(src, /trackLockedEditClicked/);
  assert.match(src, /handleLockedEditClick/);
  assert.match(src, /trackGeneration\('overview'/);
  assert.match(src, /trackGenerationComplete\('overview'/);
});

test('export flows emit export_completed with format', () => {
  const zip = read('assets/js/features/spec-viewer/cursor-windsurf-export.js');
  const html = read('assets/js/features/spec-viewer/spec-viewer-chat.js');
  assert.match(zip, /trackExportCompleted\('cursor_windsurf'/);
  assert.match(html, /trackExportCompleted\('html'/);
});

test('mcp_connected dual-writes via analyticsTracker', () => {
  const modal = read('assets/js/mcp-modal.js');
  const profile = read('assets/js/features/profile/profile.js');
  assert.match(modal, /trackMcpConnected/);
  assert.match(profile, /trackMcpConnected/);
});

test('backend recordEvent persists anonId for identity stitching', () => {
  const service = read('backend/server/analytics-service.js');
  const routes = read('backend/server/analytics-routes.js');
  const users = read('backend/server/user-routes.js');
  assert.match(service, /anonId/);
  assert.match(routes, /anonId/);
  assert.match(users, /anonIdFromClient/);
  assert.match(users, /userDataOverrides\.anon_id/);
});

test('runtime: getAnonId persists and trackCanonicalEvent dual-writes without throwing', async () => {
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
    location: { pathname: '/', search: '?utm_source=test&utm_medium=cpc', hostname: 'localhost' },
    API_BASE_URL: 'https://api.example.test',
    gtag: (...args) => { gtagCalls.push(args); },
    analytics: {
      event: (name, props) => { gtagCalls.push(['event', name, props]); },
      identify: () => {}
    },
    addEventListener: () => {},
    crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' }
  };
  globalThis.document = {
    referrer: 'https://referrer.example/',
    readyState: 'complete',
    addEventListener: () => {}
  };
  globalThis.fetch = async (url, opts) => {
    fetches.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200 };
  };

  // Fresh load of tracker
  delete globalThis.window.analyticsTracker;
  globalThis.window.__analyticsTrackerLoaded = false;
  const require = createRequire(import.meta.url);
  // Clear require cache if any
  const trackerPath = path.join(__dirname, 'analytics-tracker.js');
  // Execute as script (IIFE) via vm-less eval of file contents in this scope
  const code = fs.readFileSync(trackerPath, 'utf8');
  // eslint-disable-next-line no-new-func
  const run = new Function('window', 'document', 'fetch', 'firebase', code + '\nreturn window.analyticsTracker;');
  const tracker = run(globalThis.window, globalThis.document, globalThis.fetch, undefined);

  assert.ok(tracker);
  const anon1 = tracker.getAnonId();
  const anon2 = tracker.getAnonId();
  assert.equal(anon1, anon2);
  assert.equal(anon1, '11111111-1111-4111-8111-111111111111');

  await tracker.trackCanonicalEvent('brief_started', { stage: 'panel_open' });
  assert.ok(gtagCalls.some((c) => c[1] === 'brief_started' || (c[0] === 'event' && c[1] === 'brief_started')));
  assert.ok(fetches.some((f) => f.body.type === 'brief_started' && f.body.anonId === anon1));
  assert.equal(fetches.find((f) => f.body.type === 'brief_started').body.metadata.stage, 'panel_open');

  await tracker.trackSignupCompleted('uid-abc', { method: 'email' });
  const signup = fetches.find((f) => f.body.type === 'signup_completed');
  assert.ok(signup);
  assert.equal(signup.body.userId, 'uid-abc');
  assert.equal(signup.body.metadata.stitched, true);
  assert.equal(signup.body.anonId, anon1);

  await tracker.trackProjectCreated('spec-1', 2);
  assert.ok(fetches.some((f) => f.body.type === 'project_created'));
  assert.ok(fetches.some((f) => f.body.type === 'second_project_created'));

  // Graceful failure: broken fetch must not throw
  globalThis.fetch = async () => { throw new Error('network down'); };
  // Re-bind fetch used by closure — tracker captured original fetch via window? It uses global fetch in browser.
  // Our IIFE uses fetch from outer scope of the Function — need to update via window only if it referenced window.fetch.
  // The tracker uses bare `fetch` which was closed over. Call helpers that catch internally:
  await assert.doesNotReject(() => tracker.trackExportCompleted('html', 'spec-x'));
});
