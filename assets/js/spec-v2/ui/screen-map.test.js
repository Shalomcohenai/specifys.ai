import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { layoutScreens, buildEdges, renderScreenMapHtml } from './screen-map.js';

test('layoutScreens preserves explicit positions and fills missing ones', () => {
  const screens = [
    { id: 'A', position: { x: 10, y: 20 } },
    { id: 'B' },
    { id: 'C' }
  ];
  const laid = layoutScreens(screens, { cols: 2, gapX: 100, gapY: 50, originX: 0, originY: 0 });
  assert.deepEqual(laid[0].position, { x: 10, y: 20 });
  // Index-based grid: index 1 → col 1, index 2 → col 0 row 1
  assert.deepEqual(laid[1].position, { x: 100, y: 0 });
  assert.deepEqual(laid[2].position, { x: 0, y: 50 });
});

test('buildEdges follows userFlowNextIds', () => {
  const screens = layoutScreens([
    { id: 'SCR-001', userFlowNextIds: ['SCR-002'], position: { x: 0, y: 0 } },
    { id: 'SCR-002', userFlowNextIds: [], position: { x: 100, y: 0 } }
  ]);
  const edges = buildEdges(screens);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].id, 'SCR-001->SCR-002');
});

test('renderScreenMapHtml includes nodes, goal badges, and edges', () => {
  const html = renderScreenMapHtml(createDemoSpecV2(), 'SCR-001');
  assert.match(html, /data-action="select-screen"/);
  assert.match(html, /SCR-001/);
  assert.match(html, /goal/);
  assert.match(html, /s2-map-edge/);
  assert.match(html, /is-selected/);
  assert.match(html, /code-badge/);
});
