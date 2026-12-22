import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { buildAgentBriefClipboardText, renderTasksHtml } from './tasks-view.js';

test('buildAgentBriefClipboardText includes task id and requirements', () => {
  const task = createDemoSpecV2().tasks[0];
  const text = buildAgentBriefClipboardText(task);
  assert.match(text, new RegExp(task.id));
  assert.match(text, /Agent brief/);
  assert.match(text, /REQ-001/);
});

test('renderTasksHtml includes control plane CTA and copy action', () => {
  const html = renderTasksHtml(createDemoSpecV2().tasks);
  assert.match(html, /Open in Control Plane Workspace/);
  assert.match(html, /href="\/pages\/workspace\.html"/);
  assert.match(html, /data-action="copy-agent-brief"/);
  assert.match(html, /s2-task-board/);
});
