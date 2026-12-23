import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { filterRequirements, renderRequirementsHtml } from './requirements-view.js';

test('filterRequirements supports status lifecycle and query', () => {
  const reqs = createDemoSpecV2().requirements;
  assert.ok(filterRequirements(reqs, { status: 'approved' }).every((r) => r.status === 'approved'));
  assert.ok(filterRequirements(reqs, { query: 'workspace' }).some((r) => r.id === 'REQ-001'));
});

test('renderRequirementsHtml includes acceptance checklist and jump links', () => {
  const html = renderRequirementsHtml(createDemoSpecV2().requirements, { selectedId: 'REQ-001' });
  assert.match(html, /What the product must deliver/);
  assert.match(html, /Acceptance criteria/);
  assert.match(html, /data-action="select-screen"/);
  assert.match(html, /data-action="select-api"/);
  assert.match(html, /data-action="select-task"/);
  assert.match(html, /s2-status-approved/);
});
