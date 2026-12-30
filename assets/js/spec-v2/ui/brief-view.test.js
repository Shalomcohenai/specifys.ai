import test from 'node:test';
import assert from 'node:assert/strict';

import { formatTargetUsers, renderBriefHtml, resolveCoreGoals } from './brief-view.js';

test('formatTargetUsers joins arrays and comma lists with readable spacing', () => {
  assert.equal(
    formatTargetUsers('E-commerce businesses,Local retailers,Individuals needing parcel delivery'),
    'E-commerce businesses, Local retailers, Individuals needing parcel delivery'
  );
  assert.equal(
    formatTargetUsers(['E-commerce businesses', 'Local retailers']),
    'E-commerce businesses, Local retailers'
  );
  assert.equal(formatTargetUsers('Neighborhood barbershop owners'), 'Neighborhood barbershop owners');
});

test('brief Target Users card shows spaced list text', () => {
  const html = renderBriefHtml({
    problem: 'Parcels go missing',
    targetUsers: 'E-commerce businesses,Local retailers,Individuals needing parcel delivery',
    valueProposition: 'Track parcels live',
    coreGoals: ['Live map']
  });
  assert.match(
    html,
    /E-commerce businesses, Local retailers, Individuals needing parcel delivery/
  );
  assert.doesNotMatch(html, /businesses,Local/);
});

test('empty coreGoals fall back to requirement titles', () => {
  const requirements = [
    { id: 'REQ-001', title: 'Online booking' },
    { id: 'REQ-002', title: 'Client list' },
    { id: 'REQ-003', title: 'Reminders' }
  ];
  assert.deepEqual(resolveCoreGoals({ coreGoals: [] }, requirements), [
    'Online booking',
    'Client list',
    'Reminders'
  ]);
  const html = renderBriefHtml(
    { problem: 'Walk-ins', targetUsers: 'Barbers', valueProposition: 'Book online', coreGoals: [] },
    { requirements }
  );
  assert.match(html, /Online booking/);
  assert.match(html, /Client list/);
  assert.doesNotMatch(html, /Nothing listed yet/);
});

test('authored coreGoals keep every chosen feature (no 5-item cap)', () => {
  const goals = [
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven'
  ];
  assert.deepEqual(resolveCoreGoals({ coreGoals: goals }, []), goals);
});

test('chosen features that share screen names stay in coreGoals', () => {
  const goals = ['Client list', 'Payments', 'Reminders', 'Staff schedule', 'Deposits', 'Waitlist'];
  const requirements = [
    { id: 'REQ-001', title: 'Manage Appointments' },
    { id: 'REQ-002', title: 'Take payments' }
  ];
  assert.deepEqual(resolveCoreGoals({ coreGoals: goals }, requirements), goals);
  const html = renderBriefHtml(
    { problem: 'Walk-ins', targetUsers: 'Barbers', valueProposition: 'Book online', coreGoals: goals },
    { requirements }
  );
  for (const goal of goals) assert.match(html, new RegExp(goal));
  assert.doesNotMatch(html, /Manage Appointments/);
  assert.doesNotMatch(html, /Take payments/);
});
