import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import {
  buildAgentBriefClipboardText,
  formatTaskEstimate,
  renderTasksHtml
} from './tasks-view.js';

test('buildAgentBriefClipboardText includes task id and requirements', () => {
  const task = createDemoSpecV2().tasks[0];
  const text = buildAgentBriefClipboardText(task);
  assert.match(text, new RegExp(task.id));
  assert.match(text, /Agent brief/);
  assert.match(text, /REQ-001/);
});

test('formatTaskEstimate writes days as small plain words', () => {
  assert.equal(formatTaskEstimate('2d'), '2 days');
  assert.equal(formatTaskEstimate('1d'), '1 day');
  assert.equal(formatTaskEstimate(''), '');
});

test('renderTasksHtml includes control plane CTA and copy action', () => {
  const html = renderTasksHtml(
    [{ ...createDemoSpecV2().tasks[0], estimate: '2d', requirementIds: ['REQ-002'] }],
    {
      specId: 'saas-crm',
      workspaceHref: '/pages/workspace.html?id=saas-crm&e2e=1'
    }
  );
  assert.match(html, /Open in Workspace/);
  assert.match(html, /href="\/pages\/workspace\.html\?id=saas-crm&amp;e2e=1"/);
  assert.match(html, /data-action="copy-agent-brief"/);
  assert.match(html, /Copy for my coding tool/);
  assert.match(html, /data-testid="open-control-plane"/);
  assert.match(html, /s2-task-board/);
  assert.match(html, /2 days/);
  assert.match(html, /s2-task-estimate/);
  assert.match(html, /REQ-002/);
  assert.doesNotMatch(html, /s2-code-badge[^>]*>\s*<\/button>/);
});
