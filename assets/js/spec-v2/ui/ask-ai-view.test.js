import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ASK_AI_STARTERS,
  answerSpecQuestion,
  formatAskAiMarkdown,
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

test('renderAskAiHtml includes founder starters and a single read-only note', () => {
  const html = renderAskAiHtml(createDemoSpecV2());
  assert.match(html, /Ask AI answers questions and does not change your spec/);
  assert.match(html, /data-testid="ask-ai-readonly-note"/);
  assert.match(html, /data-testid="ask-ai-starter-mvp-scope"/);
  assert.match(html, /data-testid="ask-ai-starter-tech-risk"/);
  assert.match(html, /data-testid="ask-ai-starter-first-screen"/);
  assert.match(html, /data-testid="ask-ai-starter-ask-dev"/);
  assert.match(html, /data-testid="ask-ai-send"/);
  assert.doesNotMatch(html, /READ-ONLY/);
  assert.doesNotMatch(html, /ask-ai-readonly-badge/);
  assert.doesNotMatch(html, /text-decoration:\s*underline/);
});

test('normalizeAskAiAnswer maps live string answers and preserves Markdown', () => {
  const answer = normalizeAskAiAnswer(
    'This app helps founders plan.\n- Screens first\n- Then integrations'
  );
  assert.match(answer.body, /helps founders/i);
  assert.match(answer.body, /- Screens first/);
  assert.equal(answer.bullets.length, 0);
});

test('formatAskAiMarkdown formats bold, headings, lists, and escapes XSS', () => {
  const html = formatAskAiMarkdown(
    [
      '### Heading',
      'Intro with **bold** and `SCR-001`.',
      '',
      '- First bullet',
      '- Second **item**',
      '',
      '1. **User Accounts** (SCR-001)',
      '2. Billing',
      '',
      'Ignore <script>alert(1)</script> please.'
    ].join('\n')
  );

  assert.match(html, /<h3 class="s2-ask-md-h3">Heading<\/h3>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code class="s2-ask-md-code">SCR-001<\/code>/);
  assert.match(html, /<ul class="s2-ask-md-list">/);
  assert.match(html, /<li>First bullet<\/li>/);
  assert.match(html, /<li>Second <strong>item<\/strong><\/li>/);
  assert.match(html, /<ol class="s2-ask-md-list">/);
  assert.match(html, /<li><strong>User Accounts<\/strong> \(SCR-001\)<\/li>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /text-decoration:\s*underline/);
  assert.doesNotMatch(html, /#f59e0b|#eab308|#f97316|orange|amber/i);
});

test('formatAskAiMarkdown keeps one numbered list across blank lines, sub-bullets, and details', () => {
  const count = (html, re) => (html.match(re) || []).length;

  const spaced = formatAskAiMarkdown('1. **A**\n\n2. **B**\n\n3. **C**');
  assert.equal(count(spaced, /<ol/g), 1);
  assert.equal(count(spaced, /<li>/g), 3);

  for (const pad of ['   ', '']) {
    const nested = formatAskAiMarkdown(`1. **A**\n${pad}- one\n${pad}- two\n2. **B**\n${pad}- three`);
    assert.equal(count(nested, /<ol/g), 1);
    assert.match(nested, /<li><strong>A<\/strong><ul class="s2-ask-md-list"><li>one<\/li><li>two<\/li><\/ul><\/li>/);
  }

  const detail = formatAskAiMarkdown('1. **A**\n   detail\n2. **B**');
  assert.match(detail, /<li><strong>A<\/strong><br \/>detail<\/li><li><strong>B<\/strong><\/li>/);

  assert.match(formatAskAiMarkdown('1. A\n\nThen:\n\n2. B'), /<ol class="s2-ask-md-list" start="2"><li>B<\/li>/);
});

test('formatAskAiMarkdown handles other heading levels, bold edge cases, and escaped payloads', () => {
  assert.equal(
    formatAskAiMarkdown('# Top\n#### Deep'),
    '<h2 class="s2-ask-md-h2">Top</h2><h3 class="s2-ask-md-h3">Deep</h3>'
  );
  assert.match(formatAskAiMarkdown('**a * b**'), /<strong>a \* b<\/strong>/);
  assert.match(formatAskAiMarkdown('`**raw**`'), /<code class="s2-ask-md-code">\*\*raw\*\*<\/code>/);
  assert.match(formatAskAiMarkdown('**`GET /x`**'), /<strong><code class="s2-ask-md-code">GET \/x<\/code><\/strong>/);
  assert.doesNotMatch(
    formatAskAiMarkdown('- **<img src=x onerror=alert(1)>**\n- `<svg onload=1>`\n### <script>x</script>'),
    /<(img|svg|script)/
  );
  assert.equal(formatAskAiMarkdown(null), '');
});

test('renderAskAiHtml renders Markdown answer body safely', () => {
  const html = renderAskAiHtml(createDemoSpecV2(), {
    answer: {
      title: 'Answer',
      body: '### Scope\n1. **User Accounts** (SCR-001)\n\n<script>x</script>',
      bullets: ['Plain **bullet**']
    }
  });
  assert.match(html, /data-testid="ask-ai-answer-body"/);
  assert.match(html, /<h3 class="s2-ask-md-h3">Scope<\/h3>/);
  assert.match(html, /<strong>User Accounts<\/strong>/);
  assert.match(html, /<strong>bullet<\/strong>/);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>x<\/script>/);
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
