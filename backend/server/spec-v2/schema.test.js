'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  validateSpecV2,
  createEmptySpecV2,
  SCHEMA_VERSION,
  DEFAULT_VIEW,
  REQUIREMENT_STATUSES,
  TASK_STATUSES
} = require('./schema');
const { buildValidSpecV2 } = require('./test-helpers');

describe('specV2 schema — valid documents', () => {
  test('empty document is valid', () => {
    const doc = createEmptySpecV2();
    const result = validateSpecV2(doc);
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
    assert.equal(doc.schemaVersion, SCHEMA_VERSION);
    assert.equal(doc.defaultView, DEFAULT_VIEW);
    assert.equal(doc.goToMarket, null);
  });

  test('fully linked fixture is valid', () => {
    const result = validateSpecV2(buildValidSpecV2());
    assert.equal(result.valid, true);
  });

  test('optional goToMarket object is accepted', () => {
    const doc = buildValidSpecV2({
      goToMarket: {
        market: { industryOverview: { trends: 'up' } },
        seoGeo: { strategySummary: 'GEO ready' },
        generatedAt: '2026-12-22T00:00:00.000Z'
      }
    });
    const result = validateSpecV2(doc);
    assert.equal(result.valid, true);
  });

  test('exports expected status enums', () => {
    assert.ok(REQUIREMENT_STATUSES.includes('in_dev'));
    assert.ok(TASK_STATUSES.includes('in_progress'));
  });
});

describe('specV2 schema — invalid shape', () => {
  test('rejects non-objects', () => {
    const result = validateSpecV2(null);
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].code, 'INVALID_TYPE');
  });

  test('rejects wrong schemaVersion', () => {
    const doc = createEmptySpecV2({ schemaVersion: '1.0' });
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'INVALID_SCHEMA_VERSION'));
  });

  test('rejects invalid requirement status', () => {
    const doc = buildValidSpecV2();
    doc.requirements[0].status = 'nope';
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'INVALID_STATUS'));
  });

  test('rejects missing wireframe on screens', () => {
    const doc = buildValidSpecV2();
    delete doc.screens[0].wireframe;
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'MISSING_WIREFRAME'));
  });

  test('rejects invalid goToMarket type', () => {
    const doc = createEmptySpecV2({ goToMarket: 'later' });
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.path === 'goToMarket'));
  });
});

describe('specV2 schema — ID format, uniqueness, cross-links', () => {
  test('rejects bad ID formats', () => {
    const doc = buildValidSpecV2();
    doc.requirements[0].id = 'req-1';
    doc.screens[0].id = 'SCREEN1';
    doc.apiContract.endpoints[0].id = 'API1';
    doc.tasks[0].id = 'T-001';
    // Clear links so we isolate format errors from dangling-link noise where possible.
    doc.requirements[0].linkedScreenIds = [];
    doc.requirements[0].linkedApiIds = [];
    doc.requirements[0].linkedTaskIds = [];
    doc.screens[0].linkedReqIds = [];
    doc.apiContract.endpoints[0].linkedReqIds = [];
    doc.tasks[0].linkedReqIds = [];
    doc.tasks[0].linkedScreenIds = [];
    doc.tasks[0].linkedApiIds = [];

    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    const formatErrors = result.errors.filter((e) => e.code === 'INVALID_ID_FORMAT');
    assert.ok(formatErrors.length >= 4);
  });

  test('rejects duplicate IDs', () => {
    const doc = buildValidSpecV2();
    doc.requirements.push({
      ...doc.requirements[0],
      id: 'REQ-001',
      linkedScreenIds: [],
      linkedApiIds: [],
      linkedTaskIds: []
    });
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'DUPLICATE_ID'));
  });

  test('rejects dangling linkedScreenIds on requirements', () => {
    const doc = buildValidSpecV2();
    doc.requirements[0].linkedScreenIds = ['SCR-999'];
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'DANGLING_LINK' && e.message.includes('SCR-999')));
  });

  test('rejects dangling linkedReqIds on screens', () => {
    const doc = buildValidSpecV2();
    doc.screens[0].linkedReqIds = ['REQ-999'];
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'DANGLING_LINK'));
  });

  test('rejects dangling userFlowNextIds', () => {
    const doc = buildValidSpecV2();
    doc.screens[0].userFlowNextIds = ['SCR-050'];
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.code === 'DANGLING_LINK' && e.path.includes('userFlowNextIds')));
  });

  test('rejects dangling API / task links', () => {
    const doc = buildValidSpecV2();
    doc.tasks[0].linkedApiIds = ['API-999'];
    doc.apiContract.endpoints[0].linkedReqIds = ['REQ-999'];
    const result = validateSpecV2(doc);
    assert.equal(result.valid, false);
    const dangling = result.errors.filter((e) => e.code === 'DANGLING_LINK');
    assert.ok(dangling.length >= 2);
  });

  test('errors are structured objects with path/code/message', () => {
    const result = validateSpecV2({ schemaVersion: 'x' });
    assert.equal(result.valid, false);
    for (const e of result.errors) {
      assert.equal(typeof e.path, 'string');
      assert.equal(typeof e.code, 'string');
      assert.equal(typeof e.message, 'string');
    }
  });
});
