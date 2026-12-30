import test from 'node:test';
import assert from 'node:assert/strict';

import {
  attachCodeTipBehavior,
  codeExplainText,
  codeKindFromId,
  renderCodeBadgeHtml
} from './spec-codes.js';

test('codeKindFromId maps SCR/REQ/TASK/API prefixes', () => {
  assert.equal(codeKindFromId('SCR-001'), 'screen');
  assert.equal(codeKindFromId('req-012'), 'requirement');
  assert.equal(codeKindFromId('TASK-3'), 'task');
  assert.equal(codeKindFromId('API-001'), 'api');
  assert.equal(codeKindFromId('NOTE-1'), null);
  assert.equal(codeKindFromId(''), null);
  assert.equal(codeKindFromId(null), null);
});

test('codeExplainText uses the parsed number in plain English', () => {
  assert.equal(
    codeExplainText('SCR-001'),
    'Screen 1. AI coding tools use this code to refer to it.'
  );
  assert.equal(
    codeExplainText('REQ-012'),
    'Requirement 12. AI coding tools use this code to refer to it.'
  );
  assert.equal(
    codeExplainText('TASK-3'),
    'Task 3. AI coding tools use this code to refer to it.'
  );
  assert.equal(
    codeExplainText('API-001'),
    'API 1. AI coding tools use this code to refer to it.'
  );
});

test('renderCodeBadgeHtml is a focusable secondary badge with a tip', () => {
  const html = renderCodeBadgeHtml('SCR-001');
  assert.match(html, /<button type="button"/);
  assert.match(html, /class="s2-code-badge"/);
  assert.match(html, /data-testid="code-badge"/);
  assert.match(html, /tabindex="0"/);
  assert.match(html, /title="Screen 1\. AI coding tools use this code to refer to it\."/);
  assert.match(html, /aria-label="Screen 1\. AI coding tools use this code to refer to it\."/);
  assert.match(html, /class="s2-code-tip"/);
  assert.match(html, /SCR-001/);
  assert.match(html, /Screen 1\. AI coding tools use this code to refer to it\./);
  assert.doesNotMatch(html, /<script>/);
});

test('renderCodeBadgeHtml escapes the code and explanation', () => {
  const html = renderCodeBadgeHtml('SCR-<x>');
  assert.match(html, /SCR-&lt;x&gt;/);
  assert.doesNotMatch(html, /SCR-<x>/);
});

test('attachCodeTipBehavior is a no-op without a root and is idempotent', () => {
  attachCodeTipBehavior(null);
  const listeners = [];
  const root = {
    addEventListener(type, fn) {
      listeners.push([type, fn]);
    },
    querySelectorAll() {
      return [];
    },
    contains() {
      return false;
    }
  };
  attachCodeTipBehavior(root);
  const firstCount = listeners.length;
  attachCodeTipBehavior(root);
  assert.equal(listeners.length, firstCount);
  assert.ok(firstCount >= 1);
});
