import test from 'node:test';
import assert from 'node:assert/strict';

import {
  boxesOverlap,
  measureEdgeLabelSize,
  placeEdgeLabel,
  resolveLabelCollisions,
  renderArchitectureHtml
} from './architecture-view.js';

test('boxesOverlap detects padded intersections', () => {
  assert.equal(
    boxesOverlap({ x: 0, y: 0, w: 40, h: 20 }, { x: 35, y: 0, w: 40, h: 20 }, 0),
    true
  );
  // Gap of 5px with pad=8 still counts as overlapping.
  assert.equal(
    boxesOverlap({ x: 0, y: 0, w: 40, h: 20 }, { x: 45, y: 0, w: 40, h: 20 }, 8),
    true
  );
  assert.equal(
    boxesOverlap({ x: 0, y: 0, w: 40, h: 20 }, { x: 60, y: 0, w: 40, h: 20 }, 8),
    false
  );
});

test('placeEdgeLabel avoids node boxes and prior labels', () => {
  const nodeBoxes = [
    { x: 100, y: 100, w: 180, h: 82 },
    { x: 560, y: 100, w: 180, h: 82 }
  ];
  const midX = 420;
  const midY = 141;
  const first = placeEdgeLabel(midX, midY, 280, 0, 'Retrieve KB chunks', nodeBoxes, 0);
  assert.ok(first.box);
  assert.equal(
    nodeBoxes.some((nb) => boxesOverlap(first.box, nb, 12)),
    false,
    'first label must miss nodes'
  );

  const obstacles = [...nodeBoxes, { ...first.box, _isLabel: true }];
  const second = placeEdgeLabel(
    midX,
    midY,
    280,
    0,
    'Persist tickets and audits',
    obstacles,
    1
  );
  assert.equal(
    boxesOverlap(first.box, second.box, 10),
    false,
    'second label must miss first label'
  );
  assert.equal(
    nodeBoxes.some((nb) => boxesOverlap(second.box, nb, 12)),
    false,
    'second label must miss nodes'
  );
});

test('resolveLabelCollisions separates overlapping placements', () => {
  const { tw, th } = measureEdgeLabelSize('Overlap me');
  const placements = [
    { x: 100, y: 100, tw, th, box: { x: 100 - tw / 2, y: 100 - th / 2, w: tw, h: th } },
    { x: 102, y: 101, tw, th, box: { x: 102 - tw / 2, y: 101 - th / 2, w: tw, h: th } }
  ];
  resolveLabelCollisions(placements, []);
  assert.equal(boxesOverlap(placements[0].box, placements[1].box, 10), false);
});

test('renderArchitectureHtml emits non-overlapping label backdrops for dense edges', () => {
  const html = renderArchitectureHtml(
    {
      nodes: [
        { id: 'a', label: 'Client', type: 'client' },
        { id: 'b', label: 'API', type: 'service' },
        { id: 'c', label: 'DB', type: 'data' },
        { id: 'd', label: 'Worker', type: 'service' }
      ],
      edges: [
        { from: 'a', to: 'b', label: 'MCP tool calls (scoped token)' },
        { from: 'b', to: 'a', label: 'Next agent task prompts' },
        { from: 'b', to: 'c', label: 'Persist drift and reviews' },
        { from: 'd', to: 'b', label: 'CI review job invoke' },
        { from: 'a', to: 'c', label: 'Create Checkout + portal sessions' },
        { from: 'c', to: 'a', label: 'Subscription webhook events' }
      ]
    },
    []
  );

  const re = /class="s2-arch-edge-label-bg"[^>]*x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g;
  const boxes = [];
  let match;
  while ((match = re.exec(html))) {
    boxes.push({
      x: Number(match[1]),
      y: Number(match[2]),
      w: Number(match[3]),
      h: Number(match[4])
    });
  }
  assert.equal(boxes.length, 6);

  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      assert.equal(
        boxesOverlap(boxes[i], boxes[j], 8),
        false,
        `labels ${i} and ${j} overlap: ${JSON.stringify([boxes[i], boxes[j]])}`
      );
    }
  }
});
