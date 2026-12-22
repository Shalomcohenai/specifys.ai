import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

test('homepage names the workspace surfaces and Agent Pack path', () => {
  assert.match(home, /id="what-you-get"/);
  assert.match(home, /One persistent Project Workspace/);
  assert.match(home, /class="deliverable-card-title">Overview</);
  assert.match(home, /class="deliverable-card-title">Requirements</);
  assert.match(home, /class="deliverable-card-title">Architecture</);
  assert.match(home, /class="deliverable-card-title">Dev Tasks</);
  assert.match(home, /Structured REQ-### items agents can cite/);
  assert.match(home, /class="deliverable-card-title">AI Project Chat</);
  assert.match(home, /class="deliverable-card-title">Agent Pack</);
  assert.match(home, /Agent Pack \+ Share Links/);
  assert.match(home, /href="\/pages\/demo-spec\.html"/);
  assert.doesNotMatch(home, /each stage is a section/);
  assert.doesNotMatch(home, /You do not fill out a form first/);
});

test('creation flow introduces the deliverable before the chat', () => {
  const hintAt = home.indexOf('id="lbDeliverableHint"');
  const chatAt = home.indexOf('id="lbChatScroll"');
  assert.ok(hintAt > 0);
  assert.ok(chatAt > hintAt);
  assert.match(home, /A spec is a PRD/);
});
