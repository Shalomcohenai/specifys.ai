import test from 'node:test';
import assert from 'node:assert/strict';

import { formatTargetUsers, renderBriefHtml } from './brief-view.js';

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
