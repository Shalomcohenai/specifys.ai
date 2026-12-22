import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { filterRequirements, renderRequirementsHtml } from './requirements-view.js';

test('filterRequirements supports status lifecycle and query', () => {
  const reqs = createDemoSpecV2().requirements;
  assert.ok(filterRequirements(reqs, { status: 'verified' }).every((r) => r.status === 'verified'));
  assert.ok(filterRequirements(reqs, { query: 'mailbox' }).some((r) => r.id === 'REQ-003'));
});

test('renderRequirementsHtml includes acceptance checklist and jump links', () => {
  const html = renderRequirementsHtml(createDemoSpecV2().requirements, { selectedId: 'REQ-001' });
  assert.match(html, /Living REQ catalog/);
  assert.match(html, /Acceptance criteria/);
  assert.match(html, /data-action="select-screen"/);
  assert.match(html, /data-action="select-api"/);
  assert.match(html, /data-action="select-task"/);
  assert.match(html, /s2-status-approved/);
});
