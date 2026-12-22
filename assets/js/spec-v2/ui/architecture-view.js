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
      position: { x: 60 + col * 220, y: 50 + row * 130 }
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
  const width = Math.max(640, ...nodes.map((n) => n.position.x + 180), 640);
  const height = Math.max(280, ...nodes.map((n) => n.position.y + 100), 280);

  const edges = (architecture.edges || [])
    .map((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return '';
      const x1 = from.position.x + 140;
      const y1 = from.position.y + 36;
      const x2 = to.position.x;
      const y2 = to.position.y + 36;
      const mid = (x1 + x2) / 2;
      return `<path class="s2-arch-edge" d="M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}" fill="none" marker-end="url(#s2-arch-arrow)" /><text class="s2-arch-edge-label" x="${mid}" y="${(y1 + y2) / 2 - 6}">${escapeHtml(edge.label || '')}</text>`;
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
        .map(
          (f) =>
            `<li><code>${escapeHtml(f.name)}</code> <span class="s2-muted">${escapeHtml(f.type)}${f.required ? ' · required' : ''}</span></li>`
        )
        .join('');
      const relations = (model.relations || [])
        .map((r) => `<li>${escapeHtml(r.type)} → ${escapeHtml(r.to)} <span class="s2-muted">(${escapeHtml(r.label)})</span></li>`)
        .join('');
      return el('article', { class: 's2-entity-card', 'data-entity-model': model.id }, [
        el('h3', {}, escapeHtml(model.name)),
        el('p', { class: 's2-kicker' }, 'Fields'),
        el('ul', { class: 's2-entity-fields' }, fields),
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
