import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FORBIDDEN_TYPE_NAMES,
  inferScreenKind,
  neutralRowsFromScreenName,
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

test('tableRowsForComponent prefers sampleRows and never invents yoga/hoodie businesses', () => {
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
  const blob = JSON.stringify(barbershop);
  assert.doesNotMatch(blob, /Sunrise Yoga|Power Flow|Merino Hoodie|Acme deal/i);
  assert.match(blob, /Book a haircut/);

  const volunteer = tableRowsForComponent(
    { type: 'table', label: 'Weekend shifts' },
    { screenName: 'Pick a Shift' }
  );
  assert.doesNotMatch(JSON.stringify(volunteer), /Sunrise Yoga|Merino Hoodie|Acme deal/i);
  assert.match(JSON.stringify(volunteer), /Pick a Shift/);

  const dental = tableRowsForComponent(
    { type: 'table', label: 'Open chairs' },
    { screenName: 'Book a cleaning' }
  );
  assert.doesNotMatch(JSON.stringify(dental), /Sunrise Yoga|Merino Hoodie|Acme deal|shop/i);
  assert.match(JSON.stringify(dental), /Book a cleaning/);
});

test('neutralRowsFromScreenName stays tied to the screen', () => {
  const rows = neutralRowsFromScreenName('Volunteer shifts');
  assert.equal(rows[0][0], 'Volunteer shifts 1');
  assert.doesNotMatch(JSON.stringify(rows), /Yoga|Hoodie|Acme/i);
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
