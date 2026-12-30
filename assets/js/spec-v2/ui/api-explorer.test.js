import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { filterApis, previewSchema, renderApiExplorerHtml } from './api-explorer.js';

test('filterApis filters by method and free-text query', () => {
  const apis = createDemoSpecV2().apis;
  assert.ok(apis.length >= 1);
  const method = apis[0].method;
  assert.equal(filterApis(apis, '', method).every((a) => a.method === method), true);
  assert.ok(filterApis(apis, apis[0].id).some((a) => a.id === apis[0].id));
  assert.equal(filterApis(apis, 'nope-nope').length, 0);
});

test('previewSchema stringifies request/response JSON safely', () => {
  assert.match(previewSchema({ type: 'object' }), /"type": "object"/);
  assert.equal(previewSchema(undefined), '{}');
});

test('renderApiExplorerHtml shows method badges, paths, and REQ pills', () => {
  const apis = createDemoSpecV2().apis;
  const html = renderApiExplorerHtml(apis, { selectedId: apis[0].id });
  assert.match(html, new RegExp(apis[0].id));
  assert.match(html, /s2-method-/);
  assert.match(html, /REQ-/);
  assert.match(html, /What it sends/);
  assert.match(html, /What it returns/);
});
