import test from 'node:test';
import assert from 'node:assert/strict';

import {
  boxesOverlap,
  measureEdgeLabelSize,
  placeEdgeLabel,
  plainArchitectureEdgeLabel,
  plainDataModelSentence,
  plainFieldLabel,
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

test('renderArchitectureHtml paints all edge paths before all edge labels', () => {
  const html = renderArchitectureHtml(
    {
      nodes: [
        { id: 'a', label: 'Client', type: 'client' },
        { id: 'b', label: 'API', type: 'service' },
        { id: 'c', label: 'DB', type: 'data' }
      ],
      edges: [
        { from: 'a', to: 'b', label: 'HTTPS JSON' },
        { from: 'b', to: 'c', label: 'SQL queries' },
        { from: 'c', to: 'b', label: 'Row sets' }
      ]
    },
    []
  );

  const edgesOpen = html.indexOf('class="s2-arch-edges"');
  const labelsOpen = html.indexOf('class="s2-arch-edge-labels"');
  assert.ok(edgesOpen > -1, 'edges layer missing');
  assert.ok(labelsOpen > -1, 'labels layer missing');
  assert.ok(edgesOpen < labelsOpen, 'edges layer must precede labels layer');

  const edgesChunk = html.slice(edgesOpen, labelsOpen);
  const labelsChunk = html.slice(labelsOpen);
  assert.match(edgesChunk, /s2-arch-edge"/);
  assert.equal(edgesChunk.includes('s2-arch-edge-label'), false, 'no labels inside edges layer');
  assert.match(labelsChunk, /s2-arch-edge-label-bg/);
  assert.match(labelsChunk, /s2-arch-edge-label"/);
  assert.equal(labelsChunk.includes('s2-arch-edge"'), false, 'no edge paths inside labels layer');
  assert.match(html, /s2-arch-stage/);
  assert.match(html, /data-arch-width="/);
  assert.match(html, /sends and receives data/);
  assert.doesNotMatch(html, /HTTPS JSON/);
});

test('plainArchitectureEdgeLabel uses word boundaries and keeps plain sentences', () => {
  assert.equal(plainArchitectureEdgeLabel('HTTPS JSON'), 'sends and receives data');
  assert.equal(plainArchitectureEdgeLabel('HTTPS'), 'sends and receives data');
  assert.equal(plainArchitectureEdgeLabel('HTTP'), 'sends and receives data');
  assert.equal(plainArchitectureEdgeLabel('REST'), 'sends and receives data');
  assert.equal(plainArchitectureEdgeLabel('Read/Write'), 'saves and reads');
  assert.equal(plainArchitectureEdgeLabel('queue jobs'), 'runs background work');
  assert.equal(plainArchitectureEdgeLabel('OAuth'), 'signs in securely');
  // Substring traps must not rewrite ordinary words.
  assert.equal(plainArchitectureEdgeLabel('restaurant booking'), 'restaurant booking');
  assert.equal(plainArchitectureEdgeLabel('interest graph'), 'interest graph');
  assert.equal(plainArchitectureEdgeLabel('author profile'), 'author profile');
  assert.equal(plainArchitectureEdgeLabel('job listings board'), 'job listings board');
  // Already-plain sentences stay as written.
  assert.equal(plainArchitectureEdgeLabel('sends booking updates'), 'sends booking updates');
});

test('protocol-only HTTPS edges render as sends and receives data', () => {
  const html = renderArchitectureHtml(
    {
      nodes: [
        { id: 'a', label: 'Frontend', type: 'frontend' },
        { id: 'b', label: 'Backend', type: 'backend' }
      ],
      edges: [{ from: 'a', to: 'b', protocol: 'HTTPS' }]
    },
    []
  );
  assert.match(html, /sends and receives data/);
  assert.doesNotMatch(html, />HTTPS</);
});

test('plainDataModelSentence drops ids, FKs, timestamps and uses plain words', () => {
  assert.equal(plainFieldLabel('id'), '');
  assert.equal(plainFieldLabel('user_id'), '');
  assert.equal(plainFieldLabel('workspaceId'), '');
  assert.equal(plainFieldLabel('createdAt'), '');
  assert.equal(plainFieldLabel('updated_at'), '');
  assert.equal(plainFieldLabel('fullName'), 'full name');
  assert.equal(plainFieldLabel('due_date'), 'due date');
  assert.equal(
    plainDataModelSentence({
      name: 'Booking',
      fields: [
        { name: 'id', type: 'uuid' },
        { name: 'user_id', type: 'uuid' },
        { name: 'createdAt', type: 'datetime' },
        { name: 'fullName', type: 'string' },
        { name: 'due_date', type: 'date' }
      ]
    }),
    'Booking keeps full name, due date.'
  );
  assert.equal(
    plainDataModelSentence({
      name: 'Session',
      fields: [{ name: 'id' }, { name: 'userId' }, { name: 'created_at' }]
    }),
    'Session stores the records this product needs.'
  );
});

test('phone stack lists nodes with plain connection text between them', () => {
  const html = renderArchitectureHtml(
    {
      nodes: [
        { id: 'a', label: 'App', type: 'frontend' },
        { id: 'b', label: 'API', type: 'backend' }
      ],
      edges: [{ from: 'a', to: 'b', label: 'HTTPS JSON' }]
    },
    []
  );
  assert.match(html, /data-testid="architecture-phone-stack"/);
  assert.match(html, /s2-arch-stack__edge-text[^>]*>sends and receives data</);
});

test('data models live in a closed Technical details section with plain sentences above', () => {
  const html = renderArchitectureHtml(
    {
      nodes: [{ id: 'a', label: 'App', type: 'frontend' }],
      edges: []
    },
    [
      {
        id: 'DM-001',
        name: 'Booking',
        fields: [
          { name: 'when', type: 'datetime' },
          { name: 'client', type: 'string' }
        ]
      }
    ]
  );
  assert.match(html, /data-testid="architecture-data-summary"/);
  assert.match(html, /Booking keeps when, client/);
  assert.match(html, /data-testid="architecture-tech-details"/);
  assert.match(html, /<summary[^>]*>Technical details<\/summary>/);
  assert.match(html, /s2-entity-fields/);
  // Plain sentence is outside details; field list is inside the closed block.
  const summaryIdx = html.indexOf('architecture-data-summary');
  const detailsIdx = html.indexOf('architecture-tech-details');
  assert.ok(summaryIdx > -1 && detailsIdx > summaryIdx);
  assert.doesNotMatch(html, /<details[^>]*\sopen/);
});

test('workspace matrix header CSS forbids mid-word wrap on thead th', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url));
  const css = readFileSync(join(here, '../../../css/workspace-v2/workspace.css'), 'utf8');
  assert.match(css, /\.ws-table\s+thead\s+th\s*\{[^}]*white-space:\s*nowrap/s);
  assert.match(css, /\.ws-table\s+thead\s+th\s*\{[^}]*overflow-wrap:\s*normal/s);

  const archCss = readFileSync(join(here, '../../../css/spec-v2/spec-v2.css'), 'utf8');
  assert.match(archCss, /\.s2-arch-edge-label-bg\s*\{[^}]*fill:\s*#ffffff/si);
  assert.match(archCss, /\.s2-arch-edge-label-bg\s*\{[^}]*stroke:\s*#cbd5e1/si);
  assert.match(archCss, /\.s2-arch-edge-label-bg\s*\{[^}]*rx:\s*7/s);
});
