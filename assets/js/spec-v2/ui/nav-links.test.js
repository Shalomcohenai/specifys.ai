import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSpecV2Url,
  buildWizardPreviewWorkspaceUrl,
  buildWorkspaceUrl,
  isDemoMode,
  preserveDemoFlags
} from './nav-links.js';

test('buildWorkspaceUrl includes spec id, demo flag, and identity-preserving template', () => {
  const href = buildWorkspaceUrl('saas-crm', 'e2e=1&tab=tasks');
  assert.equal(href, '/pages/workspace.html?id=saas-crm&e2e=1&template=saas-crm');
});

test('buildSpecV2Url preserves demo and identity-preserving template', () => {
  const href = buildSpecV2Url('saas-crm', 'demo=1&view=mission-control');
  assert.equal(href, '/pages/spec-v2.html?id=saas-crm&demo=1&template=saas-crm');
});

test('preserveDemoFlags copies only mode flags', () => {
  const target = new URLSearchParams('id=abc');
  preserveDemoFlags(target, new URLSearchParams('e2e=1&foo=bar'));
  assert.equal(target.get('e2e'), '1');
  assert.equal(target.get('foo'), null);
});

test('preserveDemoFlags keeps preview=wizard for Workspace handoff', () => {
  const target = new URLSearchParams();
  preserveDemoFlags(target, new URLSearchParams('preview=wizard&tab=overview'));
  assert.equal(target.get('preview'), 'wizard');
  assert.equal(target.get('tab'), null);
});

test('buildWizardPreviewWorkspaceUrl never uses id=wizard-preview', () => {
  const href = buildWizardPreviewWorkspaceUrl('preview=wizard&e2e=1');
  assert.equal(href, '/pages/workspace.html?preview=wizard&e2e=1');
  assert.doesNotMatch(href, /id=wizard-preview/);
});

test('isDemoMode detects e2e and demo', () => {
  assert.equal(isDemoMode('e2e=1'), true);
  assert.equal(isDemoMode('demo=1'), true);
  assert.equal(isDemoMode('id=live'), false);
});

test('buildWorkspaceUrl for live persisted Specs never adds demo=1', () => {
  const href = buildWorkspaceUrl('abc123liveSpecId', 'tab=overview', { live: true });
  assert.equal(href, '/pages/workspace.html?id=abc123liveSpecId');
  assert.doesNotMatch(href, /demo=1/);
});
