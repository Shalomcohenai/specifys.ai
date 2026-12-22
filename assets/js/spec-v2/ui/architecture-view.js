import { el, escapeHtml, escapeAttr } from './dom.js';

const NODE_W = 180;
const NODE_H = 78;
const GAP_X = 460;
const GAP_Y = 300;
const ORIGIN_X = 120;
const ORIGIN_Y = 130;

/**
 * @param {Array<{id:string,label:string,type:string}>} nodes
 */
export function layoutArchitectureNodes(nodes = []) {
  const cols = Math.max(2, Math.ceil(Math.sqrt(nodes.length || 1)));
  return nodes.map((node, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      ...node,
      position: { x: ORIGIN_X + col * GAP_X, y: ORIGIN_Y + row * GAP_Y }
    };
  });
}

/**
 * @param {{x:number,y:number,w:number,h:number}} a
 * @param {{x:number,y:number,w:number,h:number}} b
 * @param {number} [pad]
 */
function boxesOverlap(a, b, pad = 8) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

/**
 * Place an edge label so its backdrop does not intersect any node box.
 * @param {number} midX
 * @param {number} midY
 * @param {number} dx
 * @param {number} dy
 * @param {string} text
 * @param {Array<{x:number,y:number,w:number,h:number}>} nodeBoxes
 * @param {number} index
 */
export function placeEdgeLabel(midX, midY, dx, dy, text, nodeBoxes, index = 0) {
  const tw = Math.max(72, Math.min(260, String(text).length * 6.8 + 20));
  const th = 24;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const along = 36 + (index % 3) * 12;
  const above = NODE_H / 2 + th / 2 + 16;
  const candidates = [
    // Prefer clear vertical offsets above/below the corridor between nodes.
    { x: midX, y: midY - above },
    { x: midX, y: midY + above },
    { x: midX, y: midY - above - 18 - index * 10 },
    { x: midX, y: midY + above + 18 + index * 10 },
    { x: midX + nx * 36, y: midY + ny * 36 },
    { x: midX - nx * 36, y: midY - ny * 36 },
    { x: midX + nx * 58, y: midY + ny * 58 },
    { x: midX - nx * 58, y: midY - ny * 58 },
    { x: midX + (dx / len) * along, y: midY + (dy / len) * along - above },
    { x: midX - (dx / len) * along, y: midY - (dy / len) * along + above },
    { x: midX + 72, y: midY - above },
    { x: midX - 72, y: midY + above }
  ];

  for (const c of candidates) {
    const box = { x: c.x - tw / 2, y: c.y - th / 2, w: tw, h: th };
    if (!nodeBoxes.some((nb) => boxesOverlap(box, nb, 12))) {
      return { x: c.x, y: c.y, tw, th };
    }
  }

  return {
    x: midX,
    y: midY - above - 40 - index * 18,
    tw,
    th
  };
}

/**
 * @param {object} architecture
 * @param {Array<object>} dataModels
 */
export function renderArchitectureHtml(architecture = {}, dataModels = []) {
  const nodes = layoutArchitectureNodes(architecture.nodes || []);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const nodeBoxes = nodes.map((n) => ({
    x: n.position.x,
    y: n.position.y,
    w: NODE_W,
    h: NODE_H
  }));

  const maxX = Math.max(0, ...nodes.map((n) => n.position.x + NODE_W));
  const maxY = Math.max(0, ...nodes.map((n) => n.position.y + NODE_H));
  const width = Math.max(1240, maxX + 160);
  const height = Math.max(620, maxY + 160);

  const edges = (architecture.edges || [])
    .map((edge, index) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return '';

      const x1 = from.position.x + NODE_W;
      const y1 = from.position.y + NODE_H / 2;
      const x2 = to.position.x;
      const y2 = to.position.y + NODE_H / 2;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const label = String(edge.label || edge.protocol || '').trim();
      const path = `<path class="s2-arch-edge" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" marker-end="url(#s2-arch-arrow)" />`;
      if (!label) return path;

      const placed = placeEdgeLabel(midX, midY, dx, dy, label, nodeBoxes, index);
      const bg = `<rect class="s2-arch-edge-label-bg" x="${placed.x - placed.tw / 2}" y="${placed.y - placed.th / 2}" width="${placed.tw}" height="${placed.th}" />`;
      const text = `<text class="s2-arch-edge-label" text-anchor="middle" dominant-baseline="middle" x="${placed.x}" y="${placed.y}">${escapeHtml(label)}</text>`;
      return `${path}${bg}${text}`;
    })
    .join('');

  const nodeHtml = nodes
    .map((node) =>
      el(
        'div',
        {
          class: `s2-arch-node s2-arch-type-${escapeAttr(node.type)}`,
          style: `left:${node.position.x}px;top:${node.position.y}px;width:${NODE_W}px`,
          'data-node-id': node.id
        },
        [
          el('span', { class: 's2-arch-type' }, escapeHtml(node.type)),
          el('span', { class: 's2-arch-label' }, escapeHtml(node.label))
        ]
      )
    )
    .join('');

  const models = (dataModels || [])
    .map((model) => {
      const fields = (model.fields || [])
        .map((f) => {
          const name = typeof f === 'string' ? f : f?.name || '';
          const type = typeof f === 'string' ? '' : f?.type || '';
          const required = typeof f === 'object' && f?.required ? ' · required' : '';
          return `<li><code>${escapeHtml(name)}</code> <span class="s2-muted">${escapeHtml(type)}${required}</span></li>`;
        })
        .join('');
      const relations = (model.relations || [])
        .map((r) => {
          if (typeof r === 'string') {
            return `<li>${escapeHtml(r)}</li>`;
          }
          const type = r?.type || 'rel';
          const to = r?.to || '';
          const label = r?.label || type;
          return `<li>${escapeHtml(type)} → ${escapeHtml(to)} <span class="s2-muted">(${escapeHtml(label)})</span></li>`;
        })
        .join('');
      return el('article', { class: 's2-entity-card', 'data-entity-model': model.id }, [
        el('h3', {}, escapeHtml(model.name)),
        el('p', { class: 's2-kicker' }, 'Fields'),
        el('ul', { class: 's2-entity-fields' }, fields || '<li class="s2-muted">None</li>'),
        el('p', { class: 's2-kicker' }, 'Relations'),
        el('ul', { class: 's2-entity-relations' }, relations || '<li class="s2-muted">None</li>')
      ]);
    })
    .join('');

  return el('section', { class: 's2-architecture' }, [
    el('header', { class: 's2-section-header' }, [
      el('p', { class: 's2-kicker' }, 'Architecture'),
      el('h2', { class: 's2-section-title' }, 'System graph & data model')
    ]),
    el(
      'div',
      { class: 's2-arch-canvas', role: 'img', 'aria-label': 'Interactive system architecture graph' },
      [
        `<svg class="s2-arch-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><defs><marker id="s2-arch-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" class="s2-map-arrow"></path></marker></defs>${edges}</svg>`,
        el('div', { class: 's2-arch-nodes', style: `width:${width}px;height:${height}px` }, nodeHtml)
      ]
    ),
    el('div', { class: 's2-entity-grid' }, models || el('p', { class: 's2-empty' }, 'No data models yet.'))
  ]);
}
