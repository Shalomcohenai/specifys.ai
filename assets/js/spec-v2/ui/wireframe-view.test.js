import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import {
  pickLinkedGoalForScreen,
  renderWireframeHtml,
  resolveWireframeState,
  screenPlainSummary,
  tableRowsForComponent,
  STATE_LABELS,
  WIREFRAME_STATES
} from './wireframe-view.js';

test('wireframe state switcher uses plain Advanced labels', () => {
  const screen = createDemoSpecV2().screens[0];
  for (const state of WIREFRAME_STATES) {
    const resolved = resolveWireframeState(screen, state);
    assert.equal(resolved.key, state);
    assert.ok(resolved.payload);
  }
  const html = renderWireframeHtml(screen, 'default', null, { advancedOpen: true, canEdit: true });
  assert.match(html, /screen-advanced/);
  assert.match(html, /Normal/);
  assert.match(html, /Loading/);
  assert.match(html, /Nothing here yet/);
  assert.match(html, /Something went wrong/);
  assert.match(html, /Developers need these extra views/);
  assert.match(html, /Redesign this screen/);
  assert.equal(STATE_LABELS.default, 'Normal');
});

test('App Screens show name first, code badge second, and mockup without type names', () => {
  const spec = createDemoSpecV2();
  const screen = {
    ...spec.screens[0],
    name: 'User Accounts',
    plainSummary: 'People manage their login and profile here.',
    wireframe: {
      components: [
        { id: 'c1', type: 'app-bar', label: 'Accounts home' },
        { id: 'c2', type: 'table', label: 'Teammates', sampleRows: [['Alex', 'Admin']] }
      ],
      states: {
        default: { banner: null },
        loading: { banner: 'Loading…' },
        empty: { banner: 'Nothing here yet' },
        error: { banner: 'Something went wrong', cta: 'Retry' }
      }
    }
  };
  const req = spec.requirements.find((r) => r.id === 'REQ-001');
  const html = renderWireframeHtml(screen, 'default', req, {
    screens: [screen, spec.screens[1]],
    canEdit: true
  });
  assert.match(html, /User Accounts/);
  assert.match(html, /People manage their login/);
  assert.match(html, /screen-mockup/);
  assert.match(html, /Accounts home/);
  assert.match(html, /Teammates/);
  assert.match(html, /code-badge/);
  assert.match(html, /SCR-001/);
  assert.doesNotMatch(html, />\s*app-bar\s*</i);
  assert.doesNotMatch(html, />\s*table\s*</i);
  assert.match(html, /Acceptance criteria|Done when/);
  assert.match(html, /wireframe-screen-switcher/);
  assert.doesNotMatch(html, /<script>/);
});

test('screenPlainSummary falls back to purpose for older specs', () => {
  assert.equal(
    screenPlainSummary({ plainSummary: 'Book a cut.', purpose: 'Other' }),
    'Book a cut.'
  );
  assert.equal(screenPlainSummary({ purpose: 'See today’s list' }), 'See today’s list');
  assert.equal(screenPlainSummary({ description: 'Legacy copy' }), 'Legacy copy');
});

test('tableRowsForComponent never invents unrelated businesses', () => {
  const barber = tableRowsForComponent(
    { type: 'table', label: 'Barbershop open times' },
    { screenName: 'Book a haircut' }
  );
  assert.doesNotMatch(JSON.stringify(barber), /Sunrise Yoga|Merino Hoodie|Acme deal/i);
  assert.deepEqual(barber, []);

  const withSample = tableRowsForComponent({
    type: 'table',
    sampleRows: [['Fade', 'Jordan', 'Open']]
  });
  assert.equal(withSample[0][0], 'Fade');
});

test('unknown state falls back to default', () => {
  const screen = createDemoSpecV2().screens[0];
  const resolved = resolveWireframeState(screen, 'nope');
  assert.equal(resolved.key, 'default');
});

test('read-only mode hides Redesign', () => {
  const screen = createDemoSpecV2().screens[0];
  const html = renderWireframeHtml(screen, 'default', null, { canEdit: false, advancedOpen: true });
  assert.doesNotMatch(html, /Redesign this screen/);
  assert.match(html, /Advanced/);
});

test('Linked goal prefers the title that shares most words with the screen', () => {
  const board = {
    id: 'SCR-002',
    name: 'Pipeline Board',
    purpose: 'Primary deal board with stages, filters, and stale badges.',
    requirementIds: ['REQ-001', 'REQ-002', 'REQ-003', 'REQ-005']
  };
  const requirements = [
    { id: 'REQ-001', title: 'Workspace & team onboarding' },
    { id: 'REQ-002', title: 'Lead capture' },
    { id: 'REQ-003', title: 'Deal pipeline board' },
    { id: 'REQ-005', title: 'Follow-up nudges' }
  ];
  assert.equal(pickLinkedGoalForScreen(board, requirements)?.id, 'REQ-003');

  const unmatched = {
    id: 'SCR-009',
    name: 'Settings',
    purpose: 'Manage preferences',
    requirementIds: ['REQ-001', 'REQ-002']
  };
  assert.equal(pickLinkedGoalForScreen(unmatched, requirements)?.id, 'REQ-001');
});
