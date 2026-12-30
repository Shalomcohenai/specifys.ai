import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FORBIDDEN_TYPE_NAMES,
  inferScreenKind,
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
  assert.match(html, /User Accounts/);
  assert.match(html, /Accounts/);
  assert.match(html, /User Accounts list/);
  assert.match(html, /Alex/);
  assert.match(html, /Invite teammate/);
  assert.match(html, /Save changes/);
  const stripped = html.replace(/class="[^"]*"/g, '').replace(/data-[a-z-]+="[^"]*"/g, '');
  // Raw type tokens must not appear as their own label text (human labels may contain
  // everyday words like "list" — e.g. "User Accounts list").
  for (const forbidden of ['app-bar', 'appbar', 'text-input', 'email-chips', 'filter-bar', 'primary-button', 'secondary-button', 'metrics-row', 'kanban']) {
    assert.doesNotMatch(stripped, new RegExp(`\\b${forbidden}\\b`, 'i'));
  }
  assert.doesNotMatch(stripped, />\s*table\s*</i);
  assert.doesNotMatch(stripped, />\s*form\s*</i);
  assert.doesNotMatch(stripped, />\s*card\s*</i);
  assert.doesNotMatch(stripped, />\s*list\s*</i);
  assert.ok(FORBIDDEN_TYPE_NAMES.includes('app-bar'));
});

test('tableRowsForComponent prefers sampleRows and keeps CRM heuristic', () => {
  const sample = tableRowsForComponent({
    type: 'table',
    label: 'Anything',
    sampleRows: [['Fade haircut', 'Jordan', 'Booked']]
  });
  assert.equal(sample[0][0], 'Fade haircut');

  const crm = tableRowsForComponent({ type: 'table', label: 'Deal pipeline list' });
  assert.ok(crm.some((r) => /Acme deal/i.test(r[0])));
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
});
