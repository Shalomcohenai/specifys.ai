/**
 * Sprint 3 Wave 1 — Control Plane telemetry unit tests.
 * Run: node --test assets/js/workspace-v2/telemetry/control-plane-telemetry.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTROL_PLANE_EVENTS,
  configureControlPlaneTelemetry,
  resetControlPlaneTelemetry,
  sanitizeControlPlanePayload,
  validateControlPlaneEvent,
  trackControlPlaneEvent,
  trackWorkspaceV2Opened,
  trackIdeConnectOpened,
  trackCursorDeeplinkClicked,
  trackClaudeMcpCommandCopied,
  trackCodexConfigCopied,
  trackIdeTokenCreated,
  trackMcpToolCalledFromIde,
  trackTaskSyncedFromIde,
  trackRequirementProposalReviewed,
  trackSpecDriftDetected,
  trackGithubActionCopied,
  trackNextAgentTaskLaunched
} from './control-plane-telemetry.js';

const ALL_12 = [
  'workspace_v2_opened',
  'ide_connect_opened',
  'cursor_deeplink_clicked',
  'claude_mcp_command_copied',
  'codex_config_copied',
  'ide_token_created',
  'mcp_tool_called_from_ide',
  'task_synced_from_ide',
  'requirement_proposal_reviewed',
  'spec_drift_detected',
  'github_action_copied',
  'next_agent_task_launched'
];

function installHarness() {
  resetControlPlaneTelemetry();
  const store = new Map();
  const gtagCalls = [];
  const fetches = [];

  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v));
    }
  };

  configureControlPlaneTelemetry({
    apiBaseUrl: 'https://api.example.test',
    storage,
    getAnonId: () => 'anon-test-001',
    getUid: () => null,
    gtag: (name, props) => {
      gtagCalls.push(['event', name, props]);
    },
    fetch: async (url, opts) => {
      fetches.push({
        url,
        keepalive: !!opts?.keepalive,
        body: JSON.parse(opts.body)
      });
      return { ok: true, status: 200 };
    }
  });

  return { store, gtagCalls, fetches, storage };
}

test('CONTROL_PLANE_EVENTS lists exactly the 12 Sprint 3 events', () => {
  assert.equal(CONTROL_PLANE_EVENTS.length, 12);
  assert.deepEqual([...CONTROL_PLANE_EVENTS], ALL_12);
});

test('validateControlPlaneEvent accepts known events and rejects unknown', () => {
  for (const name of ALL_12) {
    const result = validateControlPlaneEvent(name, { project_id: 'p1' });
    assert.ok(result, `expected valid for ${name}`);
    assert.equal(result.eventName, name);
    assert.equal(result.props.project_id, 'p1');
  }
  assert.equal(validateControlPlaneEvent('not_a_real_event', {}), null);
  assert.equal(validateControlPlaneEvent('', {}), null);
  assert.equal(validateControlPlaneEvent(null, {}), null);
});

test('sanitizeControlPlanePayload strips secrets and keeps safe metadata', () => {
  const cleaned = sanitizeControlPlanePayload({
    ide: 'cursor',
    project_id: 'proj-1',
    template_id: 'saas-mvp',
    tool_name: 'list_requirements',
    decision: 'approved',
    drift_severity: 'high',
    task_id: 'TASK-001',
    req_id: 'REQ-002',
    anon_id: 'a1',
    uid: 'u1',
    ide_token: 'super-secret-ide-token-value-abcdef',
    access_token: 'tok_abc',
    api_key: 'redacted-provider-key-xxxxx',
    authorization: 'Bearer eyJhbGciOi...',
    password: 'hunter2',
    mcp_key: 'mcp_secret_12345',
    nested_secret: { ide_token: 'should-drop-object' },
    fn: () => {}
  });

  assert.equal(cleaned.ide, 'cursor');
  assert.equal(cleaned.project_id, 'proj-1');
  assert.equal(cleaned.template_id, 'saas-mvp');
  assert.equal(cleaned.tool_name, 'list_requirements');
  assert.equal(cleaned.decision, 'approved');
  assert.equal(cleaned.drift_severity, 'high');
  assert.equal(cleaned.task_id, 'TASK-001');
  assert.equal(cleaned.req_id, 'REQ-002');
  assert.equal(cleaned.anon_id, 'a1');
  assert.equal(cleaned.uid, 'u1');

  assert.equal('ide_token' in cleaned, false);
  assert.equal('access_token' in cleaned, false);
  assert.equal('api_key' in cleaned, false);
  assert.equal('authorization' in cleaned, false);
  assert.equal('password' in cleaned, false);
  assert.equal('mcp_key' in cleaned, false);
  assert.equal('nested_secret' in cleaned, false);
  assert.equal('fn' in cleaned, false);
});

test('sanitize drops long token-like string values even on safe-looking keys', () => {
  const cleaned = sanitizeControlPlanePayload({
    project_id: 'proj-1',
    note: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example'
  });
  assert.equal(cleaned.project_id, 'proj-1');
  assert.equal('note' in cleaned, false);
});

test('all 12 helpers dual-write to Firestore + GA4 with keepalive', async () => {
  const { gtagCalls, fetches } = installHarness();

  await trackWorkspaceV2Opened({ project_id: 'p1', template_id: 'saas-mvp' });
  await trackIdeConnectOpened({ project_id: 'p1', ide: 'cursor' });
  await trackCursorDeeplinkClicked({ project_id: 'p1' });
  await trackClaudeMcpCommandCopied({ project_id: 'p1' });
  await trackCodexConfigCopied({ project_id: 'p1' });
  await trackIdeTokenCreated({ project_id: 'p1', ide: 'cursor' });
  await trackMcpToolCalledFromIde('get_requirement', { project_id: 'p1', req_id: 'REQ-001' });
  await trackTaskSyncedFromIde('TASK-003', { project_id: 'p1', ide: 'claude' });
  await trackRequirementProposalReviewed('approved', { project_id: 'p1', req_id: 'REQ-004' });
  await trackSpecDriftDetected('medium', { project_id: 'p1', req_id: 'REQ-002' });
  await trackGithubActionCopied({ project_id: 'p1' });
  await trackNextAgentTaskLaunched('TASK-005', { project_id: 'p1', assignee_type: 'agent' });

  for (const name of ALL_12) {
    assert.ok(
      fetches.some((f) => f.body.type === name),
      `expected Firestore dual-write for ${name}`
    );
    assert.ok(
      gtagCalls.some((c) => c[0] === 'event' && c[1] === name),
      `expected GA4 dual-write for ${name}`
    );
  }

  assert.ok(fetches.every((f) => f.url === 'https://api.example.test/api/analytics/event'));
  assert.ok(fetches.every((f) => f.keepalive === true));
  assert.ok(fetches.every((f) => f.body.entityType === 'control_plane'));
  assert.ok(fetches.every((f) => f.body.anonId === 'anon-test-001'));
  assert.ok(fetches.every((f) => f.body.metadata.anon_id === 'anon-test-001'));
});

test('ide_token values are redacted from dual-write payloads', async () => {
  const { gtagCalls, fetches } = installHarness();

  await trackIdeTokenCreated({
    project_id: 'p1',
    ide: 'cursor',
    ide_token: 'ide_tok_SHOULD_NEVER_LEAVE_CLIENT_abcdefghijklmnop'
  });

  assert.equal(fetches.length, 1);
  assert.equal(fetches[0].body.type, 'ide_token_created');
  assert.equal('ide_token' in fetches[0].body.metadata, false);
  assert.equal(fetches[0].body.metadata.ide, 'cursor');
  assert.equal('ide_token' in gtagCalls[0][2], false);
});

test('fire-and-forget: network failures and gtag throws are swallowed', async () => {
  resetControlPlaneTelemetry();
  configureControlPlaneTelemetry({
    apiBaseUrl: 'https://api.example.test',
    getAnonId: () => 'anon-err',
    gtag: () => {
      throw new Error('gtag boom');
    },
    fetch: async () => {
      throw new Error('network down');
    }
  });

  await assert.doesNotReject(() => trackWorkspaceV2Opened({ project_id: 'p1' }));
  await assert.doesNotReject(() =>
    trackControlPlaneEvent('spec_drift_detected', { drift_severity: 'high' })
  );

  // Invalid event name also must not throw
  const ok = await trackControlPlaneEvent('totally_invalid', { project_id: 'x' });
  assert.equal(ok, false);
});

test('persisted anon_id is reused when present in storage', async () => {
  resetControlPlaneTelemetry();
  const store = new Map([['specifys_analytics_anon_id', 'persisted-anon-42']]);
  const fetches = [];

  configureControlPlaneTelemetry({
    apiBaseUrl: 'https://api.example.test',
    storage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    },
    gtag: () => {},
    fetch: async (_url, opts) => {
      fetches.push(JSON.parse(opts.body));
      return { ok: true };
    }
  });

  await trackIdeConnectOpened({ project_id: 'p9' });
  assert.equal(fetches[0].anonId, 'persisted-anon-42');
  assert.equal(fetches[0].metadata.anon_id, 'persisted-anon-42');
});

test('globalThis.SpecifysControlPlaneTelemetry mirrors the module API', () => {
  assert.ok(globalThis.SpecifysControlPlaneTelemetry);
  assert.equal(typeof globalThis.SpecifysControlPlaneTelemetry.trackControlPlaneEvent, 'function');
  assert.equal(globalThis.SpecifysControlPlaneTelemetry.CONTROL_PLANE_EVENTS.length, 12);
});
