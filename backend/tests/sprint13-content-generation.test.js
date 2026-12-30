'use strict';

/**
 * Sprint 13 — idea-driven content generation (no cross-industry template injection).
 * Mocks the provider; also covers fully-down provider paths.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildSafeIdeaSpec,
  generateIdeaContentSpec,
  inferAudience,
  detectDomain
} = Object.assign(require('../server/spec-v2/idea-content-generator'), {
  detectDomain: require('../server/spec-v2/founder-spec-generator').detectDomain
});
const { generateFounderSpecV2 } = require('../server/spec-v2/founder-spec-generator');
const { buildPlainSummary, sampleTableRows } = require('../server/spec-v2/screen-founder-copy');

const CROSS_INDUSTRY = Object.freeze([
  /lesson player/i,
  /course catalog/i,
  /assignment inbox/i,
  /studio discovery/i,
  /monthly pass & checkout/i,
  /core happy-?path experience/i,
  /early adopters who feel the pain described in the idea/i,
  /fade haircut/i,
  /beard trim/i,
  /classsession/i,
  /passsubscription/i,
  /sunrise yoga/i,
  /power flow/i
]);

const CASES = Object.freeze([
  {
    id: 'barbershop',
    input: {
      appName: 'Easy Cut',
      ideaSummary: 'An app that helps small barbershops manage their appointments and reminders',
      targetUsers: 'Barbershop owners',
      mustHaveFeatures: ['Appointment scheduling', 'Client reminders'],
      selectedIntegrations: ['whatsapp'],
      launchGoal: '10 salons'
    },
      forbid: [/lesson player|course catalog|assignment inbox|studio discovery|monthly pass|cart & checkout|order tracking|product catalog/i],
      allowHaircut: true
    },
  {
    id: 'volunteer',
    input: {
      appName: 'ShiftHelp',
      ideaSummary: 'Volunteer shift scheduling for a local nonprofit food bank',
      targetUsers: '',
      mustHaveFeatures: ['Shift signup', 'Coordinator board'],
      selectedIntegrations: ['email'],
      launchGoal: 'Fill weekend shifts'
    },
    forbid: [/book an appointment|haircut|course catalog|lesson player|yoga|studio discovery/i]
  },
  {
    id: 'dental',
    input: {
      appName: 'SmileSlot',
      ideaSummary: 'Dental clinic appointment scheduling with patient reminders',
      targetUsers: 'Clinic front desk',
      mustHaveFeatures: ['Book a visit', 'Patient reminders'],
      selectedIntegrations: ['sms'],
      launchGoal: 'Fewer no-shows'
    },
    forbid: [/haircut|beard|yoga|studio discovery|lesson player|course catalog/i]
  },
  {
    id: 'tutor',
    input: {
      appName: 'TutorLane',
      ideaSummary: 'Private tutor lesson booking and homework follow-up',
      targetUsers: 'Tutors and students',
      mustHaveFeatures: ['Book a lesson', 'Homework inbox'],
      selectedIntegrations: ['email'],
      launchGoal: '20 weekly lessons'
    },
    forbid: [/haircut|barber|yoga studio discovery|monthly pass & checkout|cart & checkout/i]
  },
  {
    id: 'dogwalk',
    input: {
      appName: 'PawRide',
      ideaSummary: 'Uber for dog walking',
      targetUsers: '',
      mustHaveFeatures: ['Book a walk', 'Walker profile'],
      selectedIntegrations: ['stripe'],
      launchGoal: '50 walks'
    },
    forbid: [/haircut|course catalog|lesson player|feel the pain described|core happy-path/i]
  },
  {
    id: 'restaurant',
    input: {
      appName: 'PrepStock',
      ideaSummary: 'Restaurant inventory and kitchen prep tracking',
      targetUsers: 'Kitchen managers',
      mustHaveFeatures: ['Inventory list', 'Prep checklist'],
      selectedIntegrations: ['email'],
      launchGoal: 'One kitchen live'
    },
    forbid: [/haircut|yoga|lesson player|appointment board|studio discovery/i]
  },
  {
    id: 'freelancer',
    input: {
      appName: 'Ledgerly',
      ideaSummary: 'Freelancer invoices that are easy to send and track',
      targetUsers: 'Independent freelancers',
      mustHaveFeatures: ['Create invoice', 'Payment status'],
      selectedIntegrations: ['stripe'],
      launchGoal: 'First 10 paid invoices'
    },
    forbid: [/haircut|yoga|lesson player|studio discovery|volunteer shift/i]
  },
  {
    id: 'wedding',
    input: {
      appName: 'GuestGlow',
      ideaSummary: 'Wedding guest list and RSVP tracking for couples',
      targetUsers: 'Engaged couples',
      mustHaveFeatures: ['Guest list', 'RSVP tracker'],
      selectedIntegrations: ['email'],
      launchGoal: 'One wedding season'
    },
    forbid: [/haircut|yoga|lesson player|inventory|cron|webhook/i]
  },
  {
    id: 'recipe',
    input: {
      appName: 'SharePlate',
      ideaSummary: 'Recipe sharing for home cooks who want weekly meal ideas',
      targetUsers: 'Home cooks',
      mustHaveFeatures: ['Recipe library', 'Share a recipe'],
      selectedIntegrations: ['email'],
      launchGoal: '100 recipes'
    },
      forbid: [/haircut|yoga studio|lesson player|parking spot|barber|dental clinic/i]
  },
  {
    id: 'parking',
    input: {
      appName: 'SpotFind',
      ideaSummary: 'Find and reserve parking spots near downtown events',
      targetUsers: 'Drivers and lot owners',
      mustHaveFeatures: ['Spot map', 'Reserve a spot'],
      selectedIntegrations: ['stripe'],
      launchGoal: '3 lots live'
    },
    forbid: [/haircut|yoga|lesson player|course catalog|volunteer shift/i]
  }
]);

// Explicit substring traps that used to mis-route domains.
const SUBSTRING_TRAPS = Object.freeze([
  {
    idea: 'Appointment scheduling for small barbershops',
    features: ['scheduling'],
    notDomain: 'edu'
  },
  {
    idea: 'Barbershop booking reminders',
    features: ['barbershop'],
    notDomain: 'commerce'
  },
  {
    idea: 'Community workshop inventory for makers',
    features: ['workshop'],
    // workshop contains shop but must not force commerce screens onto unrelated products
    check: (domain) => domain === 'commerce' || domain === 'general'
  }
]);

function specBlob(spec) {
  return JSON.stringify(spec);
}

function assertNoDuplicates(screens) {
  const names = screens.map((s) => String(s.name || '').toLowerCase());
  assert.equal(new Set(names).size, names.length, `duplicate screens: ${names.join(' | ')}`);
}

function assertPlainSummariesFit(screens) {
  for (const screen of screens) {
    assert.ok(clean(screen.plainSummary), `missing plainSummary on ${screen.name}`);
    assert.ok(screen.plainSummary.length > 12, `thin plainSummary on ${screen.name}`);
  }
}

function clean(v) {
  return String(v == null ? '' : v).trim();
}

function mockScreens(idea) {
  const base = clean(idea).slice(0, 40);
  return {
    screens: [
      {
        name: `Main flow for ${base}`,
        purpose: 'Do the primary job for this product.',
        plainSummary: 'The user completes the main step for this idea.',
        components: [{ type: 'primary-button', label: 'Continue' }],
        sampleRows: [
          ['Item one', 'Alex', 'Open'],
          ['Item two', 'Sam', 'Done']
        ]
      },
      {
        name: 'Follow-up list',
        purpose: 'See what still needs attention.',
        plainSummary: 'The user reviews open items and picks the next one.',
        sampleRows: [
          ['Open item', 'Alex', 'Due'],
          ['Waiting', 'Sam', 'Soon']
        ]
      },
      {
        name: 'Owner board',
        purpose: 'Owners see today’s activity.',
        plainSummary: 'The owner checks today’s activity at a glance.'
      },
      {
        name: 'Your account',
        purpose: 'Profile and preferences.',
        plainSummary: 'The user updates account details.'
      },
      {
        name: 'Get started',
        purpose: 'First-run setup.',
        plainSummary: 'The user finishes setup so the product is ready.'
      }
    ]
  };
}

describe('Sprint 13 content — domain substring traps', () => {
  test('schedule/scheduling do not match edu; barbershop does not match shop', () => {
    assert.notEqual(detectDomain('Appointment scheduling for clinics', ['scheduling']), 'edu');
    assert.notEqual(detectDomain('Barbershop reminders', ['barbershop']), 'commerce');
    assert.notEqual(detectDomain('workshop for makers', ['workshop']), 'booking');
    for (const trap of SUBSTRING_TRAPS) {
      const domain = detectDomain(trap.idea, trap.features);
      if (trap.notDomain) assert.notEqual(domain, trap.notDomain, trap.idea);
    }
  });

  test('words schedule, scheduling, barbershop, workshop appear safely in fallback specs', () => {
    for (const word of ['schedule', 'scheduling', 'barbershop', 'workshop']) {
      const spec = buildSafeIdeaSpec({
        appName: 'WordSafe',
        ideaSummary: `A simple ${word} tool for local teams`,
        targetUsers: 'Local teams',
        mustHaveFeatures: [`${word} board`, 'Reminders'],
        selectedIntegrations: ['email'],
        launchGoal: 'First 10 users'
      });
      const blob = specBlob(spec);
      assert.match(blob, new RegExp(word, 'i'));
      for (const re of CROSS_INDUSTRY) {
        if (word === 'barbershop' && /fade haircut|beard trim/i.test(String(re))) continue;
        assert.doesNotMatch(blob, re, `${word} leaked ${re}`);
      }
      assertNoDuplicates(spec.screens);
    }
  });
});

describe('Sprint 13 content — safe fallback for ten product ideas', () => {
  for (const c of CASES) {
    test(`fallback ${c.id}: no cross-industry leak, unique screens, fitting plainSummary`, () => {
      const spec = buildSafeIdeaSpec(c.input);
      assert.ok(spec.screens.length >= 5 && spec.screens.length <= 6);
      assertNoDuplicates(spec.screens);
      assertPlainSummariesFit(spec.screens);
      assert.doesNotMatch(spec.overview.targetUsers || '', /feel the pain described in the idea/i);
      assert.doesNotMatch(specBlob(spec), /core happy-?path experience/i);
      for (const re of c.forbid || []) {
        assert.doesNotMatch(specBlob(spec), re, `${c.id} forbid ${re}`);
      }
      if (!c.allowHaircut) {
        assert.doesNotMatch(specBlob(spec), /fade haircut|beard trim/i);
      }
      // empty audience inferred
      if (!clean(c.input.targetUsers)) {
        assert.ok(clean(spec.overview.targetUsers));
        assert.doesNotMatch(spec.overview.targetUsers, /feel the pain/i);
      }
    });
  }

  test('founder copy: dental appointment is not a haircut', () => {
    assert.doesNotMatch(
      buildPlainSummary('Book a visit', 'Choose a time', 'dental clinic appointment scheduling'),
      /haircut/i
    );
    const rows = sampleTableRows(
      'Book a visit',
      'Choose a time',
      'dental clinic appointment scheduling'
    );
    assert.doesNotMatch(JSON.stringify(rows), /haircut|beard/i);
  });

  test('inferAudience never returns the banned pain phrase', () => {
    assert.doesNotMatch(inferAudience('Uber for dog walking', ''), /feel the pain/i);
    assert.match(inferAudience('Uber for dog walking', ''), /dog|pet|walk/i);
  });
});

describe('Sprint 13 content — parallel parts + source truth', () => {
  test('all parts succeed → source llm', async () => {
    const input = CASES[0].input;
    const { specV2, source, parts } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => mockScreens(input.ideaSummary),
      generateOverviewPart: async () => ({
        oneLiner: 'Easy Cut helps barbershop owners keep appointments and reminders clear.',
        targetUsers: 'Barbershop owners',
        buyerPersona: 'Barbershop owners looking for a simpler appointment board.',
        nonGoals: ['No marketplace in v1'],
        successMetrics: ['10 salons active'],
        channels: ['Invite ten owners', 'Post in a local group', 'Ask two friendly shops'],
        hooks: ['Clear appointments'],
        checklist: [
          { id: 'gtm-1', text: 'Invite pilots', phase: 'Pre-Launch' },
          { id: 'gtm-2', text: 'Record a walkthrough', phase: 'Pre-Launch' },
          { id: 'gtm-3', text: 'Confirm happy path', phase: 'Pre-Launch' },
          { id: 'gtm-4', text: 'Send invites', phase: 'Launch Day' },
          { id: 'gtm-5', text: 'Watch first sessions', phase: 'Launch Day' },
          { id: 'gtm-6', text: 'Reply same day', phase: 'Launch Day' },
          { id: 'gtm-7', text: 'Fix top complaint', phase: 'First 100 Users' },
          { id: 'gtm-8', text: 'Ask for referrals', phase: 'First 100 Users' }
        ]
      }),
      generateArchitecturePart: async () => ({
        dataModels: [
          { name: 'User', description: 'Account', fields: [{ name: 'id', type: 'string', required: true }] },
          {
            name: 'Appointment',
            description: 'Booked visit',
            fields: [{ name: 'id', type: 'string', required: true }]
          },
          {
            name: 'Reminder',
            description: 'Client nudge',
            fields: [{ name: 'id', type: 'string', required: true }]
          },
          {
            name: 'Client',
            description: 'Salon client',
            fields: [{ name: 'id', type: 'string', required: true }]
          }
        ],
        endpoints: [
          { method: 'POST', path: '/api/v1/easy-cut/auth/login', purpose: 'Sign in', auth: 'public' },
          { method: 'GET', path: '/api/v1/easy-cut/me', purpose: 'Profile', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/easy-cut/appointments', purpose: 'List', auth: 'bearer' },
          { method: 'POST', path: '/api/v1/easy-cut/appointments', purpose: 'Create', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/easy-cut/reminders', purpose: 'List reminders', auth: 'bearer' }
        ]
      }),
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Main flow',
            description: 'Primary booking flow',
            acceptanceCriteria: ['Can book', 'Sees confirmation'],
            screenIds: ['SCR-001']
          },
          {
            id: 'REQ-002',
            title: 'Follow-up list',
            description: 'Open items',
            acceptanceCriteria: ['List loads', 'Can open item'],
            screenIds: ['SCR-002']
          },
          {
            id: 'REQ-003',
            title: 'Owner board',
            description: 'Owner overview',
            acceptanceCriteria: ['Board loads', 'Shows today'],
            screenIds: ['SCR-003']
          },
          {
            id: 'REQ-004',
            title: 'Account',
            description: 'Profile',
            acceptanceCriteria: ['Can edit', 'Saves'],
            screenIds: ['SCR-004']
          },
          {
            id: 'REQ-005',
            title: 'Get started',
            description: 'Setup',
            acceptanceCriteria: ['Setup completes', 'Ready to use'],
            screenIds: ['SCR-005']
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Ship main flow', requirementIds: ['REQ-001'], screenIds: ['SCR-001'] },
          { id: 'TASK-002', title: 'Ship follow-up', requirementIds: ['REQ-002'], screenIds: ['SCR-002'] },
          { id: 'TASK-003', title: 'Ship owner board', requirementIds: ['REQ-003'], screenIds: ['SCR-003'] },
          { id: 'TASK-004', title: 'Ship account', requirementIds: ['REQ-004'], screenIds: ['SCR-004'] },
          { id: 'TASK-005', title: 'Ship setup', requirementIds: ['REQ-005'], screenIds: ['SCR-005'] }
        ]
      })
    });
    assert.equal(source, 'llm');
    assert.equal(parts.screens.ok, true);
    assert.equal(parts.overview.ok, true);
    assert.equal(parts.architecture.ok, true);
    assert.equal(parts.links.ok, true);
    assertNoDuplicates(specV2.screens);
    assert.doesNotMatch(specBlob(specV2), /lesson player|course catalog/i);
  });

  test('one part timeout → source partial and other parts kept', async () => {
    const input = CASES[4].input; // dog walking
    const logs = [];
    const { specV2, source, parts } = await generateIdeaContentSpec(input, {
      logger: (e) => logs.push(e),
      screensTimeoutMs: 50,
      partTimeoutMs: 50,
      generateScreensPart: async () => mockScreens(input.ideaSummary),
      generateOverviewPart: async () => ({
        oneLiner: 'PawRide helps pet owners book trusted dog walks.',
        targetUsers: 'Pet owners and dog walkers',
        buyerPersona: 'Pet owners who need reliable walks.',
        nonGoals: ['No pet sitting network in v1'],
        successMetrics: ['50 walks'],
        channels: ['Invite ten owners', 'Post in a dog park group', 'Ask two walkers'],
        hooks: ['Book a walk'],
        checklist: Array.from({ length: 8 }, (_, i) => ({
          id: `gtm-${i + 1}`,
          text: `Step ${i + 1}`,
          phase: i < 3 ? 'Pre-Launch' : i < 6 ? 'Launch Day' : 'First 100 Users'
        }))
      }),
      generateArchitecturePart: async (ms) => {
        await new Promise((_, reject) => {
          setTimeout(() => reject(new Error('architecture_timeout')), Math.max(1, ms));
        });
      },
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Main flow',
            description: 'Walk booking',
            acceptanceCriteria: ['Can book', 'Sees walker'],
            screenIds: ['SCR-001']
          },
          {
            id: 'REQ-002',
            title: 'Follow-up',
            description: 'Open items',
            acceptanceCriteria: ['List loads', 'Can open'],
            screenIds: ['SCR-002']
          },
          {
            id: 'REQ-003',
            title: 'Owner board',
            description: 'Overview',
            acceptanceCriteria: ['Loads', 'Shows today'],
            screenIds: ['SCR-003']
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Ship main', requirementIds: ['REQ-001'], screenIds: ['SCR-001'] },
          { id: 'TASK-002', title: 'Ship follow-up', requirementIds: ['REQ-002'], screenIds: ['SCR-002'] },
          { id: 'TASK-003', title: 'Ship board', requirementIds: ['REQ-003'], screenIds: ['SCR-003'] }
        ]
      })
    });
    assert.equal(source, 'partial');
    assert.equal(parts.screens.ok, true);
    assert.equal(parts.architecture.ok, false);
    assert.match(String(parts.architecture.reason || ''), /timeout/i);
    assert.match(specV2.overview.oneLiner, /PawRide/);
    assert.doesNotMatch(specBlob(specV2), /feel the pain described/i);
    assert.ok(logs.some((l) => l.event === 'part_fail' && l.part === 'architecture'));
    assert.ok(logs.every((l) => !/uber for dog walking/i.test(JSON.stringify(l))));
  });

  test('all parts down → source deterministic and still valid', async () => {
    const input = CASES[1].input; // volunteer
    const { specV2, source, parts } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => {
        throw new Error('down');
      },
      generateOverviewPart: async () => {
        throw new Error('down');
      },
      generateArchitecturePart: async () => {
        throw new Error('down');
      },
      generateLinksPart: async () => {
        throw new Error('down');
      }
    });
    assert.equal(source, 'deterministic');
    assert.ok(Object.values(parts).every((p) => p.ok === false));
    assert.ok(specV2.screens.length >= 5);
    assertNoDuplicates(specV2.screens);
    assert.doesNotMatch(specBlob(specV2), /book an appointment|haircut|lesson player|course catalog/i);
    assert.doesNotMatch(specV2.overview.targetUsers, /feel the pain/i);
  });

  test('generateFounderSpecV2 skipLlm uses safe fallback', async () => {
    const { specV2, source } = await generateFounderSpecV2(CASES[2].input, { skipLlm: true });
    assert.equal(source, 'deterministic');
    assert.doesNotMatch(specBlob(specV2), /fade haircut|lesson player|studio discovery/i);
  });

  test('provider fully down via default path still returns deterministic', async () => {
    const prev = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      const { specV2, source } = await generateFounderSpecV2(CASES[5].input, {
        // force parallel path (no enrichWithLlm)
        apiKey: ''
      });
      assert.equal(source, 'deterministic');
      assert.ok(specV2.screens.length >= 5);
      assert.doesNotMatch(specBlob(specV2), /core happy-?path experience/i);
    } finally {
      if (prev !== undefined) process.env.OPENAI_API_KEY = prev;
    }
  });
});
