import test from 'node:test';
import assert from 'node:assert/strict';

import {
  answerSpecQuestion,
  normalizeAskAiAnswer,
  renderAskAiHtml,
  starterQuestionText
} from './ask-ai-view.js';
import { createDemoSpecV2 } from './demo-data.js';

test('starterQuestionText resolves known starters', () => {
  assert.match(starterQuestionText('explain'), /plain English/i);
  assert.match(starterQuestionText('mvp'), /MVP/i);
});

test('answerSpecQuestion explains the app from brief data', () => {
  const spec = createDemoSpecV2();
  const answer = answerSpecQuestion(spec, 'Explain what this app does in plain English');
  assert.ok(answer.title);
  assert.ok(answer.body.length > 20);
});

test('answerSpecQuestion counts screens and features including live adds', () => {
  const spec = {
    ...createDemoSpecV2(),
    screens: [{ id: 'SCR-001', name: 'Home' }, { id: 'SCR-002', name: 'Detail' }],
    requirements: [
      { id: 'REQ-001', title: 'A', priority: 'must' },
      { id: 'REQ-002', title: 'B', priority: 'nice' }
    ],
    integrations: [{ id: 'INT-001', name: 'Stripe Payments', purpose: 'Collect payments' }]
  };
  const answer = answerSpecQuestion(spec, 'How many screens and features are in this plan?');
  assert.match(answer.body, /2 screen/);
  assert.match(answer.body, /2 feature/);
  assert.ok(answer.bullets.some((b) => /Integrations:\s*1/.test(b)));
});

test('answerSpecQuestion lists integrations', () => {
  const spec = {
    title: 'Demo',
    integrations: [{ name: 'SendGrid Email', purpose: 'Send onboarding mail' }],
    architecture: { nodes: [] }
  };
  const answer = answerSpecQuestion(spec, 'Which 3rd-party integrations does this app need?');
  assert.ok(answer.bullets.some((b) => /SendGrid/i.test(b)));
});

test('renderAskAiHtml includes read-only banner and starters', () => {
  const html = renderAskAiHtml(createDemoSpecV2());
  assert.match(html, /Read-Only AI Assistant/);
  assert.match(html, /never edit or overwrite/i);
  assert.match(html, /data-testid="ask-ai-starter-explain"/);
  assert.match(html, /data-testid="ask-ai-send"/);
  assert.match(html, /READ-ONLY/);
});

test('normalizeAskAiAnswer maps live string answers', () => {
  const answer = normalizeAskAiAnswer(
    'This app helps founders plan.\n- Screens first\n- Then integrations'
  );
  assert.match(answer.body, /helps founders/i);
  assert.equal(answer.bullets.length, 2);
});

test('renderAskAiHtml shows suggested follow-ups and loading dots', () => {
  const withFollowups = renderAskAiHtml(createDemoSpecV2(), {
    answer: { title: 'Answer', body: 'Hello', bullets: [] },
    suggestedFollowUps: ['What is the MVP?', 'Which integrations matter?']
  });
  assert.match(withFollowups, /data-testid="ask-ai-followups"/);
  assert.match(withFollowups, /data-testid="ask-ai-followup-0"/);

  const loading = renderAskAiHtml(createDemoSpecV2(), { busy: true });
  assert.match(loading, /data-testid="ask-ai-loading"/);
});
