import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FORBIDDEN_TYPE_NAMES,
  actionButtonLabel,
  cellLooksLikeTimeSlot,
  inferScreenKind,
  isColumnHeaderRow,
  renderScreenMockupHtml,
  tableRowsForComponent
} from './screen-mockups.js';

test('inferScreenKind recognizes common screen kinds', () => {
  assert.equal(inferScreenKind({ name: 'Book Appointment' }), 'calendar');
  assert.equal(inferScreenKind({ name: 'Home Dashboard', purpose: 'See metrics' }), 'dashboard');
  assert.equal(inferScreenKind({ name: 'Account Settings' }), 'settings');
  assert.equal(inferScreenKind({ name: 'Checkout' }), 'checkout');
  assert.equal(inferScreenKind({ name: 'Team Chat' }), 'chat');
});

test('mockup never shows raw component type names', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-001',
    name: 'User Accounts',
    plainSummary: 'People sign in and manage their profile.',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Accounts' },
        { id: 'c2', type: 'table', label: 'User Accounts list', sampleRows: [['Alex', 'Admin', 'Active']] },
        { id: 'c3', type: 'form', label: 'Invite teammate' },
        { id: 'c4', type: 'card', label: 'Plan summary' },
        { id: 'c5', type: 'primary-button', label: 'Save changes' }
      ]
    }
  });
  assert.match(html, /data-testid="screen-mockup"/);
  assert.match(html, /Accounts/);
  assert.match(html, /User Accounts list/);
  assert.match(html, /Alex/);
  assert.match(html, /Invite teammate/);
  assert.match(html, /Save changes/);
  assert.match(html, /<button[^>]*data-testid="mockup-primary-button"[^>]*>Save changes<\/button>/);
  assert.match(html, /data-testid="mockup-topbar"/);
  assert.match(html, /data-testid="mockup-account-icon"/);
  assert.doesNotMatch(html, />Account</); // no large Account CTA
  const stripped = html.replace(/class="[^"]*"/g, '').replace(/data-[a-z-]+="[^"]*"/g, '');
  for (const forbidden of [
    'app-bar',
    'appbar',
    'text-input',
    'email-chips',
    'filter-bar',
    'primary-button',
    'secondary-button',
    'metrics-row',
    'kanban'
  ]) {
    assert.doesNotMatch(stripped, new RegExp(`\\b${forbidden}\\b`, 'i'));
  }
  assert.doesNotMatch(stripped, />\s*table\s*</i);
  assert.doesNotMatch(stripped, />\s*form\s*</i);
  assert.doesNotMatch(stripped, />\s*card\s*</i);
  assert.doesNotMatch(stripped, />\s*list\s*</i);
  assert.ok(FORBIDDEN_TYPE_NAMES.includes('app-bar'));
});

test('button component type always renders as a button with its own label', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-001',
    name: 'Book a haircut',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Easy Cut' },
        {
          id: 'c2',
          type: 'table',
          label: 'Open times',
          sampleRows: [
            ['Tue 10:00', 'Jordan', 'Open'],
            ['Tue 11:30', 'Alex', 'Booked']
          ]
        },
        { id: 'c3', type: 'primary-button', label: 'Confirm booking' }
      ]
    }
  });
  assert.match(html, /<button[^>]*data-testid="mockup-primary-button"[^>]*>Confirm booking<\/button>/);
  assert.match(html, /data-testid="mockup-slots"|data-testid="mockup-slot-selected"/);
  // Confirm booking must not appear only as a list row of grey boxes.
  assert.doesNotMatch(html, /s2-mockup__list-name[^>]*>Confirm booking</);
});

test('actionButtonLabel uses whole words and prefers the screen name', () => {
  const cont = { type: 'primary-button', label: 'Continue' };
  assert.equal(
    actionButtonLabel(cont, {
      name: 'Client List',
      purpose: 'see clients and add new ones'
    }),
    'Add client'
  );
  assert.equal(
    actionButtonLabel(cont, {
      name: 'Dashboard',
      purpose: 'overview with sending digests'
    }),
    'Continue'
  );
  assert.equal(
    actionButtonLabel(cont, {
      name: 'Home',
      purpose: 'see today’s schedule'
    }),
    'Continue'
  );
  assert.equal(
    actionButtonLabel(cont, {
      name: 'Home',
      purpose: 'add new clients and see today’s schedule'
    }),
    'Add clients'
  );
  assert.equal(
    actionButtonLabel(cont, {
      name: 'Overview',
      purpose: 'create reports for owners'
    }),
    'Create Overview'
  );
  assert.equal(
    actionButtonLabel(cont, { name: 'Address Book', purpose: 'add contacts' }),
    'Continue with Address Book'
  );
  assert.equal(
    actionButtonLabel(cont, { name: 'News Feed', purpose: 'new posts arrive here' }),
    'Continue with News Feed'
  );
  assert.equal(
    actionButtonLabel(cont, { name: 'Renewals', purpose: 'renew subscriptions' }),
    'Continue with Renewals'
  );
  assert.equal(actionButtonLabel(cont, { name: 'Checkout', purpose: 'pay now' }), 'Continue');
  assert.equal(
    actionButtonLabel(cont, { name: 'Booking', purpose: 'pick a time' }),
    'Confirm Booking'
  );
  assert.equal(
    actionButtonLabel(cont, { name: 'Settings', purpose: 'update preferences' }),
    'Save'
  );
});

test('destructive primary labels become create or continue actions', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-009',
    name: 'Booking list',
    purpose: 'Create and confirm appointments',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Booking list' },
        {
          id: 'c2',
          type: 'table',
          label: 'Today',
          sampleRows: [['Haircut with Anna', 'Tue 10:00 · 30 mins', 'Confirmed']]
        },
        { id: 'c3', type: 'primary-button', label: 'Cancel' }
      ]
    }
  });
  assert.match(html, /data-testid="mockup-primary-button"/);
  assert.doesNotMatch(html, /data-testid="mockup-primary-button"[^>]*>Cancel</);
  assert.match(html, /Confirm Booking list|Create Booking list|Continue/);
  assert.match(html, /s2-mockup__status[^>]*>Confirmed</);
});

test('list rows put title and status on one line with detail below', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-010',
    name: 'Pipeline',
    purpose: 'Track deals',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Pipeline' },
        {
          id: 'c2',
          type: 'card',
          label: 'Deals',
          sampleRows: [['Acme Series A', '$18k · Maya', 'Negotiation']]
        }
      ]
    }
  });
  assert.match(html, /s2-mockup__list-top/);
  assert.match(html, /s2-mockup__list-name[^>]*>Acme Series A</);
  assert.match(html, /s2-mockup__status[^>]*>Negotiation</);
  assert.match(html, /s2-mockup__list-detail[^>]*>\$18k · Maya</);
});

test('names like Alex/Sam are list rows, not time-slot chips', () => {
  assert.equal(cellLooksLikeTimeSlot('Haircut / with Alex'), false);
  assert.equal(cellLooksLikeTimeSlot('Oil change with Sam'), false);
  assert.equal(cellLooksLikeTimeSlot('Tue 10:00'), true);
  assert.equal(cellLooksLikeTimeSlot('10:00 am'), true);
  const html = renderScreenMockupHtml({
    id: 'SCR-011',
    name: 'Home',
    purpose: 'See today’s schedule',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Home' },
        {
          id: 'c2',
          type: 'table',
          label: 'Today',
          sampleRows: [['Haircut / with Alex', 'Salon Bliss - Tue 10:00', 'Confirmed']]
        }
      ]
    }
  });
  assert.match(html, /s2-mockup__list-top/);
  assert.match(html, /s2-mockup__list-name[^>]*>Haircut \/ with Alex</);
  assert.match(html, /s2-mockup__list-detail[^>]*>Salon Bliss - Tue 10:00</);
  assert.doesNotMatch(html, /s2-mockup__slot-chip/);
});

test('generic Continue is rewritten from the screen name; duplicate text+card is collapsed', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-001',
    name: 'Report Lost Pets',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Report Lost Pets' },
        { id: 'c2', type: 'text', label: 'Use this screen to report lost pets.' },
        { id: 'c3', type: 'card', label: 'Use this screen to report lost pets.' },
        { id: 'c4', type: 'primary-button', label: 'Continue' }
      ]
    }
  });
  const matches = html.match(/Use this screen to report lost pets\./g) || [];
  assert.equal(matches.length, 1);
  assert.match(html, /Submit Report Lost Pets|Submit/);
  assert.doesNotMatch(html, />Continue</);
});

test('text matching the screen summary is omitted from the mockup body', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-001',
    name: 'Live Map',
    description: 'Complete “Live map” in one clear step.',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Live Map' },
        { id: 'c2', type: 'text', label: 'Complete “Live map” in one clear step.' },
        { id: 'c3', type: 'card', label: 'Complete “Live map” in one clear step.' },
        { id: 'c4', type: 'primary-button', label: 'Continue' }
      ]
    }
  });
  assert.doesNotMatch(html, /Complete .Live map. in one clear step/);
  assert.match(html, /Share location|Open Live Map/);
});

test('tableRowsForComponent prefers sampleRows and shows no list without them', () => {
  const sample = tableRowsForComponent({
    type: 'table',
    label: 'Open times',
    sampleRows: [['Fade haircut', 'Jordan', 'Booked']]
  });
  assert.equal(sample[0][0], 'Fade haircut');

  const barbershop = tableRowsForComponent(
    { type: 'table', label: 'Barbershop open times' },
    { screenName: 'Book a haircut' }
  );
  assert.deepEqual(barbershop, []);

  const volunteer = tableRowsForComponent(
    { type: 'table', label: 'Weekend shifts' },
    { screenName: 'Pick a Shift' }
  );
  assert.deepEqual(volunteer, []);

  const dental = tableRowsForComponent(
    { type: 'table', label: 'Open chairs' },
    { screenName: 'Book a cleaning' }
  );
  assert.deepEqual(dental, []);
});

test('account screen hides a password when success and error messages are both present', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-009',
    name: 'Account settings',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Account settings' },
        { id: 'c2', type: 'input', label: 'Password', example: 'hunter2' },
        { id: 'c3', type: 'text', label: 'Saved successfully' },
        { id: 'c4', type: 'text', label: 'Could not save. Try again.' },
        { id: 'c5', type: 'primary-button', label: 'Save changes' }
      ]
    }
  });
  assert.doesNotMatch(html, /hunter2/);
  assert.doesNotMatch(html, /Password/);
  assert.match(html, /Save changes/);
});

test('form field shows the example value', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-010',
    name: 'Invite a guest',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Invite a guest' },
        { id: 'c2', type: 'input', label: 'Guest name', example: 'Alex Chen' },
        { id: 'c3', type: 'primary-button', label: 'Send invite' }
      ]
    }
  });
  assert.match(html, /Guest name/);
  assert.match(html, /Alex Chen/);
  assert.doesNotMatch(html, /Optional details/);
});

test('empty list renders no invented rows', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-009',
    name: 'Volunteer Notifications',
    wireframe: {
      components: [{ id: 'c1', type: 'list', label: 'Weekend shifts' }]
    }
  });
  assert.doesNotMatch(html, /Volunteer Notifications 1/);
  assert.doesNotMatch(html, />Details</);
  assert.doesNotMatch(html, /s2-mockup__list-row/);
  assert.doesNotMatch(html, /Weekend shifts/);
});

test('saved specs skip a first row that is only column names', () => {
  assert.equal(isColumnHeaderRow(['Date', 'Time', 'Status']), true);
  assert.equal(isColumnHeaderRow(['Name', 'Role', 'Client']), true);
  assert.equal(isColumnHeaderRow(['Alex Chen', 'Yes', 'Table 4']), false);
  const rows = tableRowsForComponent({
    type: 'table',
    sampleRows: [
      ['Date', 'Time', 'Status'],
      ['Tue', '10:00', 'Open']
    ]
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], 'Tue');
});

test('input components render as one labelled field with the example', () => {
  const html = renderScreenMockupHtml({
    id: 'SCR-010',
    name: 'Invite a volunteer',
    wireframe: {
      components: [
        { id: 'c1', type: 'input', label: 'Volunteer name', example: 'Jordan Lee' }
      ]
    }
  });
  assert.match(html, /Volunteer name/);
  assert.match(html, /Jordan Lee/);
  assert.match(html, /data-testid="mockup-field"/);
  assert.doesNotMatch(html, />Notes</);
  assert.doesNotMatch(html, /Optional details/);
});

test('loading/empty/error states use plain English', () => {
  const screen = { id: 'SCR-002', name: 'Inbox', wireframe: { components: [] } };
  assert.match(renderScreenMockupHtml(screen, 'loading'), /Loading Inbox/i);
  assert.match(
    renderScreenMockupHtml(screen, 'empty', { payload: { banner: 'Nothing here yet' } }),
    /Nothing here yet/i
  );
  assert.match(
    renderScreenMockupHtml(screen, 'error', { payload: { banner: 'Something went wrong', cta: 'Retry' } }),
    /Something went wrong|Retry/i
  );
  assert.match(
    renderScreenMockupHtml(screen, 'error', { payload: { cta: 'Retry' } }),
    /<button[^>]*>Retry<\/button>/
  );
});
