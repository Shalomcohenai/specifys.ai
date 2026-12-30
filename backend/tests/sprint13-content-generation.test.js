'use strict';

/**
 * Sprint 13 — idea-driven content generation (no cross-industry template injection).
 * Asserts on final pipeline output (generateIdeaContentSpec / runWizardEnglishPipeline).
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildSafeIdeaSpec,
  generateIdeaContentSpec,
  inferAudience,
  composeOneLiner
} = require('../server/spec-v2/idea-content-generator');
const { detectDomain } = require('../server/spec-v2/founder-spec-generator');
const { generateFounderSpecV2 } = require('../server/spec-v2/founder-spec-generator');
const {
  buildPlainSummary,
  sampleTableRows,
  applyFounderScreenCopy
} = require('../server/spec-v2/screen-founder-copy');
const { runWizardEnglishPipeline } = require('../server/spec-v2/wizard-english-pipeline');

const SALON_LEAK = /salon owner reviews|fade haircut|beard trim|\bbarbershops?\b|\bbarber\b|\bhaircut\b|\bsalon\b/i;
const BANNED_FALLBACK = /Primary Workflow|\/primarys\b|People who need this product/i;

/** Fallback ideas from the review, later unseen ideas, and general-rule follow-ups. */
const FALLBACK_IDEAS = Object.freeze([
  {
    id: 'barbershop',
    input: {
      appName: 'Easy Cut',
      ideaSummary: 'An app that helps small barbershops manage their appointments and reminders',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['whatsapp'],
      launchGoal: '10 salons'
    },
    allowSalon: true,
    allowReminder: true,
    allowAppointment: true
  },
  {
    id: 'volunteer',
    input: {
      appName: 'ShiftHelp',
      ideaSummary: 'Volunteer shift scheduling for a local nonprofit food bank',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'Fill weekend shifts'
    }
  },
  {
    id: 'dental',
    input: {
      appName: 'BookEasy',
      ideaSummary: 'Dental clinic appointment scheduling with patient reminders',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['sms'],
      launchGoal: 'Fewer no-shows'
    },
    allowReminder: true,
    allowAppointment: true
  },
  {
    id: 'dogwalk',
    input: {
      appName: 'UberDog',
      ideaSummary: 'Uber for dog walking',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['stripe'],
      launchGoal: '50 walks'
    }
  },
  {
    id: 'wedding',
    input: {
      appName: 'GuestGlow',
      ideaSummary: 'Wedding guest list and RSVP tracking for couples',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'One wedding season'
    }
  },
  {
    id: 'parking',
    input: {
      appName: 'RentOut',
      ideaSummary: 'People rent out their private parking spots by the hour',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['stripe'],
      launchGoal: '3 lots live'
    }
  },
  {
    id: 'workshop',
    input: {
      appName: 'PartsBoard',
      ideaSummary: 'Workshop owners track repair jobs and spare parts',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'One shop live'
    }
  },
  // Unseen ideas — must not rely on industry-specific regex lists.
  {
    id: 'tool-library',
    input: {
      appName: 'LendIt',
      ideaSummary: 'Neighborhood tool library for borrowing drills and ladders',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: '50 borrows'
    }
  },
  {
    id: 'carpool',
    input: {
      appName: 'SeatShare',
      ideaSummary: 'Parents coordinate carpool seats for school mornings',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'Two school routes'
    }
  },
  {
    id: 'rehearsal',
    input: {
      appName: 'RoomHour',
      ideaSummary: 'Musicians share rehearsal room availability by the hour',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['stripe'],
      launchGoal: '3 rooms live'
    }
  },
  {
    id: 'plants',
    input: {
      appName: 'PlantPal',
      ideaSummary: 'Remind me to water my house plants',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'First plants kept alive'
    },
    allowReminder: true
  },
  {
    id: 'choir',
    input: {
      appName: 'ChoirNote',
      ideaSummary: 'for choir conductors to share sheet music and rehearsal notes',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'One choir using it'
    }
  },
  {
    id: 'pets',
    input: {
      appName: 'PetFind',
      ideaSummary: 'Neighbours report lost pets and share sightings on a map',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'First neighbourhood live'
    }
  },
  {
    id: 'bees',
    input: {
      appName: 'HiveLog',
      ideaSummary: 'Beekeepers log hive inspections and honey harvests',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'One apiary logging'
    }
  },
  {
    id: 'law',
    input: {
      appName: 'BriefCase',
      ideaSummary: 'Small law firms organize client documents and case files',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'Two firms in a pilot'
    }
  }
]);

function clean(v) {
  return String(v == null ? '' : v).trim();
}

function specBlob(spec) {
  return JSON.stringify(spec);
}

function assertNoDuplicateNames(screens) {
  const names = screens.map((s) => String(s.name || '').toLowerCase());
  assert.equal(new Set(names).size, names.length, `duplicate screens: ${names.join(' | ')}`);
}

function assertNoDuplicatePurposes(screens) {
  const keys = screens.map((s) =>
    String(s.purpose || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  );
  assert.equal(new Set(keys).size, keys.length, `duplicate purposes: ${keys.join(' | ')}`);
}

function assertFallbackInvariants(spec, idea) {
  const blob = specBlob(spec);
  assert.ok(spec.screens.length >= 2, `${idea.id}: expected at least 2 screens`);
  assert.ok(spec.screens.length <= 6, `${idea.id}: too many screens`);
  assertNoDuplicateNames(spec.screens);
  assertNoDuplicatePurposes(spec.screens);
  assert.doesNotMatch(blob, BANNED_FALLBACK, `${idea.id}: banned fallback wording`);
  assert.doesNotMatch(spec.overview.targetUsers || '', /People who need this product/i);
  assert.doesNotMatch(spec.overview.targetUsers || '', /People working on:/i);
  assert.doesNotMatch(spec.overview.oneLiner || '', /helps .+ with .+helps/i);
  assert.doesNotMatch(spec.overview.oneLiner || '', /\bis for:/i);
  assert.match(clean(spec.overview.oneLiner), /[.!?]$/, `${idea.id}: one-liner should be a sentence`);
  assert.ok(clean(spec.overview.oneLiner).length > 12, `${idea.id}: empty one-liner`);
  assert.ok(clean(spec.overview.targetUsers).length > 3, `${idea.id}: empty audience`);
  assert.doesNotMatch(spec.overview.targetUsers, /^(Dog Walking|Scheduling)\b/i);
  assert.ok(
    (spec.dataModels || []).some((m) => !/^user$/i.test(m.name)),
    `${idea.id}: expected an idea noun besides User`
  );

  if (!idea.allowSalon) {
    assert.doesNotMatch(blob, SALON_LEAK, `${idea.id}: salon/barber leak`);
    assert.doesNotMatch(blob, /The salon owner reviews/i);
  }

  const ideaText = `${idea.input.ideaSummary} ${(idea.input.mustHaveFeatures || []).join(' ')}`;
  if (!idea.allowReminder && !/\b(remind|notif|alert)\w*/i.test(ideaText)) {
    for (const screen of spec.screens) {
      assert.doesNotMatch(
        `${screen.name} ${screen.purpose} ${screen.plainSummary}`,
        /\bremind/i,
        `${idea.id}: invented reminder screen ${screen.name}`
      );
    }
  }
  if (!idea.allowAppointment && !/\b(appoint|booking|schedul|visit)\w*/i.test(ideaText)) {
    for (const screen of spec.screens) {
      assert.doesNotMatch(
        `${screen.name} ${screen.plainSummary}`,
        /appointment reminder|today's appointments/i,
        `${idea.id}: invented appointment copy on ${screen.name}`
      );
    }
  }

  for (const screen of spec.screens) {
    assert.ok(clean(screen.plainSummary), `missing plainSummary on ${screen.name}`);
    assert.doesNotMatch(
      screen.plainSummary,
      /Finish ["']Primary workflow["']/i,
      `${idea.id}: broken Primary workflow summary`
    );
    assert.doesNotMatch(
      `${screen.name} ${screen.purpose} ${screen.plainSummary}`,
      /Complete the main job on /i,
      `${idea.id}: leftover placeholder copy on ${screen.name}`
    );
    assert.doesNotMatch(
      screen.name,
      /\s(on|in|at|to|for|with|by|from|of|and|the|a|an)$/i,
      `${idea.id}: cut-off screen name ${screen.name}`
    );
  }
}

function weddingAiScreens() {
  return {
    screens: [
      {
        name: 'Guest list',
        purpose: 'Update guests and track RSVPs.',
        plainSummary: 'The host updates guests and tracks RSVPs in one place.',
        components: [
          { type: 'app-bar', label: 'Guest list' },
          { type: 'text', label: 'RSVP overview for your wedding' },
          { type: 'table', label: 'Confirmed guests', sampleRows: [['Alex Chen', 'Yes', 'Table 4']] },
          { type: 'primary-button', label: 'Add guest' }
        ],
        sampleRows: [
          ['Alex Chen', 'Yes', 'Table 4'],
          ['Sam Rivera', 'Pending', '—']
        ]
      },
      {
        name: 'RSVP tracker',
        purpose: 'See who still needs to reply.',
        plainSummary: 'The host reviews pending RSVPs.',
        components: [
          { type: 'app-bar', label: 'RSVP tracker' },
          { type: 'card', label: 'Pending replies' },
          { type: 'primary-button', label: 'Send reminder' },
          {
            type: 'table',
            label: 'Awaiting reply',
            sampleRows: [
              ['Jordan Lee', 'No reply', 'Plus-one?']
            ]
          }
        ]
      },
      {
        name: 'Table planner',
        purpose: 'Assign seats without a spreadsheet.',
        plainSummary: 'The host assigns guests to tables.',
        components: [
          { type: 'app-bar', label: 'Table planner' },
          { type: 'text', label: 'Drag guests onto tables' },
          { type: 'primary-button', label: 'Save seating' }
        ],
        sampleRows: [
          ['Table 1', '8 seats', 'Open'],
          ['Table 2', '6 seats', 'Full']
        ]
      },
      {
        name: 'Your account',
        purpose: 'Profile and preferences.',
        plainSummary: 'The couple updates account details.',
        components: [
          { type: 'app-bar', label: 'Your account' },
          { type: 'primary-button', label: 'Save profile' }
        ]
      }
    ]
  };
}

describe('Sprint 13 content — domain substring traps', () => {
  test('schedule/scheduling do not match edu; barbershop does not match shop', () => {
    assert.notEqual(detectDomain('Appointment scheduling for clinics', ['scheduling']), 'edu');
    assert.notEqual(detectDomain('Barbershop reminders', ['barbershop']), 'commerce');
    assert.notEqual(detectDomain('workshop for makers', ['workshop']), 'booking');
  });
});

describe('Sprint 13 content — no-key fallback ideas (final pipeline)', () => {
  for (const idea of FALLBACK_IDEAS) {
    test(`fallback ${idea.id}: honest screens, no salon leak, no Primary Workflow`, async () => {
      const prev = process.env.OPENAI_API_KEY;
      delete process.env.OPENAI_API_KEY;
      try {
        const { specV2, source } = await generateIdeaContentSpec(idea.input, {
          skipLlm: true,
          apiKey: ''
        });
        assert.equal(source, 'deterministic');
        assertFallbackInvariants(specV2, idea);

        // Also through the wizard pipeline (later refine step must not reintroduce salon copy).
        const pipeline = await runWizardEnglishPipeline(idea.input, {
          skipLlm: true,
          generateFounderSpecV2: async (input, deps) => generateFounderSpecV2(input, { ...deps, skipLlm: true }),
          normalizeWizardInput: async (input) => ({
            input: {
              ...input,
              appName: clean(input.appName) || idea.input.appName,
              ideaSummary: input.ideaSummary,
              targetUsers: input.targetUsers || '',
              mustHaveFeatures: input.mustHaveFeatures || []
            },
            nameSuggested: !clean(input.appName),
            translated: false
          }),
          suggestAppNameAsync: async () => ({ appName: idea.input.appName })
        });
        assertFallbackInvariants(pipeline.specV2, idea);
      } finally {
        if (prev !== undefined) process.env.OPENAI_API_KEY = prev;
      }
    });
  }

  test('founder copy: owner/reminder screen names alone do not force salon sentences', () => {
    assert.doesNotMatch(
      buildPlainSummary('Owner overview', 'See today', 'Volunteer shift scheduling for a nonprofit'),
      /salon owner reviews|appointments and open slots/i
    );
    assert.doesNotMatch(
      buildPlainSummary('Reminder Settings', 'Set reminders', 'Wedding guest list and RSVP tracking'),
      /clients get appointment reminders|24h before visit/i
    );
    const rows = sampleTableRows(
      'Reminder Settings',
      'Set reminders',
      'Wedding guest list and RSVP tracking'
    );
    assert.doesNotMatch(JSON.stringify(rows), /24h before|SMS/i);
  });

  test('composeOneLiner / inferAudience stay readable', () => {
    assert.match(composeOneLiner('UberDog', 'Pet owners and dog walkers', 'Uber for dog walking'), /UberDog is Uber for dog walking/i);
    assert.doesNotMatch(
      composeOneLiner('UberDog', 'Dog Walking', 'Uber for dog walking'),
      /helps Dog Walking with uber/i
    );
    assert.doesNotMatch(inferAudience('Uber for dog walking', ''), /People who need this product/i);
    assert.doesNotMatch(inferAudience('Uber for dog walking', ''), /^Dog Walking$/i);
    assert.match(inferAudience('Uber for dog walking', ''), /pet|dog|walk/i);
  });

  test('fallback follow-ups: audience, both actions, nouns, and reminder copy', async () => {
    const byId = Object.fromEntries(FALLBACK_IDEAS.map((idea) => [idea.id, idea]));
    const load = async (id) => {
      const { specV2 } = await generateIdeaContentSpec(byId[id].input, { skipLlm: true, apiKey: '' });
      return specV2;
    };
    const names = (spec) => spec.screens.map((s) => s.name).join(' | ');
    const models = (spec) => spec.dataModels.map((m) => m.name);

    const plants = await load('plants');
    assert.match(plants.overview.targetUsers, /people using this tool/i);
    assert.doesNotMatch(plants.overview.targetUsers, /People working on:/i);
    assert.match(names(plants), /water/i);
    assert.match(plants.overview.oneLiner, /^PlantPal helps you water your house plants\.$/i);

    const choir = await load('choir');
    assert.match(choir.overview.targetUsers, /choir conductors/i);
    assert.match(names(choir), /sheet music/i);
    assert.match(names(choir), /rehearsal notes/i);

    const pets = await load('pets');
    assert.match(pets.overview.targetUsers, /neighbours/i);
    assert.match(names(pets), /lost pets/i);
    assert.match(names(pets), /sightings on a map/i);
    assert.doesNotMatch(names(pets), /Share Sightings on$/i);
    assert.ok(models(pets).some((n) => /pet|sighting/i.test(n)));

    const bees = await load('bees');
    assert.match(bees.overview.targetUsers, /beekeepers/i);
    assert.match(names(bees), /hive inspections/i);
    assert.match(names(bees), /honey harvests/i);
    assert.ok(models(bees).some((n) => /hive|inspection|honey|harvest/i.test(n)));

    const law = await load('law');
    assert.match(law.overview.targetUsers, /small law firms/i);
    assert.match(names(law), /client documents/i);
    assert.match(names(law), /case files/i);
    assert.ok(models(law).some((n) => /document|case|file/i.test(n)));

    const volunteer = await load('volunteer');
    assert.doesNotMatch(
      `${names(volunteer)} ${volunteer.screens.map((s) => s.plainSummary).join(' ')}`,
      /Complete the main job on Reminder preferences/i
    );
    assert.match(
      buildPlainSummary(
        'Reminder preferences',
        'Complete the main job on Reminder preferences.',
        byId.volunteer.input.ideaSummary
      ),
      /reminder/i
    );
    assert.doesNotMatch(
      buildPlainSummary(
        'Reminder preferences',
        'Complete the main job on Reminder preferences.',
        byId.volunteer.input.ideaSummary
      ),
      /Complete the main job on /i
    );
  });
});

describe('Sprint 13 content — AI wireframe labels/rows survive end to end', () => {
  test('mocked wedding screens keep custom labels, button text, and sampleRows', async () => {
    const input = FALLBACK_IDEAS.find((c) => c.id === 'wedding').input;
    const ai = weddingAiScreens();

    const { specV2, source, parts } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => ai,
      generateOverviewPart: async () => ({
        oneLiner: 'GuestGlow helps couples track wedding guests and RSVPs.',
        targetUsers: 'Engaged couples',
        buyerPersona: 'Couples planning a wedding.',
        nonGoals: ['No vendor marketplace in v1'],
        successMetrics: ['One wedding season'],
        channels: ['Invite ten couples', 'Post in a wedding group', 'Ask two planners'],
        hooks: ['Guest list clarity'],
        checklist: Array.from({ length: 8 }, (_, i) => ({
          id: `gtm-${i + 1}`,
          text: `Step ${i + 1}`,
          phase: i < 3 ? 'Pre-Launch' : i < 6 ? 'Launch Day' : 'First 100 Users'
        }))
      }),
      generateArchitecturePart: async () => ({
        dataModels: [
          { name: 'User', description: 'Account', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Guest', description: 'Invitee', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Rsvp', description: 'Reply', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Table', description: 'Seating', fields: [{ name: 'id', type: 'string', required: true }] }
        ],
        endpoints: [
          { method: 'POST', path: '/api/v1/guest-glow/auth/login', purpose: 'Sign in', auth: 'public' },
          { method: 'GET', path: '/api/v1/guest-glow/me', purpose: 'Profile', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/guest-glow/guests', purpose: 'List', auth: 'bearer' },
          { method: 'POST', path: '/api/v1/guest-glow/guests', purpose: 'Create', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/guest-glow/rsvps', purpose: 'List RSVPs', auth: 'bearer' }
        ]
      }),
      generateLinksPart: async () => ({
        requirements: ai.screens.map((s, i) => ({
          id: `REQ-00${i + 1}`,
          title: s.name,
          description: s.purpose,
          acceptanceCriteria: ['Loads', 'Saves'],
          screenIds: [`SCR-00${i + 1}`]
        })),
        tasks: ai.screens.map((s, i) => ({
          id: `TASK-00${i + 1}`,
          title: `Ship ${s.name}`,
          requirementIds: [`REQ-00${i + 1}`],
          screenIds: [`SCR-00${i + 1}`]
        }))
      })
    });

    assert.equal(source, 'llm');
    assert.equal(parts.screens.ok, true);

    const guest = specV2.screens.find((s) => /guest list/i.test(s.name));
    assert.ok(guest, 'Guest list screen missing');
    const comps = guest.wireframe?.components || [];
    const labels = comps.map((c) => c.label).join(' | ');
    assert.match(labels, /RSVP overview for your wedding/i);
    assert.match(labels, /Confirmed guests|Add guest/i);
    assert.doesNotMatch(labels, /What needs attention/i);

    const button = comps.find((c) => /button|cta|primary/i.test(c.type));
    assert.equal(button?.label, 'Add guest');

    const table = comps.find((c) => /table|list/i.test(c.type));
    assert.ok(table?.sampleRows?.length, 'sampleRows missing on table');
    assert.match(JSON.stringify(table.sampleRows), /Alex Chen/);
    assert.doesNotMatch(JSON.stringify(table.sampleRows), /Today'?s next step|Ready/i);
    assert.doesNotMatch(specBlob(specV2), /24h before visit|What needs attention/i);

    // Later founder-copy pass must not wipe AI content.
    const again = applyFounderScreenCopy(specV2, {
      ideaSummary: input.ideaSummary,
      appName: input.appName,
      preserveAiWireframes: true
    });
    const guest2 = again.screens.find((s) => /guest list/i.test(s.name));
    assert.match(JSON.stringify(guest2.wireframe.components), /Alex Chen|Add guest|RSVP overview/i);

    // Full wizard refine path.
    const pipeline = await runWizardEnglishPipeline(input, {
      generateFounderSpecV2: async () => ({ specV2, source: 'llm', parts }),
      normalizeWizardInput: async (raw) => ({
        input: { ...raw, appName: input.appName },
        nameSuggested: false,
        translated: false
      }),
      suggestAppNameAsync: async () => ({ appName: input.appName })
    });
    const guest3 = pipeline.specV2.screens.find((s) => /guest list/i.test(s.name));
    assert.match(JSON.stringify(guest3.wireframe.components), /Alex Chen|Add guest|RSVP overview/i);
  });
});

describe('Sprint 13 content — empty {} parts are not ok', () => {
  test('{} payload for each part marks ok:false and does not claim llm', async () => {
    const input = FALLBACK_IDEAS[3].input; // dog walking
    const { source, parts, specV2 } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => ({}),
      generateOverviewPart: async () => ({}),
      generateArchitecturePart: async () => ({}),
      generateLinksPart: async () => ({})
    });
    assert.equal(parts.screens.ok, false);
    assert.equal(parts.overview.ok, false);
    assert.equal(parts.architecture.ok, false);
    assert.equal(parts.links.ok, false);
    assert.equal(source, 'deterministic');
    assertFallbackInvariants(specV2, FALLBACK_IDEAS[3]);
  });

  test('overview {} alone cannot flip source to llm/partial as success', async () => {
    const input = FALLBACK_IDEAS[0].input;
    const { source, parts } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => {
        throw new Error('down');
      },
      generateOverviewPart: async () => ({}),
      generateArchitecturePart: async () => {
        throw new Error('down');
      },
      generateLinksPart: async () => {
        throw new Error('down');
      }
    });
    assert.equal(parts.overview.ok, false);
    assert.match(String(parts.overview.reason || ''), /invalid/i);
    assert.equal(source, 'deterministic');
  });
});

describe('Sprint 13 content — parallel parts + source truth', () => {
  test('all parts succeed → source llm', async () => {
    const input = {
      ...FALLBACK_IDEAS[0].input,
      mustHaveFeatures: ['Appointment scheduling', 'Client reminders']
    };
    const { source, parts, specV2 } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => ({
        screens: [
          {
            name: 'Book an appointment',
            purpose: 'Pick a time.',
            plainSummary: 'The customer books a haircut.',
            components: [
              { type: 'primary-button', label: 'Confirm cut' },
              { type: 'table', label: 'Open chairs', sampleRows: [['Tue 10:00', 'Maya', 'Open']] }
            ]
          },
          {
            name: 'Reminder preferences',
            purpose: 'Choose reminder timing.',
            plainSummary: 'The owner sets reminder timing.',
            components: [{ type: 'primary-button', label: 'Save reminders' }]
          },
          {
            name: 'Your account',
            purpose: 'Profile.',
            plainSummary: 'The user updates account details.',
            components: [{ type: 'primary-button', label: 'Save profile' }]
          }
        ]
      }),
      generateOverviewPart: async () => ({
        oneLiner: 'Easy Cut helps barbershop owners keep appointments clear.',
        targetUsers: 'Barbershop owners',
        buyerPersona: 'Barbershop owners.',
        nonGoals: ['No marketplace'],
        successMetrics: ['10 salons'],
        channels: ['Invite ten', 'Post locally', 'Ask two shops'],
        hooks: ['Clear appointments'],
        checklist: Array.from({ length: 8 }, (_, i) => ({
          id: `gtm-${i + 1}`,
          text: `Step ${i + 1}`,
          phase: 'Pre-Launch'
        }))
      }),
      generateArchitecturePart: async () => ({
        dataModels: [
          { name: 'User', description: 'Account', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Appointment', description: 'Visit', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Reminder', description: 'Nudge', fields: [{ name: 'id', type: 'string', required: true }] }
        ],
        endpoints: [
          { method: 'POST', path: '/api/v1/easy-cut/auth/login', purpose: 'Sign in', auth: 'public' },
          { method: 'GET', path: '/api/v1/easy-cut/me', purpose: 'Profile', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/easy-cut/appointments', purpose: 'List', auth: 'bearer' },
          { method: 'POST', path: '/api/v1/easy-cut/appointments', purpose: 'Create', auth: 'bearer' }
        ]
      }),
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Book',
            description: 'Book',
            acceptanceCriteria: ['Can book', 'Sees confirmation'],
            screenIds: ['SCR-001']
          },
          {
            id: 'REQ-002',
            title: 'Reminders',
            description: 'Reminders',
            acceptanceCriteria: ['Can save', 'Shows rules'],
            screenIds: ['SCR-002']
          },
          {
            id: 'REQ-003',
            title: 'Account',
            description: 'Account',
            acceptanceCriteria: ['Can edit', 'Saves'],
            screenIds: ['SCR-003']
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Ship book', requirementIds: ['REQ-001'], screenIds: ['SCR-001'] },
          { id: 'TASK-002', title: 'Ship reminders', requirementIds: ['REQ-002'], screenIds: ['SCR-002'] },
          { id: 'TASK-003', title: 'Ship account', requirementIds: ['REQ-003'], screenIds: ['SCR-003'] }
        ]
      })
    });
    assert.equal(source, 'llm');
    assert.equal(parts.screens.ok, true);
    assert.equal(parts.overview.ok, true);
    assert.equal(parts.architecture.ok, true);
    assert.equal(parts.links.ok, true);
    const book = specV2.screens.find((s) => /book/i.test(s.name));
    assert.match(JSON.stringify(book.wireframe.components), /Confirm cut|Open chairs|Maya/);
  });

  test('all parts down → source deterministic and still valid', async () => {
    const idea = FALLBACK_IDEAS[1];
    const { specV2, source, parts } = await generateIdeaContentSpec(idea.input, {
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
    assertFallbackInvariants(specV2, idea);
  });

  test('generateFounderSpecV2 skipLlm uses safe fallback', async () => {
    const { specV2, source } = await generateFounderSpecV2(FALLBACK_IDEAS[2].input, { skipLlm: true });
    assert.equal(source, 'deterministic');
    assertFallbackInvariants(specV2, FALLBACK_IDEAS[2]);
  });
});

describe('Sprint 13 content — buildSafeIdeaSpec helpers', () => {
  test('empty features never invent Primary workflow / primarys', () => {
    const spec = buildSafeIdeaSpec({
      appName: 'Solo',
      ideaSummary: 'A quiet notes app for writers',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: ['email'],
      launchGoal: 'First 10 writers'
    });
    assert.doesNotMatch(specBlob(spec), BANNED_FALLBACK);
    assert.doesNotMatch(specBlob(spec), /Primary workflow|\/primarys/i);
    assert.ok(spec.screens.every((s) => !/primary workflow/i.test(s.name)));
  });

  test('empty-feature coreGoals skip account/settings screen titles', () => {
    const spec = buildSafeIdeaSpec({
      appName: 'Garage Pilot',
      ideaSummary: 'Help garage owners manage appointments and reminders',
      targetUsers: '',
      mustHaveFeatures: [],
      selectedIntegrations: [],
      launchGoal: '10 garages'
    });
    const goals = spec.brief.coreGoals || [];
    assert.ok(goals.length >= 1, 'expected at least one product goal');
    for (const goal of goals) {
      assert.doesNotMatch(goal, /\b(account|profile|settings|preferences?)\b/i);
      assert.doesNotMatch(goal, /^reminder preferences$/i);
      assert.doesNotMatch(goal, /^your account$/i);
    }
    assert.ok(
      goals.some((g) => /appoint|manage|book|remind/i.test(g)),
      `expected a product goal, got ${JSON.stringify(goals)}`
    );
  });

  test('chosen features stay in coreGoals even when screen-like', async () => {
    const { specV2 } = await generateIdeaContentSpec(
      {
        appName: 'Acme',
        ideaSummary: 'A CRM for freelancers',
        mustHaveFeatures: ['User Accounts', 'Dashboard', 'Follow-ups'],
        selectedIntegrations: [],
        launchGoal: '10 freelancers'
      },
      { skipLlm: true }
    );
    assert.deepEqual(specV2.brief.coreGoals, ['User Accounts', 'Dashboard', 'Follow-ups']);
  });
});
