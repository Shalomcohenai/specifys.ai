import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ASK_AI_STARTERS,
  answerSpecQuestion,
  normalizeAskAiAnswer,
  renderAskAiHtml,
  starterQuestionText
} from './ask-ai-view.js';
import { createDemoSpecV2 } from './demo-data.js';

test('starterQuestionText resolves founder-friendly starters', () => {
  assert.match(starterQuestionText('mvp-scope'), /MVP scope & timeline/i);
  assert.match(starterQuestionText('tech-risk'), /technical risk/i);
  assert.match(starterQuestionText('first-screen'), /screen should we build first/i);
  assert.match(starterQuestionText('ask-dev'), /ask a developer/i);
  assert.equal(ASK_AI_STARTERS.length, 4);
});

test('answerSpecQuestion explains the app from brief data', () => {
  const spec = createDemoSpecV2();
  const answer = answerSpecQuestion(spec, 'Explain what this app does in plain English');
  assert.ok(answer.title);
  assert.ok(answer.body.length > 20);
});

test('answerSpecQuestion estimates MVP scope for a freelancer', () => {
  const spec = {
    ...createDemoSpecV2(),
    screens: [{ id: 'SCR-001', name: 'Home' }, { id: 'SCR-002', name: 'Detail' }],
    requirements: [
      { id: 'REQ-001', title: 'A', priority: 'must' },
      { id: 'REQ-002', title: 'B', priority: 'nice' }
    ],
    integrations: [{ id: 'INT-001', name: 'Stripe Payments', purpose: 'Collect payments' }]
  };
  const answer = answerSpecQuestion(spec, starterQuestionText('mvp-scope'));
  assert.match(answer.body, /week/i);
  assert.ok(answer.bullets.some((b) => /Must-have/i.test(b)));
});

test('answerSpecQuestion names the first screen to build', () => {
  const spec = {
    title: 'Demo',
    screens: [{ id: 'SCR-001', name: 'Today', purpose: 'Log a habit' }],
    requirements: [{ id: 'REQ-001', title: 'Log habits', priority: 'must' }]
  };
  const answer = answerSpecQuestion(spec, starterQuestionText('first-screen'));
  assert.match(answer.body, /SCR-001|Today/);
});

test('typed MVP and feature-count questions keep their own answers', () => {
  const spec = createDemoSpecV2();
  assert.match(answerSpecQuestion(spec, 'What should we build first for an MVP?').title, /MVP/);
  assert.match(answerSpecQuestion(spec, 'What features are included?').title, /Plan size/);
  assert.match(
    answerSpecQuestion(spec, 'How many screens and features are in this plan?').title,
    /Plan size/
  );
});

test('answerSpecQuestion lists hiring questions for founders', () => {
  const spec = {
    title: 'Demo',
    requirements: [{ id: 'REQ-001', title: 'Core loop', priority: 'must' }],
    integrations: [{ name: 'Stripe', purpose: 'Payments' }],
    architecture: { nodes: [] }
  };
  const answer = answerSpecQuestion(spec, starterQuestionText('ask-dev'));
  assert.ok(answer.bullets.length >= 3);
  assert.match(answer.body, /hiring|interview|Spec/i);
});

test('answerSpecQuestion surfaces technical risk', () => {
  const answer = answerSpecQuestion(
    {
      title: 'SyncApp',
      brief: { problem: 'Offline sync conflicts' },
      requirements: [{ id: 'REQ-001', title: 'Offline queue', priority: 'must' }],
      screens: [],
      integrations: [],
      architecture: { nodes: [] }
    },
    starterQuestionText('tech-risk')
  );
  assert.match(answer.title, /risk/i);
  assert.ok(answer.body.length > 20);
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

test('renderAskAiHtml includes read-only banner and founder starters', () => {
  const html = renderAskAiHtml(createDemoSpecV2());
  assert.match(html, /Read-Only AI Assistant/);
  assert.match(html, /never edit or overwrite/i);
  assert.match(html, /data-testid="ask-ai-starter-mvp-scope"/);
  assert.match(html, /data-testid="ask-ai-starter-tech-risk"/);
  assert.match(html, /data-testid="ask-ai-starter-first-screen"/);
  assert.match(html, /data-testid="ask-ai-starter-ask-dev"/);
  assert.match(html, /data-testid="ask-ai-send"/);
  assert.match(html, /READ-ONLY/);
  assert.doesNotMatch(html, /text-decoration:\s*underline/);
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
