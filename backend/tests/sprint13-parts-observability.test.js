'use strict';

/**
 * Sprint 13 follow-up — parallel parts observability, screen halves, abort/timeouts.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateIdeaContentSpec,
  formatAudiencePhrase,
  buildChatCompletionBody,
  classifyPartFailure,
  mergeScreenHalves,
  publicPartsStatus,
  linkRequirementsAndTasksToScreens,
  completionTokenBudget,
  DEFAULT_OVERALL_BUDGET_MS,
  PART_TOKEN_BUDGETS,
  REASONING_TOKEN_RESERVE
} = require('../server/spec-v2/idea-content-generator');

const IDEA = {
  appName: 'DonorLink',
  ideaSummary: 'Help hospitals and blood donation organizations coordinate urgent blood requests',
  targetUsers: '',
  mustHaveFeatures: ['Request board', 'Donor alerts'],
  selectedIntegrations: ['email'],
  launchGoal: 'First 3 hospitals'
};

function screen(name) {
  return {
    name,
    purpose: `Use ${name}.`,
    plainSummary: `The user opens ${name}.`,
    components: [
      { type: 'app-bar', label: name },
      { type: 'primary-button', label: 'Continue' }
    ]
  };
}

function overviewOk() {
  return {
    oneLiner: 'DonorLink helps hospitals coordinate urgent blood requests.',
    targetUsers: ['Hospitals', 'Blood donation organizations'],
    buyerPersona: 'Hospital blood-bank leads.',
    nonGoals: ['No marketplace'],
    successMetrics: ['3 hospitals'],
    channels: ['Invite hospitals', 'Partner with blood banks', 'Email ops leads'],
    hooks: ['Urgent blood clarity'],
    checklist: Array.from({ length: 8 }, (_, i) => ({
      id: `gtm-${i + 1}`,
      text: `Step ${i + 1}`,
      phase: 'Pre-Launch'
    }))
  };
}

function architectureOk() {
  return {
    dataModels: [
      { name: 'User', description: 'Account', fields: [{ name: 'id', type: 'string', required: true }] },
      { name: 'Request', description: 'Blood request', fields: [{ name: 'id', type: 'string', required: true }] },
      { name: 'Donor', description: 'Donor', fields: [{ name: 'id', type: 'string', required: true }] }
    ],
    endpoints: [
      { method: 'POST', path: '/api/v1/donor-link/auth/login', purpose: 'Sign in', auth: 'public' },
      { method: 'GET', path: '/api/v1/donor-link/me', purpose: 'Profile', auth: 'bearer' },
      { method: 'GET', path: '/api/v1/donor-link/requests', purpose: 'List', auth: 'bearer' },
      { method: 'POST', path: '/api/v1/donor-link/requests', purpose: 'Create', auth: 'bearer' }
    ]
  };
}

/**
 * Injected clock for Node 18. Does not patch Date or global timers.
 * CI runs Node 18, where mock.timers.enable({ apis }) is not supported.
 */
function createInjectedClock() {
  let now = 1_000_000;
  let seq = 1;
  const timers = new Map();

  return {
    now: () => now,
    setTimeout(fn, ms, ...args) {
      const id = seq++;
      timers.set(id, { fn, due: now + Number(ms || 0), args });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    tick(ms) {
      const target = now + Number(ms || 0);
      while (true) {
        let nextId = null;
        let nextDue = Infinity;
        for (const [id, timer] of timers) {
          if (timer.due <= target && timer.due < nextDue) {
            nextDue = timer.due;
            nextId = id;
          }
        }
        if (nextId == null) break;
        const timer = timers.get(nextId);
        timers.delete(nextId);
        now = timer.due;
        timer.fn(...timer.args);
      }
      now = target;
    },
    pendingCount() {
      return timers.size;
    }
  };
}

function linksOk() {
  return {
    requirements: [
      {
        id: 'REQ-001',
        title: 'Request board',
        description: 'Show urgent requests',
        acceptanceCriteria: ['Lists requests', 'Sorts by urgency'],
        screenIds: ['SCR-001']
      },
      {
        id: 'REQ-002',
        title: 'Donor alerts',
        description: 'Alert donors',
        acceptanceCriteria: ['Sends alert', 'Shows status'],
        screenIds: ['SCR-002']
      },
      {
        id: 'REQ-003',
        title: 'Account',
        description: 'Account',
        acceptanceCriteria: ['Edits profile', 'Saves'],
        screenIds: ['SCR-003']
      }
    ],
    tasks: [
      { id: 'TASK-001', title: 'Ship request board', requirementIds: ['REQ-001'], screenIds: ['SCR-001'] },
      { id: 'TASK-002', title: 'Ship donor alerts', requirementIds: ['REQ-002'], screenIds: ['SCR-002'] },
      { id: 'TASK-003', title: 'Ship account', requirementIds: ['REQ-003'], screenIds: ['SCR-003'] }
    ]
  };
}

describe('Sprint 13 parts — audience + model params', () => {
  test('formatAudiencePhrase joins with commas and and', () => {
    assert.equal(formatAudiencePhrase(['Hospitals']), 'Hospitals');
    assert.equal(
      formatAudiencePhrase(['Hospitals', 'Blood donation organizations']),
      'Hospitals and Blood donation organizations'
    );
    assert.equal(
      formatAudiencePhrase(['Hospitals', 'Clinics', 'Blood banks']),
      'Hospitals, Clinics, and Blood banks'
    );
    assert.doesNotMatch(
      formatAudiencePhrase(['Hospitals', 'Blood donation organizations']),
      /Hospitals,Blood/
    );
  });

  test('buildChatCompletionBody matches model family', () => {
    const classic = buildChatCompletionBody({
      model: 'gpt-4o-mini',
      maxTokens: 500,
      messages: [{ role: 'user', content: 'x' }]
    });
    assert.equal(classic.max_tokens, 500);
    assert.equal(classic.temperature, 0.35);
    assert.equal(classic.max_completion_tokens, undefined);

    const mini = buildChatCompletionBody({
      model: 'gpt-5-mini',
      maxTokens: 500,
      messages: [{ role: 'user', content: 'x' }]
    });
    assert.equal(mini.max_completion_tokens, 500);
    assert.equal(mini.max_tokens, undefined);
    assert.equal(mini.temperature, undefined);

    const luna = buildChatCompletionBody({
      model: 'gpt-5.6-luna',
      maxTokens: 700,
      reasoningEffort: 'low',
      messages: [{ role: 'user', content: 'x' }]
    });
    assert.equal(luna.max_completion_tokens, 700);
    assert.equal(luna.temperature, undefined);
    assert.equal(luna.reasoning_effort, 'low');
    assert.equal(classic.reasoning_effort, undefined);
    assert.equal(completionTokenBudget(PART_TOKEN_BUDGETS.screensMain, 'gpt-4o-mini'), 900);
    assert.equal(
      completionTokenBudget(PART_TOKEN_BUDGETS.screensMain, 'gpt-5-mini'),
      900 + REASONING_TOKEN_RESERVE
    );
    assert.ok(PART_TOKEN_BUDGETS.screensMain >= Math.ceil(560 * 1.4));
    assert.ok(PART_TOKEN_BUDGETS.screensSupport >= Math.ceil(490 * 1.4));
    assert.ok(PART_TOKEN_BUDGETS.links >= Math.ceil(810 * 1.4));
    assert.ok(PART_TOKEN_BUDGETS.overview >= Math.ceil(470 * 1.4));
    assert.ok(PART_TOKEN_BUDGETS.architecture >= Math.ceil(1060 * 1.4));
  });

  test('classifyPartFailure maps timeout, truncated, api_error, invalid_json', () => {
    assert.equal(classifyPartFailure(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })).reason, 'timeout');
    assert.equal(classifyPartFailure(Object.assign(new Error('truncated'), { code: 'TRUNCATED' })).reason, 'truncated');
    assert.equal(classifyPartFailure(Object.assign(new Error('bad'), { code: 'INVALID_JSON' })).reason, 'invalid_json');
    const api = classifyPartFailure(Object.assign(new Error('boom'), { status: 429 }));
    assert.equal(api.reason, 'api_error');
    assert.equal(api.httpStatus, 429);
  });
});

describe('Sprint 13 parts — screen halves + merge', () => {
  test('one half succeeding is still used', async () => {
    const { source, parts, specV2 } = await generateIdeaContentSpec(IDEA, {
      generateScreensMainPart: async () => ({
        screens: [screen('Request board'), screen('Match donors'), screen('Confirm delivery')]
      }),
      generateScreensSupportPart: async () => {
        throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
      },
      generateOverviewPart: async () => overviewOk(),
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => linksOk()
    });
    assert.equal(parts.screens.ok, true);
    assert.equal(parts.screens.halves.main.ok, true);
    assert.equal(parts.screens.halves.support.ok, false);
    assert.equal(parts.screens.halves.support.reason, 'timeout');
    assert.ok(specV2.screens.some((s) => /request board/i.test(s.name)));
    assert.notEqual(source, 'deterministic');
  });

  test('mergeScreenHalves de-duplicates names', () => {
    const merged = mergeScreenHalves(
      { screens: [screen('Your account'), screen('Request board')] },
      { screens: [screen('Your account'), screen('Donor alerts')] }
    );
    const names = merged.screens.map((s) => s.name.toLowerCase());
    assert.equal(new Set(names).size, names.length);
    assert.ok(names.includes('your account'));
    assert.ok(names.includes('your account 2') || names.filter((n) => /account/.test(n)).length === 2);
  });
});

describe('Sprint 13 parts — mocked client failures', () => {
  test('slow screens (12s) still used when budget allows', async () => {
    const clock = createInjectedClock();
    const pending = generateIdeaContentSpec(IDEA, {
      now: clock.now,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      overallBudgetMs: 16000,
      generateScreensPart: async () => {
        await new Promise((resolve) => clock.setTimeout(resolve, 12000));
        return {
          screens: [screen('Request board'), screen('Donor alerts'), screen('Your account')]
        };
      },
      generateOverviewPart: async () => overviewOk(),
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => linksOk()
    });
    clock.tick(12000);
    const { parts, source, specV2 } = await pending;
    assert.equal(parts.screens.ok, true);
    assert.ok(parts.screens.ms >= 12000);
    assert.equal(source, 'llm');
    assert.ok(specV2.screens.some((s) => /request board/i.test(s.name)));
    assert.match(specV2.overview.targetUsers, /Hospitals and Blood donation organizations/i);
    assert.equal(clock.pendingCount(), 0);
  });

  test('truncation is reported as truncated', async () => {
    const { parts } = await generateIdeaContentSpec(IDEA, {
      generateScreensPart: async () => {
        throw Object.assign(new Error('truncated'), { code: 'TRUNCATED' });
      },
      generateOverviewPart: async () => overviewOk(),
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => linksOk()
    });
    assert.equal(parts.screens.ok, false);
    assert.equal(parts.screens.reason, 'truncated');
    assert.equal(parts.overview.ok, true);
  });

  test('API error includes httpStatus', async () => {
    const { parts, source } = await generateIdeaContentSpec(IDEA, {
      generateScreensPart: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
      generateOverviewPart: async () => {
        throw Object.assign(new Error('server'), { status: 500 });
      },
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => linksOk()
    });
    assert.equal(parts.screens.reason, 'api_error');
    assert.equal(parts.screens.httpStatus, 429);
    assert.equal(parts.overview.reason, 'api_error');
    assert.equal(parts.overview.httpStatus, 500);
    assert.equal(source, 'partial');
  });

  test('callJsonLlm aborts on timeout and leaves no hanging handles', async () => {
    const clock = createInjectedClock();
    const signals = [];
    const pending = generateIdeaContentSpec(IDEA, {
      now: clock.now,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      overallBudgetMs: 2000,
      openaiClient: {
        chat: {
          completions: {
            create: (_body, opts = {}) =>
              new Promise((_resolve, reject) => {
                signals.push(opts.signal);
                const onAbort = () => {
                  const err = new Error('aborted');
                  err.name = 'AbortError';
                  reject(err);
                };
                if (opts.signal?.aborted) onAbort();
                else opts.signal?.addEventListener('abort', onAbort, { once: true });
              })
          }
        }
      },
      // Force the real callJsonLlm path for every part.
      generateScreensPart: undefined,
      generateScreensMainPart: undefined,
      generateScreensSupportPart: undefined,
      generateOverviewPart: undefined,
      generateArchitecturePart: undefined,
      generateLinksPart: undefined
    });
    clock.tick(2500);
    const { parts, source } = await pending;
    assert.equal(source, 'deterministic');
    assert.ok(Object.values(parts).every((p) => p.ok === false));
    assert.ok(Object.values(parts).every((p) => p.reason === 'timeout'));
    assert.ok(signals.length >= 1);
    assert.ok(signals.every((s) => s && s.aborted === true));
    assert.equal(clock.pendingCount(), 0);
  });

  test('publicPartsStatus never includes user text fields', () => {
    const published = publicPartsStatus({
      screens: { ok: false, ms: 12, reason: 'timeout', secretPrompt: 'DO NOT LEAK' },
      overview: { ok: true, ms: 9, reason: null, raw: { oneLiner: 'secret' } },
      architecture: { ok: false, ms: 3, reason: 'api_error', httpStatus: 503 },
      links: { ok: false, ms: 1, reason: 'invalid_payload' }
    });
    assert.deepEqual(Object.keys(published.screens).sort(), ['ms', 'ok', 'reason']);
    assert.equal(published.screens.secretPrompt, undefined);
    assert.equal(published.overview.raw, undefined);
    assert.equal(published.architecture.httpStatus, 503);
  });

  test('default overall budget stays under the 20s pipeline cap', () => {
    assert.ok(DEFAULT_OVERALL_BUDGET_MS <= 16000);
  });
});

describe('Sprint 13 parts — overlap links and typed features', () => {
  test('barbershop requirements link by words when their order differs from screens', async () => {
    const input = {
      appName: 'Easy Cut',
      ideaSummary: 'An app that helps small barbershops manage appointments and reminders',
      targetUsers: 'Barbershop owners',
      mustHaveFeatures: ['Book an appointment', 'Client reminders', 'Customer account'],
      selectedIntegrations: ['whatsapp'],
      launchGoal: '10 shops'
    };
    const screens = [
      screen('Book an appointment'),
      screen('Reminder preferences'),
      screen('Customer Account')
    ];
    screens[0].purpose = 'Pick a service and time for the visit.';
    screens[1].purpose = 'Choose how early the shop sends a reminder.';
    screens[2].purpose = 'Update the customer contact details.';

    const linked = linkRequirementsAndTasksToScreens(
      {
        requirements: [
          {
            id: 'REQ-001',
            title: 'Client reminders',
            description: 'Send a reminder before the visit.',
            screenIds: ['SCR-001', 'SCR-001', 'SCR-099']
          },
          {
            id: 'REQ-002',
            title: 'Customer account',
            description: 'Update contact details.',
            screenIds: ['SCR-002']
          },
          {
            id: 'REQ-003',
            title: 'Book an appointment',
            description: 'Pick a service and time.',
            screenIds: ['SCR-003']
          }
        ],
        tasks: [
          {
            id: 'TASK-001',
            title: 'Ship reminders',
            requirementIds: ['REQ-001'],
            screenIds: ['SCR-001']
          },
          {
            id: 'TASK-002',
            title: 'Ship account',
            requirementIds: ['REQ-002'],
            screenIds: ['SCR-002']
          },
          {
            id: 'TASK-003',
            title: 'Ship booking',
            requirementIds: ['REQ-003'],
            screenIds: ['SCR-003']
          }
        ]
      },
      screens.map((item, index) => ({ ...item, id: `SCR-00${index + 1}` }))
    );

    const byTitle = Object.fromEntries(linked.requirements.map((req) => [req.title, req]));
    assert.deepEqual(byTitle['Client reminders'].screenIds, ['SCR-002']);
    assert.deepEqual(byTitle['Customer account'].screenIds, ['SCR-003']);
    assert.deepEqual(byTitle['Book an appointment'].screenIds, ['SCR-001']);
    assert.equal(new Set(byTitle['Client reminders'].screenIds).size, 1);
    assert.deepEqual(linked.tasks[0].screenIds, byTitle['Client reminders'].screenIds);
    assert.deepEqual(linked.tasks[1].screenIds, byTitle['Customer account'].screenIds);
    assert.deepEqual(linked.tasks[2].screenIds, byTitle['Book an appointment'].screenIds);

    const { specV2, source } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => ({ screens }),
      generateOverviewPart: async () => ({
        oneLiner: 'Easy Cut helps barbershop owners keep appointments and reminders clear.',
        targetUsers: 'Barbershop owners',
        buyerPersona: 'Owners of small barbershops.',
        nonGoals: ['No marketplace'],
        successMetrics: ['10 shops'],
        channels: ['Invite ten shops', 'Post locally', 'Ask two owners'],
        hooks: ['Clear appointments'],
        checklist: Array.from({ length: 8 }, (_, i) => ({
          id: `gtm-${i + 1}`,
          text: `Step ${i + 1}`,
          phase: 'Pre-Launch'
        }))
      }),
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Client reminders',
            description: 'Send a reminder before the visit.',
            acceptanceCriteria: ['Reminder time can be saved', 'A reminder is sent'],
            screenIds: ['SCR-001']
          },
          {
            id: 'REQ-002',
            title: 'Customer account',
            description: 'Update contact details.',
            acceptanceCriteria: ['Details can be edited', 'Saved details appear'],
            screenIds: ['SCR-002']
          },
          {
            id: 'REQ-003',
            title: 'Book an appointment',
            description: 'Pick a service and time.',
            acceptanceCriteria: ['A time can be chosen', 'The booking is confirmed'],
            screenIds: ['SCR-003']
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Ship reminders', requirementIds: ['REQ-001'], screenIds: ['SCR-001'] },
          { id: 'TASK-002', title: 'Ship account', requirementIds: ['REQ-002'], screenIds: ['SCR-002'] },
          { id: 'TASK-003', title: 'Ship booking', requirementIds: ['REQ-003'], screenIds: ['SCR-003'] }
        ]
      })
    });

    assert.notEqual(source, 'deterministic');
    const reminderReq = specV2.requirements.find((req) => /reminder/i.test(req.title));
    const accountReq = specV2.requirements.find((req) => /account/i.test(req.title));
    const bookReq = specV2.requirements.find((req) => /book/i.test(req.title));
    const reminderScreen = specV2.screens.find((item) => /reminder/i.test(item.name));
    const accountScreen = specV2.screens.find((item) => /account/i.test(item.name));
    const bookScreen = specV2.screens.find((item) => /book/i.test(item.name));
    assert.ok(reminderReq.screenIds.includes(reminderScreen.id));
    assert.ok(!reminderReq.screenIds.includes(accountScreen.id));
    assert.ok(accountReq.screenIds.includes(accountScreen.id));
    assert.ok(bookReq.screenIds.includes(bookScreen.id));
    const reminderTask = specV2.tasks.find((task) => (task.requirementIds || []).includes(reminderReq.id));
    assert.deepEqual(reminderTask.screenIds, reminderReq.screenIds);
  });

  test('five typed features stay reachable when only the support half succeeds', async () => {
    const features = [
      'Appointment booking',
      'Client reminders',
      'Staff roster',
      'Service menu',
      'Visit payments'
    ];
    const input = {
      appName: 'Easy Cut',
      ideaSummary: 'An app that helps small barbershops manage appointments and reminders',
      targetUsers: 'Barbershop owners',
      mustHaveFeatures: features,
      selectedIntegrations: ['whatsapp'],
      launchGoal: '10 shops'
    };
    const { specV2, parts, source } = await generateIdeaContentSpec(input, {
      generateScreensMainPart: async () => {
        throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
      },
      generateScreensSupportPart: async () => ({
        screens: [screen('Your account'), screen('Reminder preferences'), screen('Today overview')]
      }),
      generateOverviewPart: async () => overviewOk(),
      generateArchitecturePart: async () => architectureOk(),
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Account',
            description: 'Update account details.',
            acceptanceCriteria: ['Details save', 'Profile opens']
          },
          {
            id: 'REQ-002',
            title: 'Reminders',
            description: 'Choose reminder timing.',
            acceptanceCriteria: ['Timing saves', 'Reminder sends']
          },
          {
            id: 'REQ-003',
            title: 'Overview',
            description: 'See today overview.',
            acceptanceCriteria: ['List loads', 'A visit opens']
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Ship account', requirementIds: ['REQ-001'] },
          { id: 'TASK-002', title: 'Ship reminders', requirementIds: ['REQ-002'] },
          { id: 'TASK-003', title: 'Ship overview', requirementIds: ['REQ-003'] }
        ]
      })
    });

    assert.equal(parts.screens.ok, true);
    assert.equal(parts.screens.halves.main.ok, false);
    assert.equal(parts.screens.halves.support.ok, true);
    assert.notEqual(source, 'deterministic');
    assert.ok(specV2.screens.length >= 2);
    assert.ok(specV2.screens.length <= 6);
    assert.ok(
      specV2.screens.some((item) => !/account|reminder|preference|overview/i.test(item.name)),
      'core journey screen missing'
    );
    assert.ok(specV2.screens.some((item) => /account/i.test(item.name)));

    for (const feature of features) {
      const req = specV2.requirements.find((item) =>
        feature
          .toLowerCase()
          .split(/\s+/)
          .filter((word) => word.length > 3)
          .every((word) => `${item.title} ${item.description}`.toLowerCase().includes(word.replace(/s$/, '')))
      );
      assert.ok(req, `missing requirement for ${feature}`);
      assert.ok(req.screenIds.length >= 1, `${feature} has no screen`);
      for (const screenId of req.screenIds) {
        assert.ok(
          specV2.screens.some((item) => item.id === screenId),
          `${feature} points at missing ${screenId}`
        );
      }
    }
  });
});
