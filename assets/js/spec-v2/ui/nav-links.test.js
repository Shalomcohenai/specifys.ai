import test from 'node:test';
import assert from 'node:assert/strict';

import { buildSpecV2Url, buildWorkspaceUrl, isDemoMode, preserveDemoFlags } from './nav-links.js';

test('buildWorkspaceUrl includes spec id and preserves e2e', () => {
  const href = buildWorkspaceUrl('saas-crm', 'e2e=1&tab=tasks');
  assert.equal(href, '/pages/workspace.html?id=saas-crm&e2e=1');
});

test('buildSpecV2Url includes spec id and preserves demo', () => {
  const href = buildSpecV2Url('demo-relaydesk', 'demo=1&view=mission-control');
  assert.equal(href, '/pages/spec-v2.html?id=demo-relaydesk&demo=1');
});

test('preserveDemoFlags copies only mode flags', () => {
  const target = new URLSearchParams('id=abc');
  preserveDemoFlags(target, new URLSearchParams('e2e=1&foo=bar'));
  assert.equal(target.get('e2e'), '1');
  assert.equal(target.get('foo'), null);
});

test('isDemoMode detects e2e and demo', () => {
  assert.equal(isDemoMode('e2e=1'), true);
  assert.equal(isDemoMode('demo=1'), true);
  assert.equal(isDemoMode('id=live'), false);
});
