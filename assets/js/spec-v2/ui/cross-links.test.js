import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { resolveLinkedIds, applyHighlights, getRequirementNeighbors } from './cross-links.js';

test('selecting a screen highlights linked requirements, apis, and tasks', () => {
  const spec = createDemoSpecV2();
  const linked = resolveLinkedIds(spec, { type: 'screen', id: 'SCR-001' });
  assert.equal(linked.screenIds.has('SCR-001'), true);
  assert.equal(linked.requirementIds.has('REQ-001'), true);
  assert.equal(linked.requirementIds.has('REQ-002'), true);
  assert.equal(linked.apiIds.has('API-001'), true);
  assert.equal(linked.taskIds.has('TASK-001'), true);
});

test('selecting a requirement is bidirectional to screens/apis/tasks', () => {
  const spec = createDemoSpecV2();
  const linked = resolveLinkedIds(spec, { type: 'requirement', id: 'REQ-004' });
  assert.equal(linked.screenIds.has('SCR-002'), true);
  assert.equal(linked.apiIds.has('API-003'), true);
  assert.equal(linked.taskIds.has('TASK-002'), true);
});

test('applyHighlights toggles is-linked on matching nodes', () => {
  const spec = createDemoSpecV2();
  const linked = resolveLinkedIds(spec, { type: 'requirement', id: 'REQ-001' });
  const nodes = [
    { type: 'requirement', id: 'REQ-001', classList: { _set: new Set(), add(n){this._set.add(n);}, remove(n){this._set.delete(n);} }, getAttribute(k){ return k === 'data-entity-type' ? this.type : this.id; } },
    { type: 'requirement', id: 'REQ-999', classList: { _set: new Set(), add(n){this._set.add(n);}, remove(n){this._set.delete(n);} }, getAttribute(k){ return k === 'data-entity-type' ? this.type : this.id; } }
  ];
  const root = {
    querySelectorAll() {
      return nodes;
    }
  };
  const result = applyHighlights(root, linked);
  assert.equal(result.highlighted, 1);
  assert.equal(nodes[0].classList._set.has('is-linked'), true);
  assert.equal(nodes[1].classList._set.has('is-linked'), false);
});

test('getRequirementNeighbors returns related entities', () => {
  const spec = createDemoSpecV2();
  const neighbors = getRequirementNeighbors(spec, 'REQ-003');
  assert.equal(neighbors.requirement.id, 'REQ-003');
  assert.ok(neighbors.screens.some((s) => s.id === 'SCR-003'));
  assert.ok(neighbors.apis.some((a) => a.id === 'API-004'));
  assert.ok(neighbors.tasks.some((t) => t.id === 'TASK-003'));
});
