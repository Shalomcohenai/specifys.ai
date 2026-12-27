'use strict';

/**
 * Sprint 10 Track 1 — deep wizard-generate, checklist_toggle F5 persistence, grounded Ask AI.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const {
  buildDeterministicSpecV2,
  generateFounderSpecV2,
  composeCoreValue,
  isNonGenericScreenName
} = require('../server/spec-v2/founder-spec-generator');
const { applyQuickAdd } = require('../server/spec-v2/quick-add-mutator');
const { answerFromSpec, answerAskAi } = require('../server/spec-v2/ask-ai-responder');
const { createSprint8SpecRouter } = require('../server/spec-v2/sprint8-routes');
const { createSpecV2Router } = require('../server/spec-v2/routes');
const { createSpecV2StorageService } = require('../server/spec-v2/storage-service');
const { createMemoryDb, authAs } = require('../server/spec-v2/test-helpers');

function authOptionalAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withApp(mount, fn) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  mount(app);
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

async function request(base, method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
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

const CRM_WIZARD = {
  appName: 'LaunchPad CRM',
  ideaSummary: 'Help founder-led sales teams track deals without spreadsheet chaos',
  targetUsers: 'Founder-led B2B teams of 2–15 sellers',
  mustHaveFeatures: ['Deal board', 'Follow-up reminders', 'Simple reports'],
  selectedIntegrations: ['stripe', 'sendgrid', 'slack'],
  launchGoal: 'Get 10 paying pilots in 30 days'
};

const YOGA_WIZARD = {
  appName: 'FlowBook',
  ideaSummary: 'Yoga class booking and monthly studio passes for busy professionals',
  targetUsers: 'Urban professionals who want drop-in yoga without membership friction',
  mustHaveFeatures: ['Class search', 'One-tap booking', 'Monthly pass checkout'],
  selectedIntegrations: ['stripe', 'whatsapp'],
  launchGoal: 'Fill 3 studios with paying members in 45 days'
};

const CRON_WIZARD = {
  appName: 'CronGuard',
  ideaSummary: 'Lightweight webhook and cron monitoring for solo developers',
  targetUsers: 'Solo developers',
  mustHaveFeatures: ['Webhook monitor', 'Alert rules', 'Incident timeline'],
  selectedIntegrations: ['slack', 'email'],
  launchGoal: 'Get 25 active monitors in the first month'
};

describe('Sprint 10 Track 1 — deep wizard-generate output', () => {
  test('composeCoreValue is grammatical (never raw concatenation)', () => {
    const yoga = composeCoreValue(
      'FlowBook',
      'Urban professionals',
      'Yoga class booking and monthly studio passes'
    );
    assert.equal(
      yoga,
      'FlowBook is yoga class booking and monthly studio passes, built for urban professionals.'
    );

    const cron = composeCoreValue(
      'CronGuard',
      'Solo developers',
      'Lightweight webhook and cron monitoring for solo developers'
    );
    assert.equal(cron, 'CronGuard is lightweight webhook and cron monitoring, built for solo developers.');
    assert.doesNotMatch(cron, /helps Solo developers Lightweight/i);
    assert.equal((cron.match(/solo developers/gi) || []).length, 1);

    const acronym = composeCoreValue('ShopKit', 'SMB owners', 'Inventory sync for retail stores');
    assert.match(acronym, /built for SMB owners\.$/);

    const helpLead = composeCoreValue(
      'LaunchPad CRM',
      'Founder-led B2B teams',
      'Help founder-led sales teams track deals without spreadsheet chaos'
    );
    assert.match(helpLead, /^LaunchPad CRM helps /i);
  });

  test('CRM deterministic spec is domain-specific and gallery-rich', () => {
    const spec = buildDeterministicSpecV2(CRM_WIZARD);

    assert.ok(spec.screens.length >= 5 && spec.screens.length <= 6);
    for (const screen of spec.screens) {
      assert.ok(isNonGenericScreenName(screen.name), `generic screen: ${screen.name}`);
      assert.ok(Array.isArray(screen.linkedRequirements) && screen.linkedRequirements.length);
      assert.ok(screen.wireframe?.components?.length >= 3);
      assert.ok(screen.wireframe?.blocks?.length >= 1);
    }
    assert.ok(spec.screens.some((s) => /pipeline|deal|reminder|report|workspace|lead/i.test(s.name)));

    assert.ok(spec.requirements.length >= 5);
    for (const req of spec.requirements) {
      assert.doesNotMatch(req.description || '', /^Users can complete:/i);
      assert.ok((req.acceptanceCriteria || []).length >= 2);
    }

    assert.ok(spec.tasks.length >= 6);
    for (const task of spec.tasks) {
      assert.doesNotMatch(task.title || '', /^Build:/i);
      assert.ok((task.requirementIds || []).length >= 1);
    }

    assert.match(spec.brief.coreValue, /LaunchPad CRM helps /i);
    assert.doesNotMatch(spec.brief.coreValue, /helps Founder-led B2B teams Help founder/i);
    assert.ok(Array.isArray(spec.brief.nonGoals) && spec.brief.nonGoals.length >= 3);
    assert.ok(!spec.brief.nonGoals.some((g) => /keep the mvp small/i.test(g)));
    assert.ok(Array.isArray(spec.brief.successMetrics) && spec.brief.successMetrics.length >= 2);

    assert.ok(spec.architecture.dataModels.length >= 4);
    assert.ok(spec.architecture.endpoints.length >= 5);
    assert.ok(spec.architecture.components.length >= 3);
    assert.ok(spec.dataModels.length >= 4);
    assert.ok(spec.apis.length >= 5);
    assert.ok(spec.apiContract.endpoints.length >= 5);
    for (const edge of spec.architecture.edges || []) {
      assert.ok(String(edge.label || '').length <= 22, `edge label too long: ${edge.label}`);
    }

    assert.equal(spec.gtm.source, 'generated');
    assert.equal(spec.goToMarket.source, 'generated');
    assert.equal(spec.gtm.channels.length, 3);
    assert.equal(spec.goToMarket.channels.length, 3);
    assert.ok(spec.gtm.checklist.length >= 8);
    for (const item of spec.gtm.checklist) {
      assert.match(item.id, /^gtm-\d+$/);
      assert.equal(item.done, false);
    }
  });

  test('yoga / ops domains stay non-generic', () => {
    const yoga = buildDeterministicSpecV2(YOGA_WIZARD);
    assert.ok(yoga.screens.some((s) => /studio|class|booking|pass|member/i.test(s.name)));
    assert.ok(yoga.architecture.dataModels.some((m) => /Booking|Class|Pass/i.test(m.name)));
    assert.equal(yoga.gtm.source, 'generated');
    assert.ok(yoga.gtm.channels.some((c) => /instagram|whatsapp/i.test(c)));

    const cron = buildDeterministicSpecV2(CRON_WIZARD);
    assert.match(cron.brief.coreValue, /^CronGuard is lightweight webhook and cron monitoring/);
    assert.ok(cron.architecture.dataModels.some((m) => /Monitor|Alert|Incident/i.test(m.name)));
    assert.ok(cron.architecture.endpoints.length >= 5);
    for (const screen of cron.screens) {
      assert.ok(isNonGenericScreenName(screen.name), screen.name);
    }
  });

  test('screens are not near-duplicates and never double a suffix', () => {
    for (const wizard of [CRM_WIZARD, YOGA_WIZARD, CRON_WIZARD]) {
      const { screens } = buildDeterministicSpecV2(wizard);
      for (const s of screens) {
        assert.doesNotMatch(s.name, /\b(\w+) \1\b/i, `doubled word: ${s.name}`);
      }
      const keys = screens.map((s) =>
        s.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/s\b/g, '').trim()
      );
      assert.equal(new Set(keys).size, keys.length, `duplicate screens: ${keys.join(' | ')}`);
    }
    const yoga = buildDeterministicSpecV2(YOGA_WIZARD);
    assert.equal(
      yoga.screens.filter((s) => /monthly pass/i.test(s.name)).length,
      1,
      yoga.screens.map((s) => s.name).join(' | ')
    );
  });

  test('data model names are clean PascalCase entities', () => {
    const wizards = [
      CRM_WIZARD,
      YOGA_WIZARD,
      CRON_WIZARD,
      { appName: 'StreakJar', ideaSummary: 'Habit tracking with daily check-ins', mustHaveFeatures: ['Daily check-in'] },
      { appName: 'TutorLoop', ideaSummary: 'Course lessons for tutors', mustHaveFeatures: ['Lesson player'] },
      { appName: 'Plantly', ideaSummary: 'A neighborhood plant swap community', mustHaveFeatures: [] }
    ];
    for (const wizard of wizards) {
      const spec = buildDeterministicSpecV2(wizard);
      const names = spec.architecture.dataModels.map((m) => m.name);
      for (const name of names) {
        assert.match(name, /^[A-Z][A-Za-z0-9]*$/, `${wizard.appName}: bad entity ${name}`);
      }
      assert.equal(new Set(names).size, names.length, `${wizard.appName}: duplicate entities`);
    }
  });

  test('empty must-have features never fall back to placeholder copy', () => {
    const spec = buildDeterministicSpecV2({
      appName: 'Plantly',
      ideaSummary: 'A neighborhood plant swap community',
      targetUsers: 'Urban plant lovers'
    });
    const text = JSON.stringify([spec.screens, spec.requirements, spec.tasks]);
    assert.doesNotMatch(text, /happy-path|Account entry and first-run guidance/i);
    assert.ok(spec.requirements.length >= 3);
  });

  test('generateFounderSpecV2 skipLlm still returns deep deterministic output', async () => {
    const { specV2, source } = await generateFounderSpecV2(YOGA_WIZARD, { skipLlm: true });
    assert.equal(source, 'deterministic');
    assert.ok(specV2.architecture.dataModels.length >= 4);
    assert.equal(specV2.gtm.source, 'generated');
  });
});

describe('Sprint 10 Track 1 — checklist_toggle round-trip persistence', () => {
  test('toggle by gtm id and phase key survives GET /api/v2/specs/:id', async () => {
    const db = createMemoryDb({});
    const sprint8 = createSprint8SpecRouter({
      db,
      authMiddleware: authAs('user-a'),
      authOptionalMiddleware: authOptionalAs('user-a'),
      skipLlm: true,
      shareRateLimit: (_req, _res, next) => next(),
      getAvailableCredits: async () => ({ unlimited: true, total: null }),
      consumeCredit: async () => ({ success: true, unlimited: true })
    });
    const specsRouter = createSpecV2Router({
      db,
      authMiddleware: authAs('user-a'),
      storage: createSpecV2StorageService({ db })
    });

    await withApp(
      (app) => {
        app.use('/api/v2/spec', sprint8);
        app.use('/api/v2/specs', specsRouter);
      },
      async (base) => {
        const created = await request(base, 'POST', '/api/v2/spec/wizard-generate', {
          token: 'ok',
          body: CRM_WIZARD
        });
        assert.equal(created.status, 201);
        const specId = created.json.specId;
        const firstId = created.json.specV2.gtm.checklist[0].id;
        assert.match(firstId, /^gtm-\d+$/);

        const byId = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'checklist_toggle', itemId: firstId, done: true }
        });
        assert.equal(byId.status, 200);
        assert.equal(byId.json.specV2.checklistState[firstId], true);
        assert.equal(
          byId.json.specV2.gtm.checklist.find((c) => c.id === firstId)?.done,
          true
        );
        assert.equal(
          byId.json.specV2.gtm.launchChecklist.find((c) => c.id === firstId)?.done,
          true
        );
        assert.equal(
          byId.json.specV2.goToMarket.checklist.find((c) => c.id === firstId)?.done,
          true
        );
        assert.ok(byId.json.specV2.completedChecklistIds.includes(firstId));

        const byPhase = await request(base, 'POST', `/api/v2/spec/${specId}/quick-add`, {
          token: 'ok',
          body: { kind: 'checklist_toggle', itemId: 'phase-0-1', done: true }
        });
        assert.equal(byPhase.status, 200);
        assert.equal(byPhase.json.specV2.checklistState['phase-0-1'], true);

        const getSpec = await request(base, 'GET', `/api/v2/specs/${specId}`, { token: 'ok' });
        assert.equal(getSpec.status, 200);
        assert.equal(getSpec.json.specV2.checklistState[firstId], true);
        assert.equal(getSpec.json.specV2.checklistState['phase-0-1'], true);
        assert.equal(
          getSpec.json.specV2.gtm.checklist.find((c) => c.id === firstId)?.done,
          true
        );
        assert.equal(
          getSpec.json.specV2.goToMarket.checklist.find((c) => c.id === firstId)?.done,
          true
        );
        assert.ok(
          getSpec.json.specV2.gtm.launchChecklist.some((c) => c.done === true)
        );
      }
    );
  });

  test('toggle matches normalized title/text when id is a label', () => {
    const spec = buildDeterministicSpecV2(CRM_WIZARD);
    const label = spec.gtm.launchChecklist[2].label;
    const { specV2 } = applyQuickAdd(spec, {
      kind: 'checklist_toggle',
      itemId: label,
      done: true
    });
    const matched = specV2.gtm.launchChecklist.find((c) => c.label === label);
    assert.equal(matched.done, true);
    assert.equal(specV2.checklistState[label], true);
    assert.equal(specV2.gtm.checklist.find((c) => c.label === label)?.done, true);
    assert.equal(specV2.goToMarket.checklist.find((c) => c.label === label)?.done, true);
  });
});

describe('Sprint 10 Track 1 — Ask AI grounded on deep fields', () => {
  const spec = buildDeterministicSpecV2(CRM_WIZARD);

  test('answers reference screens, REQ ids, models, endpoints, and outOfScope', () => {
    const screens = answerFromSpec(spec, 'Which screens are in this plan?');
    assert.match(screens.answer, /SCR-|Pipeline|Deal|Workspace|Reminder|Report/i);
    assert.ok(!/^Home$/im.test(screens.answer.split('\n')[1] || ''));

    const mvp = answerFromSpec(spec, 'What should we build first for an MVP?');
    assert.match(mvp.answer, /REQ-001/);
    assert.match(mvp.answer, /TASK-00/);

    const models = answerFromSpec(spec, 'What data models are in the architecture?');
    assert.match(models.answer, /Deal|Workspace|User|Activity/i);

    const apis = answerFromSpec(spec, 'Which API endpoints does this spec expose?');
    assert.match(apis.answer, /GET|POST|\//);

    const scope = answerFromSpec(spec, 'What is out of scope?');
    assert.match(scope.answer, /marketing automation|territory|telephony|marketplace/i);

    const launch = answerFromSpec(spec, 'What is the launch and marketing plan?');
    assert.match(launch.answer, /Acquisition|Checklist|LinkedIn|Product Hunt/i);
    assert.match(launch.answer, /generated/i);
  });

  test('answerAskAi stays read-only and grounded when LLM is skipped', async () => {
    const before = JSON.stringify(spec);
    const result = await answerAskAi(spec, 'List the data models and first build tasks', {
      skipLlm: true
    });
    assert.equal(result.readOnly, true);
    assert.equal(result.mutated, false);
    assert.equal(result.source, 'spec-grounded');
    assert.match(result.answer, /Deal|Workspace|User|TASK-/i);
    assert.equal(JSON.stringify(spec), before);
  });

  test('honestly says when endpoints are missing instead of inventing', () => {
    const thin = {
      ...spec,
      apis: [],
      architecture: { ...spec.architecture, endpoints: [] },
      apiContract: { ...(spec.apiContract || {}), endpoints: [] }
    };
    const result = answerFromSpec(thin, 'Which API endpoints are defined?');
    assert.match(result.answer, /does not list API endpoints/i);
  });
});
