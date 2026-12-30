'use strict';

/**
 * Sprint 13 follow-up — parallel parts observability, screen halves, abort/timeouts.
 */

const { test, describe, mock } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateIdeaContentSpec,
  formatAudiencePhrase,
  buildChatCompletionBody,
  classifyPartFailure,
  mergeScreenHalves,
  publicPartsStatus,
  DEFAULT_OVERALL_BUDGET_MS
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
      messages: [{ role: 'user', content: 'x' }]
    });
    assert.equal(luna.max_completion_tokens, 700);
    assert.equal(luna.temperature, undefined);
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
    mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    try {
      const pending = generateIdeaContentSpec(IDEA, {
        overallBudgetMs: 16000,
        generateScreensPart: async () => {
          await new Promise((resolve) => setTimeout(resolve, 12000));
          return {
            screens: [screen('Request board'), screen('Donor alerts'), screen('Your account')]
          };
        },
        generateOverviewPart: async () => overviewOk(),
        generateArchitecturePart: async () => architectureOk(),
        generateLinksPart: async () => linksOk()
      });
      mock.timers.tick(12000);
      const { parts, source, specV2 } = await pending;
      assert.equal(parts.screens.ok, true);
      assert.ok(parts.screens.ms >= 12000);
      assert.equal(source, 'llm');
      assert.ok(specV2.screens.some((s) => /request board/i.test(s.name)));
      assert.match(specV2.overview.targetUsers, /Hospitals and Blood donation organizations/i);
    } finally {
      mock.timers.reset();
    }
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
    mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const signals = [];
    try {
      const pending = generateIdeaContentSpec(IDEA, {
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
      mock.timers.tick(2500);
      const { parts, source } = await pending;
      assert.equal(source, 'deterministic');
      assert.ok(Object.values(parts).every((p) => p.ok === false));
      assert.ok(Object.values(parts).every((p) => p.reason === 'timeout'));
      assert.ok(signals.length >= 1);
      assert.ok(signals.every((s) => s && s.aborted === true));
    } finally {
      mock.timers.reset();
    }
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
