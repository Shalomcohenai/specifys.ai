import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyLocalRename,
  displayAppName,
  isNameSuggested,
  renderSpecTitleHtml
} from './spec-title-edit.js';

test('isNameSuggested reads metadata / top-level / meta', () => {
  assert.equal(isNameSuggested({ metadata: { nameSuggested: true } }), true);
  assert.equal(isNameSuggested({ nameSuggested: true }), true);
  assert.equal(isNameSuggested({ meta: { nameSuggested: true } }), true);
  assert.equal(isNameSuggested({ title: 'Acme' }), false);
});

test('displayAppName prefers overview.appName', () => {
  assert.equal(displayAppName({ overview: { appName: 'Easy Cut' }, title: 'Other' }), 'Easy Cut');
  assert.equal(displayAppName({ title: 'Pulse Habit' }), 'Pulse Habit');
  assert.equal(displayAppName({}), 'Untitled Spec');
});

test('renderSpecTitleHtml shows suggestion chip and rename controls', () => {
  const html = renderSpecTitleHtml(
    { title: 'Easy Cut', metadata: { nameSuggested: true } },
    { canRename: true }
  );
  assert.match(html, /data-testid="spec-title-edit"/);
  assert.match(html, /Easy Cut/);
  assert.match(html, /name-suggested-chip/);
  assert.match(html, /start-rename/);
  assert.doesNotMatch(html, /rename-input/);

  const editing = renderSpecTitleHtml(
    { title: 'Easy Cut', metadata: { nameSuggested: true } },
    { canRename: true, editing: true, draft: 'Easy Cut Pro' }
  );
  assert.match(editing, /rename-input/);
  assert.match(editing, /Easy Cut Pro/);
  assert.match(editing, /commit-rename/);

  const readonly = renderSpecTitleHtml(
    { title: 'Easy Cut', metadata: { nameSuggested: true } },
    { canRename: false }
  );
  assert.doesNotMatch(readonly, /start-rename/);
  assert.doesNotMatch(readonly, /name-suggested-chip/);
});

test('applyLocalRename clears nameSuggested without mutating input', () => {
  const original = {
    title: 'Easy Cut',
    overview: { appName: 'Easy Cut', vision: 'Bookings' },
    metadata: { nameSuggested: true },
    nameSuggested: true
  };
  const next = applyLocalRename(original, 'Neighborhood Book');
  assert.equal(original.title, 'Easy Cut');
  assert.equal(original.metadata.nameSuggested, true);
  assert.equal(next.title, 'Neighborhood Book');
  assert.equal(next.overview.appName, 'Neighborhood Book');
  assert.equal(next.overview.vision, 'Bookings');
  assert.equal(next.metadata.nameSuggested, false);
  assert.equal(next.nameSuggested, false);
});
