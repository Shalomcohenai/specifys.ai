import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addFeatureToSpec,
  addIntegrationToSpec,
  addScreenToSpec,
  nextRequirementId,
  nextScreenId,
  renderQuickAddBarHtml,
  renderQuickAddModalHtml
} from './quick-add.js';
import { createDemoSpecV2 } from './demo-data.js';

test('next ids increment from existing SCR/REQ catalogs', () => {
  assert.equal(nextScreenId([{ id: 'SCR-002' }, { id: 'SCR-010' }]), 'SCR-011');
  assert.equal(nextRequirementId([{ id: 'REQ-003' }]), 'REQ-004');
});

test('addScreenToSpec appends a live SCR card with wireframe', () => {
  const base = createDemoSpecV2();
  const next = addScreenToSpec(base, {
    name: 'Checkout Page',
    purpose: 'Pay for the selected plan'
  });
  const added = next.screens[next.screens.length - 1];
  assert.match(added.id, /^SCR-\d{3}$/);
  assert.equal(added.name, 'Checkout Page');
  assert.ok(added.wireframe?.components?.length);
});

test('addIntegrationToSpec adds service + architecture node', () => {
  const base = { ...createDemoSpecV2(), integrations: [] };
  const next = addIntegrationToSpec(base, {
    presetId: 'stripe',
    purpose: 'Collect subscription payments'
  });
  assert.equal(next.integrations.length, 1);
  assert.equal(next.integrations[0].name, 'Stripe Payments');
  assert.ok(next.architecture.nodes.some((n) => /Stripe/i.test(n.label)));
});

test('addFeatureToSpec appends REQ and must-have goal', () => {
  const base = createDemoSpecV2();
  const before = base.requirements.length;
  const next = addFeatureToSpec(base, {
    title: 'Export weekly progress PDF',
    priority: 'must'
  });
  assert.equal(next.requirements.length, before + 1);
  assert.equal(next.requirements.at(-1).priority, 'must');
  assert.ok(next.brief.coreGoals.some((g) => /Export weekly/i.test(g)));
});

test('quick-add bar and modals render expected hooks', () => {
  assert.match(renderQuickAddBarHtml({ activeTab: 'overview' }), /data-testid="quick-add-bar"/);
  assert.match(renderQuickAddModalHtml('screen'), /data-testid="add-screen-modal"/);
  assert.match(renderQuickAddModalHtml('integration'), /data-testid="integration-preset-stripe"/);
  assert.match(renderQuickAddModalHtml('feature'), /data-testid="add-feature-priority"/);
});
