'use strict';

/**
 * Sprint 8 Wave 1 — greenfield API unit tests.
 * Covers wizard-generate, quick-add, ask-ai (read-only), and funnel telemetry.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const {
  createSprint8SpecRouter,
  createSprint8TelemetryRouter
} = require('../server/spec-v2/sprint8-routes');
const {
  buildDeterministicSpecV2,
  generateFounderSpecV2,
  mergeEnrichment
} = require('../server/spec-v2/founder-spec-generator');
const { applyQuickAdd } = require('../server/spec-v2/quick-add-mutator');
const { answerFromSpec, answerAskAi } = require('../server/spec-v2/ask-ai-responder');
const {
  FUNNEL_EVENT_ALLOWLIST,
  isAllowedFunnelEvent,
  sanitizeMeta,
  recordFunnelEvent
} = require('../server/spec-v2/funnel-telemetry');
const { createMemoryDb, authAs } = require('../server/spec-v2/test-helpers');

function authOptionalAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    if (req.headers.authorization === 'Bearer bad') {
      req.user = null;
      return next();
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withSprint8Server({ specRouter, telemetryRouter }, fn) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v2/spec', specRouter);
  app.use('/api/v2/telemetry', telemetryRouter);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: err.message,
      code: err.code || err.errorCode || 'ERROR',
      details: err.details
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { token, body, headers: extra } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, text };
}

const WIZARD_BODY = {
  appName: 'LaunchPad CRM',
  ideaSummary: 'Help founder-led sales teams track deals without spreadsheet chaos',
  targetUsers: 'Founder-led B2B teams of 2–15 sellers',
  mustHaveFeatures: ['Deal board', 'Follow-up reminders', 'Simple reports'],
  selectedIntegrations: ['stripe', 'sendgrid', 'slack'],
  launchGoal: 'Get 10 paying pilots in 30 days'
};

describe('Sprint 8 Wave 1 — deterministic generator', () => {
  test('builds a complete rich Spec 2.0 with required sections', () => {
    const spec = buildDeterministicSpecV2(WIZARD_BODY);
    assert.equal(spec.schemaVersion, '2.0');
    assert.equal(spec.title, 'LaunchPad CRM');
    assert.ok(spec.overview?.appName);
    assert.ok(spec.overview?.ideaSummary);
    assert.ok(Array.isArray(spec.requirements) && spec.requirements.length >= 3);
    assert.match(spec.requirements[0].id, /^REQ-\d{3}$/);
    assert.ok(Array.isArray(spec.screens) && spec.screens.length >= 3);
    assert.match(spec.screens[0].id, /^SCR-\d{3}$/);
    assert.ok(spec.screens[0].wireframe?.components?.length > 0);
    assert.ok(Array.isArray(spec.integrations) && spec.integrations.length === 3);
    assert.ok(spec.architecture?.nodes?.length >= 4);
    assert.ok(spec.architecture?.edges?.length >= 2);
    assert.ok(Array.isArray(spec.architecture?.dataModels) && spec.architecture.dataModels.length >= 4);
    assert.ok(Array.isArray(spec.architecture?.endpoints) && spec.architecture.endpoints.length >= 5);
    assert.ok(Array.isArray(spec.tasks) && spec.tasks.length >= 3);
    assert.match(spec.tasks[0].id, /^TASK-\d{3}$/);
    assert.doesNotMatch(spec.tasks[0].title, /^Build:/i);
    assert.ok(spec.gtm?.targetAudience);
    assert.ok(spec.gtm?.oneLiner);
    assert.equal(spec.gtm.source, 'generated');
    assert.ok(Array.isArray(spec.gtm?.hooks) && spec.gtm.hooks.length >= 1);
    assert.equal(spec.gtm.acquisitionChannels.length, 3);
    assert.ok(spec.gtm.launchChecklist.length >= 5);
    assert.match(spec.gtm.launchChecklist[0].id, /^gtm-\d+$/);
  });

  test('generateFounderSpecV2 falls back when LLM fails', async () => {
    const { specV2, source } = await generateFounderSpecV2(WIZARD_BODY, {
      enrichWithLlm: async () => {
        throw new Error('boom');
      }
    });
    assert.equal(source, 'deterministic');
    assert.ok(specV2.screens.length > 0);
  });

  test('generateFounderSpecV2 merges LLM enrichment when available', async () => {
    const { specV2, source } = await generateFounderSpecV2(WIZARD_BODY, {
      enrichWithLlm: async () => ({
        overview: { oneLiner: 'Pipeflow for tiny sales teams' },
        gtm: {
          acquisitionChannels: ['Indie Hackers', 'Product Hunt', 'Warm intros']
        }
      })
    });
    assert.equal(source, 'llm');
    assert.match(specV2.overview.oneLiner, /Pipeflow/);
    assert.equal(specV2.gtm.acquisitionChannels[0], 'Indie Hackers');
  });

  test('mergeEnrichment never drops core sections', () => {
    const base = buildDeterministicSpecV2(WIZARD_BODY);
    const merged = mergeEnrichment(base, { overview: { oneLiner: 'x' } });
    assert.ok(merged.requirements.length);
    assert.ok(merged.screens.length);
    assert.ok(merged.tasks.length);
    assert.ok(merged.gtm.launchChecklist.length);
  });
});

describe('Sprint 8 Wave 1 — quick-add mutator', () => {
  let spec;

  beforeEach(() => {
    spec = buildDeterministicSpecV2(WIZARD_BODY);
  });

  test('adds screen with next SCR id and wireframe', () => {
    const before = spec.screens.length;
    const { specV2, addedItem } = applyQuickAdd(spec, {
      kind: 'screen',
      name: 'Checkout',
      purpose: 'Review cart and pay'
    });
    assert.equal(specV2.screens.length, before + 1);
    assert.match(addedItem.screen.id, /^SCR-\d{3}$/);
    assert.ok(addedItem.screen.wireframe.components.length >= 2);
    assert.equal(specV2.version, spec.version + 1);
  });

  test('adds integration + architecture node/edge', () => {
    const { specV2, addedItem } = applyQuickAdd(spec, {
      kind: 'integration',
      service: 'WhatsApp',
      purpose: 'Send order alerts'
    });
    assert.equal(addedItem.kind, 'integration');
    assert.ok(specV2.integrations.some((i) => /WhatsApp/i.test(i.name)));
    assert.ok(specV2.architecture.nodes.some((n) => n.id === addedItem.nodeId));
  });

  test('adds feature requirement + matching task', () => {
    const { specV2, addedItem } = applyQuickAdd(spec, {
      kind: 'feature',
      title: 'Export weekly report',
      priority: 'nice',
      details: 'CSV export for managers'
    });
    assert.equal(addedItem.requirement.priority, 'nice');
    assert.match(addedItem.requirement.id, /^REQ-\d{3}$/);
    assert.match(addedItem.task.id, /^TASK-\d{3}$/);
    assert.ok(specV2.tasks.some((t) => t.id === addedItem.task.id));
  });

  test('toggles checklist item done state', () => {
    const itemId = spec.gtm.launchChecklist[0].id;
    const { specV2, addedItem } = applyQuickAdd(spec, {
      kind: 'checklist_toggle',
      itemId,
      done: true
    });
    assert.equal(addedItem.done, true);
    assert.equal(specV2.gtm.launchChecklist.find((c) => c.id === itemId).done, true);
    assert.equal(specV2.checklistState[itemId], true);
  });

  test('rejects unknown kind', () => {
    assert.throws(() => applyQuickAdd(spec, { kind: 'magic' }), /Unknown Quick-Add/);
  });
});

describe('Sprint 8 Wave 1 — ask-ai read-only responder', () => {
  const spec = buildDeterministicSpecV2(WIZARD_BODY);

  test('lists screens by name (not raw count only)', () => {
    const result = answerFromSpec(spec, 'Which screens are in this plan?');
    assert.match(result.answer, /1\./);
    assert.match(result.answer, /Pipeline|Deal|Workspace|Reminder|Report/i);
    assert.doesNotMatch(result.answer, /^4$/);
  });

  test('explains what the app does', () => {
    const result = answerFromSpec(spec, 'Explain what this app does in plain English');
    assert.match(result.answer, /LaunchPad CRM/i);
    assert.ok(result.answer.length > 40);
  });

  test('answers integrations and MVP build order', () => {
    const integ = answerFromSpec(spec, 'Which integrations does this need?');
    assert.match(integ.answer, /Stripe|SendGrid|Slack/i);
    const mvp = answerFromSpec(spec, 'What should we build first for an MVP?');
    assert.match(mvp.answer, /REQ-001|Deal board|MVP/i);
  });

  test('answers launch plan questions', () => {
    const result = answerFromSpec(spec, 'What is the launch and marketing plan?');
    assert.match(result.answer, /Acquisition|Checklist|One-liner/i);
  });

  test('answerAskAi returns readOnly/mutated flags and falls back', async () => {
    const before = JSON.stringify(spec);
    const result = await answerAskAi(spec, 'How many features are in this plan?', {
      answerWithLlm: async () => {
        throw new Error('offline');
      }
    });
    assert.equal(result.readOnly, true);
    assert.equal(result.mutated, false);
    assert.equal(result.source, 'spec-grounded');
    assert.match(result.answer, /feature/i);
    assert.equal(JSON.stringify(spec), before);
  });

  test('answerAskAi uses LLM source when provided', async () => {
    const scr = spec.screens[0]?.id || 'SCR-001';
    const req = spec.requirements[0]?.id || 'REQ-001';
    const result = await answerAskAi(spec, 'Hello', {
      answerWithLlm: async () => ({
        answer: `LLM says hi from the Spec — see ${scr} and ${req}.`,
        suggestedFollowUps: ['More?']
      })
    });
    assert.equal(result.source, 'llm');
    assert.equal(result.readOnly, true);
    assert.equal(result.mutated, false);
    assert.match(result.answer, /LLM says hi/);
    assert.match(result.answer, new RegExp(`${scr}|${req}`));
  });
});

describe('Sprint 8 Wave 1 — funnel telemetry helpers', () => {
  test('allowlist accepts only known events', () => {
    assert.equal(isAllowedFunnelEvent('wizard_started'), true);
    assert.equal(isAllowedFunnelEvent('password_steal'), false);
    assert.ok(FUNNEL_EVENT_ALLOWLIST.includes('ask_ai_used'));
    for (const event of [
      'brief_opened',
      'workspace_opened',
      'agents_md_copied',
      'pro_cta_clicked'
    ]) {
      assert.equal(isAllowedFunnelEvent(event), true, event);
      assert.ok(FUNNEL_EVENT_ALLOWLIST.includes(event), event);
    }
  });

  test('sanitizeMeta strips PII keys and email-looking values', () => {
    const clean = sanitizeMeta({
      step: 2,
      email: 'a@b.com',
      password: 'secret',
      note: 'ok',
      contact: 'founder@example.com'
    });
    assert.equal(clean.step, 2);
    assert.equal(clean.note, 'ok');
    assert.equal(clean.email, undefined);
    assert.equal(clean.password, undefined);
    assert.equal(clean.contact, undefined);
  });

  test('recordFunnelEvent no-ops without db and stores with memory db', async () => {
    const offline = await recordFunnelEvent({ event: 'wizard_started' }, { db: null });
    assert.equal(offline.ok, true);
    assert.equal(offline.stored, false);

    const db = createMemoryDb();
    const stored = await recordFunnelEvent(
      { event: 'spec_generated', sessionId: 's1', meta: { email: 'x@y.com', path: '/wizard' } },
      { db }
    );
    assert.equal(stored.ok, true);
    assert.equal(stored.stored, true);
    const events = [...db._store.entries()].filter(([k]) => k.startsWith('funnel_events/'));
    assert.equal(events.length, 1);
    assert.equal(events[0][1].meta.email, undefined);
    assert.equal(events[0][1].meta.path, '/wizard');
  });

  test('recordFunnelEvent rejects unknown events', async () => {
    await assert.rejects(
      () => recordFunnelEvent({ event: 'not_real' }, { db: null }),
      /Unsupported funnel event/
    );
  });
});

describe('Sprint 8 Wave 1 — HTTP routes', () => {
  let db;
  let specRouter;
  let telemetryRouter;

  beforeEach(() => {
    const seedSpec = buildDeterministicSpecV2(WIZARD_BODY);
    db = createMemoryDb({
      'specs/spec-owned': {
        userId: 'user-a',
        title: seedSpec.title,
        specV2: seedSpec,
        version: 1,
        createdAt: seedSpec.createdAt,
        updatedAt: seedSpec.updatedAt
      },
      'specs/spec-foreign': {
        userId: 'other',
        title: 'Foreign',
        specV2: seedSpec,
        version: 1
      }
    });

    specRouter = createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      rateLimit: (_req, _res, next) => next(),
      // Sprint 9 Wave 2: inject credits so existing wizard tests stay free of Firestore.
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => ({ success: true, unlimited: true, remaining: null })
    });

    telemetryRouter = createSprint8TelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs('user-a'),
      rateLimit: (_req, _res, next) => next()
    });
  });

  test('POST /wizard-generate validates missing idea summary with friendly 400 (appName optional)', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        token: 'ok',
        body: { appName: '', ideaSummary: '' }
      });
      assert.equal(res.status, 400);
      assert.match(res.json.error, /idea|summary/i);
      assert.doesNotMatch(res.json.error, /app name/i);
    });
  });

  test('POST /wizard-generate demoMode returns persisted:false without DB write', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const before = db._store.size;
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        body: { ...WIZARD_BODY, demoMode: true }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.persisted, false);
      assert.equal(res.json.demoMode, true);
      assert.equal(res.json.specId, null);
      assert.ok(res.json.specV2.screens.length > 0);
      assert.ok(res.json.parts && typeof res.json.parts === 'object');
      for (const name of ['screens', 'overview', 'architecture', 'links']) {
        assert.equal(typeof res.json.parts[name].ok, 'boolean');
        assert.equal(typeof res.json.parts[name].ms, 'number');
        assert.ok('reason' in res.json.parts[name]);
      }
      assert.equal(db._store.size, before);
    });
  });

  test('POST /wizard-generate without auth (non-demo) returns 401', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        body: WIZARD_BODY
      });
      assert.equal(res.status, 401);
    });
  });

  test('POST /wizard-generate authenticated persists spec + workspace/state', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const res = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
        token: 'ok',
        body: WIZARD_BODY
      });
      assert.equal(res.status, 201);
      assert.equal(res.json.persisted, true);
      assert.ok(res.json.specId);
      assert.match(res.json.viewerUrl, /spec-v2\.html\?id=/);
      assert.match(res.json.workspaceUrl, /workspace\.html\?id=/);

      const parent = db._store.get(`specs/${res.json.specId}`);
      assert.equal(parent.userId, 'user-a');
      assert.equal(parent.version, 1);
      assert.ok(parent.specV2);
      assert.equal(parent.schemaVersion, '2.0');
      assert.ok(db._store.has(`specs/${res.json.specId}/specV2/current`));
      assert.ok(db._store.has(`specs/${res.json.specId}/workspace/state`));
      const ws = db._store.get(`specs/${res.json.specId}/workspace/state`);
      assert.ok(ws.requirements.length > 0);
      assert.ok(ws.tasks.length > 0);
    });
  });

  test('POST /:specId/quick-add enforces ownership 403/404', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const forbidden = await request(base, 'POST', '/api/v2/spec/spec-foreign/quick-add', {
        token: 'ok',
        body: { kind: 'screen', name: 'X', purpose: 'Y' }
      });
      assert.equal(forbidden.status, 403);

      const missing = await request(base, 'POST', '/api/v2/spec/nope/quick-add', {
        token: 'ok',
        body: { kind: 'screen', name: 'X', purpose: 'Y' }
      });
      assert.equal(missing.status, 404);
    });
  });

  test('POST /:specId/quick-add screen/feature/integration/checklist persist', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const screen = await request(base, 'POST', '/api/v2/spec/spec-owned/quick-add', {
        token: 'ok',
        body: { kind: 'screen', name: 'Billing', purpose: 'Manage plan' }
      });
      assert.equal(screen.status, 200);
      assert.equal(screen.json.ok, true);
      assert.equal(screen.json.addedItem.kind, 'screen');
      assert.ok(screen.json.version >= 2);

      const feature = await request(base, 'POST', '/api/v2/spec/spec-owned/quick-add', {
        token: 'ok',
        body: { kind: 'feature', title: 'Team invites', priority: 'must' }
      });
      assert.equal(feature.status, 200);
      assert.equal(feature.json.addedItem.kind, 'feature');

      const integ = await request(base, 'POST', '/api/v2/spec/spec-owned/quick-add', {
        token: 'ok',
        body: { kind: 'integration', service: 'OpenAI', purpose: 'Summaries' }
      });
      assert.equal(integ.status, 200);
      assert.equal(integ.json.addedItem.kind, 'integration');

      const itemId = screen.json.specV2.gtm.launchChecklist[0].id;
      const check = await request(base, 'POST', '/api/v2/spec/spec-owned/quick-add', {
        token: 'ok',
        body: { kind: 'checklist_toggle', itemId, done: true }
      });
      assert.equal(check.status, 200);
      assert.equal(check.json.addedItem.done, true);

      const saved = db._store.get('specs/spec-owned');
      assert.equal(saved.specV2.gtm.launchChecklist.find((c) => c.id === itemId).done, true);
    });
  });

  test('POST /:specId/ask-ai is read-only and never mutates Firestore', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const before = structuredClone(db._store.get('specs/spec-owned'));
      const res = await request(base, 'POST', '/api/v2/spec/spec-owned/ask-ai', {
        token: 'ok',
        body: { question: 'List the screens in this plan' }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.readOnly, true);
      assert.equal(res.json.mutated, false);
      assert.ok(res.json.source === 'spec-grounded' || res.json.source === 'llm');
      assert.match(res.json.answer, /Home|screen/i);
      assert.ok(Array.isArray(res.json.suggestedFollowUps));

      const after = db._store.get('specs/spec-owned');
      assert.deepEqual(after.specV2, before.specV2);
      assert.equal(after.version, before.version);
    });
  });

  test('POST /:specId/ask-ai works with demo body specV2 without auth', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const demoSpec = buildDeterministicSpecV2(WIZARD_BODY);
      const res = await request(base, 'POST', '/api/v2/spec/demo/ask-ai', {
        body: { question: 'What does this app do?', specV2: demoSpec }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.readOnly, true);
      assert.equal(res.json.mutated, false);
      assert.match(res.json.answer, /LaunchPad CRM/i);
    });
  });

  test('POST /telemetry/funnel accepts allowlisted events as 202', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      const res = await request(base, 'POST', '/api/v2/telemetry/funnel', {
        body: {
          event: 'wizard_completed',
          sessionId: 'sess-1',
          meta: { email: 'nope@x.com', step: 3 }
        }
      });
      assert.equal(res.status, 202);
      assert.equal(res.json.ok, true);

      const bad = await request(base, 'POST', '/api/v2/telemetry/funnel', {
        body: { event: 'steal_password' }
      });
      assert.equal(bad.status, 400);
    });
  });

  test('POST /telemetry/funnel accepts Sprint 11 frontend events as 2xx', async () => {
    await withSprint8Server({ specRouter, telemetryRouter }, async (base) => {
      for (const event of [
        'brief_opened',
        'workspace_opened',
        'agents_md_copied',
        'pro_cta_clicked'
      ]) {
        const res = await request(base, 'POST', '/api/v2/telemetry/funnel', {
          body: { event, sessionId: 'sess-s11', meta: { surface: 'e2e' } }
        });
        assert.ok(
          res.status >= 200 && res.status < 300,
          `${event} expected 2xx, got ${res.status}`
        );
        assert.notEqual(res.status, 400, `${event} must not be VALIDATION_ERROR`);
        assert.equal(res.json.ok, true, event);
      }
    });
  });

  test('POST /telemetry/funnel no-ops cleanly when db write fails', async () => {
    const brokenDb = {
      collection() {
        return {
          async add() {
            throw new Error('offline');
          }
        };
      }
    };
    const brokenTelemetry = createSprint8TelemetryRouter({
      db: brokenDb,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    await withSprint8Server(
      { specRouter, telemetryRouter: brokenTelemetry },
      async (base) => {
        const res = await request(base, 'POST', '/api/v2/telemetry/funnel', {
          body: { event: 'landing_cta_clicked' }
        });
        assert.equal(res.status, 202);
        assert.equal(res.json.ok, true);
        assert.equal(res.json.stored, false);
      }
    );
  });
});
