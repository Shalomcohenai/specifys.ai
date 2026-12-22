import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { filterApis, previewSchema, renderApiExplorerHtml } from './api-explorer.js';

test('filterApis filters by method and free-text query', () => {
  const apis = createDemoSpecV2().apis;
  assert.equal(filterApis(apis, 'threads', 'GET').every((a) => a.method === 'GET'), true);
  assert.ok(filterApis(apis, 'API-005').some((a) => a.id === 'API-005'));
  assert.equal(filterApis(apis, 'nope-nope').length, 0);
});

test('previewSchema stringifies request/response JSON safely', () => {
  assert.match(previewSchema({ type: 'object' }), /"type": "object"/);
  assert.equal(previewSchema(undefined), '{}');
});

test('renderApiExplorerHtml shows method badges, paths, and REQ pills', () => {
  const html = renderApiExplorerHtml(createDemoSpecV2().apis, { selectedId: 'API-001' });
  assert.match(html, /API-001/);
  assert.match(html, /s2-method-get/);
  assert.match(html, /\/api\/v2\/threads/);
  assert.match(html, /REQ-001/);
  assert.match(html, /Request/);
  assert.match(html, /Response/);
});
