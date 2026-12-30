import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyLocalRename,
  displayAppName,
  isNameSuggested,
  renderSpecTitleHtml,
  replaceAppNamePhrase,
  isCommonWordName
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

test('renderSpecTitleHtml uses pencil rename without long chip or Change name', () => {
  const html = renderSpecTitleHtml(
    { title: 'Easy Cut', metadata: { nameSuggested: true } },
    { canRename: true }
  );
  assert.match(html, /data-testid="spec-title-edit"/);
  assert.match(html, /Easy Cut/);
  assert.match(html, /start-rename/);
  assert.match(html, /s2-title-edit__pencil/);
  assert.doesNotMatch(html, /Change name/);
  assert.doesNotMatch(html, /name-suggested-chip/);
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

test('applyLocalRename replaces the old name in preview text, not ids or routes', () => {
  const original = {
    id: 'Easy Cut',
    title: 'Easy Cut',
    overview: { appName: 'Easy Cut' },
    brief: { problem: 'Easy Cut helps Easy Cutting stay booked', route: '/easy-cut' },
    tasks: [{ id: 'TASK-001', title: 'Ship Easy Cut booking', description: 'Easy Cut home' }],
    screens: [
      {
        id: 'SCR-001',
        name: 'Book',
        route: '/easy-cut/book',
        wireframe: { components: [{ id: 'c1', type: 'app-bar', label: 'Easy Cut' }] }
      }
    ]
  };
  assert.equal(replaceAppNamePhrase('easy cut', 'Easy Cut', 'Neighborhood Book'), 'easy cut');
  assert.equal(
    replaceAppNamePhrase('Easy Cutting', 'Easy Cut', 'Neighborhood Book'),
    'Easy Cutting'
  );
  const next = applyLocalRename(original, 'Neighborhood Book');
  assert.equal(next.id, 'Easy Cut');
  assert.equal(next.brief.problem, 'Neighborhood Book helps Easy Cutting stay booked');
  assert.equal(next.brief.route, '/easy-cut');
  assert.equal(next.tasks[0].id, 'TASK-001');
  assert.equal(next.tasks[0].title, 'Ship Neighborhood Book booking');
  assert.equal(next.screens[0].id, 'SCR-001');
  assert.equal(next.screens[0].route, '/easy-cut/book');
  assert.equal(next.screens[0].wireframe.components[0].label, 'Neighborhood Book');
  assert.equal(original.brief.problem, 'Easy Cut helps Easy Cutting stay booked');
});

test('common one-word names leave ordinary copy and update clear product mentions', () => {
  assert.equal(isCommonWordName('Book'), true);
  assert.equal(isCommonWordName('Easy Cut'), false);
  const original = {
    title: 'Book',
    overview: { appName: 'Book', oneLiner: 'Book helps shops take appointments' },
    brief: {
      problem: 'Book an appointment without calling',
      vision: 'Book an appointment without calling',
      valueProposition: 'Clients use Book today'
    },
    tasks: [
      { id: 'TASK-001', title: 'Tasks for the MVP', description: 'Ship Book this week' },
      { id: 'TASK-002', title: 'Open Tasks', description: 'try Book today' }
    ],
    screens: [
      {
        id: 'SCR-001',
        name: 'Book',
        route: '/book',
        wireframe: { components: [{ id: 'c1', type: 'app-bar', label: 'Book' }] }
      }
    ]
  };
  const next = applyLocalRename(original, 'Rosterly');
  assert.equal(next.title, 'Rosterly');
  assert.equal(next.overview.appName, 'Rosterly');
  assert.equal(next.overview.oneLiner, 'Rosterly helps shops take appointments');
  assert.equal(next.brief.problem, 'Book an appointment without calling');
  assert.equal(next.brief.vision, 'Rosterly an appointment without calling');
  assert.equal(next.brief.valueProposition, 'Clients use Rosterly today');
  assert.equal(next.tasks[0].title, 'Tasks for the MVP');
  assert.equal(next.tasks[0].description, 'Ship Book this week');
  assert.equal(next.tasks[1].title, 'Open Tasks');
  assert.equal(next.tasks[1].description, 'try Rosterly today');
  assert.equal(next.screens[0].name, 'Rosterly');
  assert.equal(next.screens[0].route, '/book');
  assert.equal(next.screens[0].wireframe.components[0].label, 'Rosterly');
  assert.equal(replaceAppNamePhrase('Book an appointment', 'Book', 'Rosterly'), 'Book an appointment');
  assert.equal(replaceAppNamePhrase('try Book today', 'Book', 'Rosterly'), 'try Rosterly today');
});
