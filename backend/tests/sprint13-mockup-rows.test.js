'use strict';

/**
 * Sprint 13 — App Screen rows, chosen integrations, checklist phases, and rename.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildSafeIdeaSpec,
  generateIdeaContentSpec,
  assignChecklistPhase,
  PART_TOKEN_BUDGETS,
  DEFAULT_OVERALL_BUDGET_MS
} = require('../server/spec-v2/idea-content-generator');
const {
  buildFounderWireframe,
  sanitizeSampleRows,
  sanitizeAccountScreenComponents
} = require('../server/spec-v2/screen-founder-copy');
const {
  renameAppInSpec,
  replaceAppNamePhrase,
  RENAME_REPLACE_RULE
} = require('../server/spec-v2/app-naming');
const { applyQuickAdd } = require('../server/spec-v2/quick-add-mutator');

const BAD_ROWS = [
  ['Date', 'Time', 'Patient Name'],
  ['Setting', 'Current Value', 'Change'],
  ['1234 5678 9012 3456', '12/25', '123'],
  ['5', '20', '3'],
  ['Yes', '1 hour before', 'SMS'],
  ['No'],
  ['Dog', 'Cat', 'Bird'],
  ['Image1', 'Image2', 'Image3'],
  ['photo1.jpg', 'photo2.jpg', 'photo3.jpg'],
  ['2023-10-01', 'Maya', 'Booked'],
  ['Pay Now'],
  ['Edit', 'Submit', 'View Map']
];

function tableOf(wireframe) {
  return (wireframe.components || []).find((c) => /table|list/i.test(c.type));
}

describe('Sprint 13 mockup rows', () => {
  test('production bad rows are dropped or rewritten, and filler headings stay out', () => {
    const cleaned = sanitizeSampleRows(BAD_ROWS);
    const blob = JSON.stringify(cleaned);
    assert.doesNotMatch(blob, /Patient Name|Current Value|1234 5678|photo1\.jpg|Image1|Dog/);
    assert.doesNotMatch(blob, /2023-10-01/);
    assert.doesNotMatch(blob, /Pay Now|View Map/);
    assert.equal(cleaned.some((row) => row[0] === 'Yes' || row[0] === 'No'), false);
    assert.ok(cleaned.length <= 1);
    if (cleaned.length) {
      assert.match(cleaned[0][0], /Sun|Mon|Tue|Wed|Thu|Fri|Sat|Today|Tomorrow|Yesterday/);
      assert.equal(cleaned[0][1], 'Maya');
    }

    const withOpen = sanitizeSampleRows([['Essay help', 'Thu 17:30', 'Open']]);
    assert.deepEqual(withOpen, [['Essay help', 'Thu 17:30', 'Open']]);
    const withNew = sanitizeSampleRows([['Login help', 'Sam', 'New']]);
    assert.deepEqual(withNew, [['Login help', 'Sam', 'New']]);
    const withConfirmed = sanitizeSampleRows([['Next step', 'Tue 10:00', 'Confirmed']]);
    assert.deepEqual(withConfirmed, [['Next step', 'Tue 10:00', 'Confirmed']]);
    const openTitle = sanitizeSampleRows([['Open', 'Maya', 'Booked']]);
    assert.deepEqual(openTitle, []);
    const buttonStatus = sanitizeSampleRows([['Invoice', 'Alex', 'Pay Now']]);
    assert.deepEqual(buttonStatus, [['Invoice', 'Alex', '']]);

    const wireframe = buildFounderWireframe('User Profile', 'Review account details', 'REQ-001', {
      ideaSummary: 'Clinic booking for patients',
      listTitle: 'Upcoming appointments',
      sampleRows: BAD_ROWS.slice(0, 3),
      primaryAction: 'Save profile'
    });
    const table = tableOf(wireframe);
    assert.equal(table, undefined);
    const labels = (wireframe.components || []).map((c) => c.label).join(' | ');
    assert.doesNotMatch(labels, /Upcoming appointments|What needs attention|Scheduled walks|Today/);
  });

  test('structured rows become title, detail, status and keep a screen-specific heading', () => {
    const wireframe = buildFounderWireframe('Guest list', 'Track wedding RSVPs', 'REQ-001', {
      ideaSummary: 'Wedding guest list and RSVP tracking',
      listTitle: 'Confirmed guests',
      rows: [
        { title: 'Alex Chen', detail: 'Tue 10:00', status: 'Yes' },
        { title: 'Sam Rivera', detail: 'Tomorrow', status: 'Pending' }
      ],
      primaryAction: 'Add guest'
    });
    const table = tableOf(wireframe);
    assert.equal(table.label, 'Confirmed guests');
    assert.deepEqual(table.sampleRows[0], ['Alex Chen', 'Tue 10:00', 'Yes']);
    assert.deepEqual(table.sampleRows[1], ['Sam Rivera', 'Tomorrow', 'Pending']);
    const button = wireframe.components.find((c) => /button/i.test(c.type));
    assert.equal(button.label, 'Add guest');
  });

  test('form fields use input label and example, and never a password', () => {
    const wireframe = buildFounderWireframe('Account settings', 'Update profile details', 'REQ-002', {
      ideaSummary: 'Wedding guest list',
      fields: [
        { label: 'Display name', example: 'Alex Chen' },
        { label: 'Password', example: 'secret-pass' },
        { label: 'Reminder time', example: 'Tue 10:00' }
      ],
      primaryAction: 'Save profile'
    });
    const fields = wireframe.components.filter((c) => c.type === 'input');
    assert.ok(fields.length >= 1);
    assert.equal(fields[0].label, 'Display name');
    assert.equal(fields[0].example, 'Alex Chen');
    assert.equal(fields.some((c) => /password/i.test(`${c.label} ${c.example || ''}`)), false);
    assert.equal(tableOf(wireframe), undefined);
  });

  test('account screen does not keep a password beside success and error messages', () => {
    const cleaned = sanitizeAccountScreenComponents('Account settings', 'Manage sign-in', [
      { type: 'input', label: 'Password', example: 'hunter2' },
      { type: 'text', label: 'Saved successfully' },
      { type: 'text', label: 'Could not save. Try again.' },
      { type: 'primary-button', label: 'Save changes' }
    ]);
    const blob = JSON.stringify(cleaned);
    assert.doesNotMatch(blob, /hunter2|Password/);
    assert.match(blob, /Save changes/);
  });

  test('fallback spec lists only chosen integrations and plain acceptance copy', () => {
    const none = buildSafeIdeaSpec({
      appName: 'GuestGlow',
      ideaSummary: 'Wedding guest list and RSVP tracking',
      targetUsers: 'Engaged couples',
      mustHaveFeatures: ['Guest list', 'RSVP tracker'],
      selectedIntegrations: [],
      launchGoal: 'One wedding season'
    });
    assert.deepEqual(none.integrations, []);
    const blob = JSON.stringify(none);
    assert.doesNotMatch(blob, /Email Delivery|Product Analytics/);
    const acceptance = none.requirements.flatMap((req) => req.acceptanceCriteria || []).join(' ');
    assert.doesNotMatch(acceptance, /without a refresh hack|in plain English/);
    assert.doesNotMatch(none.requirements.map((req) => req.description).join(' '), /as part of:/);
    assert.match(none.requirements[0].description, /lets users manage their accounts|People use /);

    const chosen = buildSafeIdeaSpec({
      appName: 'GuestGlow',
      ideaSummary: 'Wedding guest list and RSVP tracking',
      targetUsers: 'Engaged couples',
      mustHaveFeatures: ['Guest list'],
      selectedIntegrations: ['whatsapp'],
      launchGoal: 'One wedding season'
    });
    assert.equal(chosen.integrations.length, 1);
    assert.match(chosen.integrations[0].name, /WhatsApp/);
    assert.equal(chosen.integrations[0].status, undefined);
  });

  test('checklist phases move building, announcing, and feedback to the right stage', async () => {
    assert.equal(assignChecklistPhase('Design the interface', 'Launch Day'), 'Pre-Launch');
    assert.equal(assignChecklistPhase('Develop core functionality', 'First 100 Users'), 'Pre-Launch');
    assert.equal(assignChecklistPhase('Announce the launch to invited guests', 'Pre-Launch'), 'Launch Day');
    assert.equal(assignChecklistPhase('Ask pilots for feedback', 'Launch Day'), 'First 100 Users');

    const input = {
      appName: 'GuestGlow',
      ideaSummary: 'Wedding guest list and RSVP tracking',
      targetUsers: 'Engaged couples',
      mustHaveFeatures: ['Guest list'],
      selectedIntegrations: [],
      launchGoal: 'One wedding season'
    };
    const { specV2 } = await generateIdeaContentSpec(input, {
      generateScreensPart: async () => ({
        screens: [
          {
            name: 'Guest list',
            purpose: 'Update guests and track RSVPs.',
            plainSummary: 'The host updates guests and tracks RSVPs.',
            listTitle: 'Confirmed guests',
            primaryAction: 'Add guest',
            rows: [
              { title: 'Alex Chen', detail: 'Table 4', status: 'Yes' },
              { title: 'Sam Rivera', detail: 'Table 2', status: 'Pending' }
            ]
          },
          {
            name: 'Account settings',
            purpose: 'Update profile details.',
            plainSummary: 'The couple updates account details.',
            primaryAction: 'Save profile',
            fields: [
              { label: 'Display name', example: 'Alex Chen' },
              { label: 'Password', example: 'hunter2' }
            ]
          }
        ]
      }),
      generateOverviewPart: async () => ({
        oneLiner: 'GuestGlow helps couples track wedding guests and RSVPs.',
        targetUsers: 'Engaged couples',
        buyerPersona: 'Couples planning a wedding.',
        nonGoals: ['No vendor marketplace'],
        successMetrics: ['One season'],
        channels: ['Invite ten couples', 'Post in a group', 'Ask two planners'],
        hooks: ['Guest list clarity'],
        checklist: [
          { id: 'gtm-1', text: 'Write the launch note', phase: 'Pre-Launch' },
          { id: 'gtm-2', text: 'List five couples to invite', phase: 'Pre-Launch' },
          { id: 'gtm-3', text: 'Prepare a short walkthrough', phase: 'Pre-Launch' },
          { id: 'gtm-4', text: 'Design the interface', phase: 'Launch Day' },
          { id: 'gtm-5', text: 'Announce the launch', phase: 'Launch Day' },
          { id: 'gtm-6', text: 'Check the first sessions', phase: 'Launch Day' },
          { id: 'gtm-7', text: 'Develop core functionality', phase: 'First 100 Users' },
          { id: 'gtm-8', text: 'Ask pilots for feedback', phase: 'First 100 Users' }
        ]
      }),
      generateArchitecturePart: async () => ({
        dataModels: [
          { name: 'User', description: 'Account', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Guest', description: 'Invitee', fields: [{ name: 'id', type: 'string', required: true }] },
          { name: 'Rsvp', description: 'Reply', fields: [{ name: 'id', type: 'string', required: true }] }
        ],
        endpoints: [
          { method: 'POST', path: '/api/v1/guest-glow/auth/login', purpose: 'Sign in', auth: 'public' },
          { method: 'GET', path: '/api/v1/guest-glow/guests', purpose: 'List', auth: 'bearer' },
          { method: 'POST', path: '/api/v1/guest-glow/guests', purpose: 'Create', auth: 'bearer' },
          { method: 'GET', path: '/api/v1/guest-glow/rsvps', purpose: 'List', auth: 'bearer' }
        ]
      }),
      generateLinksPart: async () => ({
        requirements: [
          {
            id: 'REQ-001',
            title: 'Guest list',
            description: 'Track guests.',
            acceptanceCriteria: ['Loads', 'Saves']
          }
        ],
        tasks: [{ id: 'TASK-001', title: 'Ship guest list', requirementIds: ['REQ-001'] }]
      })
    });

    const byText = Object.fromEntries((specV2.gtm.checklist || []).map((item) => [item.text, item.phase]));
    assert.equal(byText['Design the interface'], 'Pre-Launch');
    assert.equal(byText['Develop core functionality'], 'Pre-Launch');
    assert.equal(byText['Announce the launch'], 'Launch Day');
    assert.equal(byText['Ask pilots for feedback'], 'First 100 Users');
    assert.deepEqual(specV2.integrations, []);

    const account = specV2.screens.find((s) => /account/i.test(s.name));
    assert.ok(account);
    assert.doesNotMatch(JSON.stringify(account.wireframe), /hunter2|Password/);
  });

  test('rename replaces distinctive names as a whole phrase; common words stay protective', () => {
    assert.equal(RENAME_REPLACE_RULE.wholePhrase, true);
    assert.equal(RENAME_REPLACE_RULE.commonWordExactCase, true);
    assert.equal(RENAME_REPLACE_RULE.commonWordProtectOrdinaryCopy, true);
    assert.ok(RENAME_REPLACE_RULE.skipKeys.includes('id'));
    assert.ok(RENAME_REPLACE_RULE.skipKeys.includes('route'));

    assert.equal(replaceAppNamePhrase('Cut+ helps owners', 'Cut+', 'ClipSync'), 'ClipSync helps owners');
    assert.equal(replaceAppNamePhrase('Use Cut+Plus today', 'Cut+', 'ClipSync'), 'Use Cut+Plus today');
    assert.equal(replaceAppNamePhrase('Book an appointment', 'Book', 'NewName'), 'Book an appointment');
    assert.equal(replaceAppNamePhrase('Tasks for the MVP', 'Tasks', 'NewName'), 'Tasks for the MVP');
    assert.equal(replaceAppNamePhrase('Open Tasks', 'Tasks', 'NewName'), 'Open Tasks');
    assert.equal(replaceAppNamePhrase('Ship Shift', 'Shift', 'Rosterly'), 'Ship Shift');
    assert.equal(replaceAppNamePhrase('Pick a shift today', 'Shift', 'Rosterly'), 'Pick a shift today');
    assert.equal(replaceAppNamePhrase('try Shift today', 'Shift', 'Rosterly'), 'try Rosterly today');
    assert.equal(replaceAppNamePhrase('Shifty plans', 'Shift', 'Rosterly'), 'Shifty plans');

    const spec = buildSafeIdeaSpec({
      appName: 'Cut+',
      ideaSummary: 'Simple invoicing for freelancers',
      targetUsers: 'Freelancers',
      mustHaveFeatures: ['Create invoice'],
      selectedIntegrations: ['stripe'],
      launchGoal: '50 users'
    });
    spec.brief.vision = 'Cut+ keeps invoices in one place.';
    spec.tasks[0].description = 'Ship the first invoice flow for Cut+.';
    spec.screens[0].purpose = 'Create an invoice in Cut+.';
    const route = spec.screens[0].route;
    const id = spec.screens[0].id;
    spec.screens[0].code = 'Cut+';

    const renamed = renameAppInSpec(spec, 'Ledgerly').specV2;
    assert.equal(renamed.title, 'Ledgerly');
    assert.match(renamed.brief.vision, /Ledgerly keeps invoices/);
    assert.doesNotMatch(renamed.brief.vision, /Cut\+/);
    assert.match(renamed.tasks[0].description, /Ledgerly/);
    assert.match(renamed.screens[0].purpose, /Ledgerly/);
    assert.equal(renamed.screens[0].route, route);
    assert.equal(renamed.screens[0].id, id);
    assert.equal(renamed.screens[0].code, 'Cut+');

    const shiftSpec = buildSafeIdeaSpec({
      appName: 'Shift',
      ideaSummary: 'Volunteer shift scheduling for a nonprofit',
      targetUsers: 'Volunteer coordinators',
      mustHaveFeatures: ['Pick a shift'],
      selectedIntegrations: [],
      launchGoal: '20 volunteers'
    });
    shiftSpec.brief.vision = 'Shift helps coordinators fill open slots.';
    shiftSpec.brief.problem = 'Coordinators still pick a shift by text.';
    shiftSpec.overview.oneLiner = 'Teams try Shift today for weekend coverage.';
    shiftSpec.tasks[0].title = 'Ship Shift';
    const { specV2 } = applyQuickAdd(shiftSpec, { kind: 'rename', name: 'Rosterly' });
    assert.equal(specV2.title, 'Rosterly');
    assert.match(specV2.brief.vision, /^Rosterly helps/);
    assert.match(specV2.brief.problem, /pick a shift by text/);
    assert.doesNotMatch(specV2.brief.problem, /Rosterly/);
    assert.match(specV2.overview.oneLiner, /try Rosterly today/);
    assert.equal(specV2.tasks[0].title, 'Ship Shift');
  });

  test('screens token cap keeps 40 percent headroom and the pipeline stays inside 20s', () => {
    const realistic = {
      screens: Array.from({ length: 6 }, (_, i) => ({
        name: `Screen name ${i + 1}`,
        purpose: 'The user finishes the main step on this screen.',
        plainSummary: 'A short plain summary of what this screen is for.',
        listTitle: 'Open records',
        primaryAction: 'Save record',
        rows: [
          { title: 'Alex Chen', detail: 'Tue 10:00', status: 'Booked' },
          { title: 'Sam Rivera', detail: 'Tomorrow', status: 'Open' }
        ]
      }))
    };
    const tokens = Math.ceil(JSON.stringify(realistic).length / 4);
    assert.ok(tokens >= 400, `realistic answer too small: ${tokens}`);
    assert.ok(
      PART_TOKEN_BUDGETS.screens >= Math.ceil(tokens * 1.4),
      `screens cap ${PART_TOKEN_BUDGETS.screens} needs 40% headroom over ${tokens}`
    );
    assert.ok(DEFAULT_OVERALL_BUDGET_MS <= 20000);
  });
});
