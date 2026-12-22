import { el, escapeHtml, escapeAttr } from './dom.js';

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
      position: { x: 60 + col * 240, y: 50 + row * 150 }
    };
  });
}

/**
 * @param {object} architecture
 * @param {Array<object>} dataModels
 */
export function renderArchitectureHtml(architecture = {}, dataModels = []) {
  const nodes = layoutArchitectureNodes(architecture.nodes || []);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const width = Math.max(720, ...nodes.map((n) => n.position.x + 200), 720);
  const height = Math.max(320, ...nodes.map((n) => n.position.y + 120), 320);

  const edges = (architecture.edges || [])
    .map((edge, index) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return '';
      const x1 = from.position.x + 150;
      const y1 = from.position.y + 36;
      const x2 = to.position.x;
      const y2 = to.position.y + 36;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      // Alternate label offsets so mid-cluster labels do not stack on each other.
      const labelDy = ((index % 5) - 2) * 14;
      const label = String(edge.label || edge.protocol || '').trim();
      const path = `<path class="s2-arch-edge" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" marker-end="url(#s2-arch-arrow)" />`;
      if (!label) return path;
      return `${path}<text class="s2-arch-edge-label" text-anchor="middle" x="${midX}" y="${midY + labelDy - 8}">${escapeHtml(label)}</text>`;
    })
    .join('');

  const nodeHtml = nodes
    .map((node) =>
      el(
        'div',
        {
          class: `s2-arch-node s2-arch-type-${escapeAttr(node.type)}`,
          style: `left:${node.position.x}px;top:${node.position.y}px`,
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
