import { el, escapeHtml, escapeAttr } from './dom.js?v=20261228c';

const NODE_W = 180;
const NODE_H = 82;
const GAP_X = 460;
const GAP_Y = 300;
const ORIGIN_X = 120;
const ORIGIN_Y = 130;
const LABEL_PAD = 14;
const NODE_PAD = 14;
/** Extra clearance so label pills never rest on the connecting curve. */
const EDGE_LABEL_CLEARANCE = 28;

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
export function boxesOverlap(a, b, pad = 8) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

/**
 * Estimate edge-label backdrop size from text length.
 * Comfortable horizontal/vertical padding so text never kisses the pill edge.
 * @param {string} text
 */
export function measureEdgeLabelSize(text) {
  // Wider horizontal padding + taller pill so text never kisses stroke or curve.
  const tw = Math.max(84, Math.min(300, String(text).length * 6.8 + 36));
  const th = 30;
  return { tw, th };
}

/**
 * Build candidate anchor points along/around an edge corridor.
 * @param {number} midX
 * @param {number} midY
 * @param {number} dx
 * @param {number} dy
 * @param {number} index
 * @param {number} tw
 * @param {number} th
 */
function buildLabelCandidates(midX, midY, dx, dy, index, tw, th) {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const above = NODE_H / 2 + th / 2 + EDGE_LABEL_CLEARANCE;
  const sideSign = index % 2 === 0 ? -1 : 1;
  const candidates = [];

  const push = (x, y) => {
    candidates.push({ x, y });
  };

  // Prefer opposite sides of the corridor for successive edges (helps reverse pairs).
  // Never seed the exact midpoint — labels sitting on the stroke look broken on desktop.
  push(midX + nx * above * sideSign, midY + ny * above * sideSign);
  push(midX - nx * above * sideSign, midY - ny * above * sideSign);
  push(midX, midY - above);
  push(midX, midY + above);

  for (const along of [0, 32, -32, 56, -56, 80, -80, 108, -108]) {
    for (const perp of [
      above,
      -above,
      above + 26,
      -(above + 26),
      above + 48,
      -(above + 48),
      above + 72,
      -(above + 72)
    ]) {
      push(midX + ux * along + nx * perp, midY + uy * along + ny * perp);
    }
  }

  // Radial spiral fallback around the midpoint.
  for (let ring = 1; ring <= 8; ring += 1) {
    const radius = above + ring * 18;
    const steps = 8 + ring * 2;
    for (let s = 0; s < steps; s += 1) {
      const angle = (Math.PI * 2 * s) / steps + index * 0.35;
      push(midX + Math.cos(angle) * radius, midY + Math.sin(angle) * radius);
    }
  }

  // Keep first preference early; de-dupe near-identical points.
  const seen = new Set();
  return candidates.filter((c) => {
    const key = `${Math.round(c.x)},${Math.round(c.y)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Place an edge label so its backdrop does not intersect nodes or other labels.
 * @param {number} midX
 * @param {number} midY
 * @param {number} dx
 * @param {number} dy
 * @param {string} text
 * @param {Array<{x:number,y:number,w:number,h:number}>} obstacleBoxes node + already-placed labels
 * @param {number} [index]
 * @returns {{x:number,y:number,tw:number,th:number,box:{x:number,y:number,w:number,h:number}}}
 */
export function placeEdgeLabel(midX, midY, dx, dy, text, obstacleBoxes = [], index = 0) {
  const { tw, th } = measureEdgeLabelSize(text);
  const candidates = buildLabelCandidates(midX, midY, dx, dy, index, tw, th);

  for (const c of candidates) {
    const box = { x: c.x - tw / 2, y: c.y - th / 2, w: tw, h: th };
    const hitsObstacle = obstacleBoxes.some((ob) =>
      boxesOverlap(box, ob, ob._isLabel ? LABEL_PAD : NODE_PAD)
    );
    if (!hitsObstacle) {
      return { x: c.x, y: c.y, tw, th, box };
    }
  }

  // Last resort: stack far above the corridor with an index-based offset.
  const fallbackY =
    midY - (NODE_H / 2 + th / 2 + EDGE_LABEL_CLEARANCE) - 56 - index * (th + LABEL_PAD + 6);
  const box = { x: midX - tw / 2, y: fallbackY - th / 2, w: tw, h: th };
  return { x: midX, y: fallbackY, tw, th, box };
}

/**
 * Iteratively nudge overlapping labels until clear (or max passes).
 * @param {Array<{x:number,y:number,tw:number,th:number,box:object}>} placements
 * @param {Array<{x:number,y:number,w:number,h:number}>} nodeBoxes
 */
export function resolveLabelCollisions(placements, nodeBoxes) {
  const maxPasses = 24;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let moved = false;
    for (let i = 0; i < placements.length; i += 1) {
      for (let j = i + 1; j < placements.length; j += 1) {
        const a = placements[i];
        const b = placements[j];
        if (!boxesOverlap(a.box, b.box, LABEL_PAD)) continue;
        const shift = (a.th + b.th) / 2 + LABEL_PAD + 2;
        // Nudge later label away from earlier one (prefer vertical separation).
        const dy = b.box.y + b.box.h / 2 >= a.box.y + a.box.h / 2 ? shift : -shift;
        b.y += dy;
        b.box.y += dy;
        moved = true;

        // If that lands on a node, try an extra perpendicular push.
        if (nodeBoxes.some((nb) => boxesOverlap(b.box, nb, NODE_PAD))) {
          b.x += 18;
          b.box.x += 18;
          if (nodeBoxes.some((nb) => boxesOverlap(b.box, nb, NODE_PAD))) {
            b.x -= 36;
            b.box.x -= 36;
          }
        }
      }
    }
    if (!moved) break;
  }
  return placements;
}

/**
 * Turn technical edge labels into plain words for founders.
 * Matches protocol tokens as whole words so "rest" ≠ "restaurant",
 * "auth" ≠ "author", and "job" ≠ "job listings".
 * Plain sentences with no protocol tokens are left unchanged.
 * @param {string} raw
 * @returns {string}
 */
export function plainArchitectureEdgeLabel(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^https?$/i.test(text)) {
    return 'sends and receives data';
  }
  if (/\bhttps?\s*json\b|\bjson\s*over\s*https\b|\brest\b|\bgraphql\b/i.test(text)) {
    return 'sends and receives data';
  }
  if (/\bread\s*\/?\s*write\b|\bsql\b|\bquer(?:y|ies)\b|\brow sets\b|\bcrud\b/i.test(text)) {
    return 'saves and reads';
  }
  // "job listings" stays; "queue jobs" / lone "jobs" become background work.
  if (
    /\benqueue\b|\bqueue\b|\basync\b|\bworker\b|\bjobs?\b(?!\s+listings?\b)/i.test(text)
  ) {
    return 'runs background work';
  }
  if (/\bwebhook\b/i.test(text)) return 'sends updates';
  if (/\boauth\b|\bauth\b|\bjwt\b|\btoken\b/i.test(text)) return 'signs in securely';
  return text;
}

/**
 * Drop ids, foreign keys, and timestamps; turn remaining field names into plain words.
 * @param {string} raw
 * @returns {string}
 */
export function plainFieldLabel(raw) {
  const name = String(raw || '').trim();
  if (!name) return '';
  const compact = name.replace(/[^a-zA-Z0-9]+/g, '').toLowerCase();
  if (!compact) return '';
  if (/^(id|uuid|guid)$/i.test(compact)) return '';
  if (/(^|_)(id|uuid|guid)$/i.test(name) || /Id$|UUID$|Guid$/.test(name)) return '';
  if (/^(created|updated|deleted|modified)(at|on)?$/i.test(compact)) return '';
  if (/^(created|updated|deleted|modified)_?(at|on)$/i.test(name)) return '';
  if (/timestamp|datetime/i.test(compact) && /^(created|updated|deleted|modified)/i.test(compact)) {
    return '';
  }
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
  const known = {
    fullname: 'full name',
    firstname: 'first name',
    lastname: 'last name',
    duedate: 'due date',
    emailaddress: 'email',
    phonenumber: 'phone number',
    status: 'status',
    title: 'title',
    name: 'name',
    amount: 'amount',
    price: 'price',
    client: 'client',
    when: 'when'
  };
  const key = words.replace(/\s+/g, '');
  if (known[key]) return known[key];
  return words;
}

/**
 * One plain sentence describing a data model for the open summary list.
 * @param {object} model
 */
export function plainDataModelSentence(model) {
  const name = String(model?.name || 'Record').trim() || 'Record';
  const fields = Array.isArray(model?.fields) ? model.fields : [];
  const fieldNames = fields
    .map((f) => (typeof f === 'string' ? f : f?.name || ''))
    .map((n) => plainFieldLabel(n))
    .filter(Boolean)
    .slice(0, 3);
  if (fieldNames.length) {
    return `${name} keeps ${fieldNames.join(', ')}.`;
  }
  return `${name} stores the records this product needs.`;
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

  const edgeDefs = (architecture.edges || [])
    .map((edge, index) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return null;

      const x1 = from.position.x + NODE_W;
      const y1 = from.position.y + NODE_H / 2;
      const x2 = to.position.x;
      const y2 = to.position.y + NODE_H / 2;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const label = plainArchitectureEdgeLabel(edge.label || edge.protocol || '');
      const path = `<path class="s2-arch-edge" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" marker-end="url(#s2-arch-arrow)" />`;
      return { path, label, midX, midY, dx, dy, index };
    })
    .filter(Boolean);

  const placements = [];
  const obstacleBoxes = [...nodeBoxes];

  for (const edge of edgeDefs) {
    if (!edge.label) continue;
    const placed = placeEdgeLabel(
      edge.midX,
      edge.midY,
      edge.dx,
      edge.dy,
      edge.label,
      obstacleBoxes,
      edge.index
    );
    placed._isLabel = true;
    placed.box._isLabel = true;
    placements.push(placed);
    obstacleBoxes.push(placed.box);
  }

  resolveLabelCollisions(placements, nodeBoxes);

  // Paint order: ALL edge paths first (lower layer), THEN all label pills on top.
  // Interleaving path→label→path lets later curves strike through earlier labels.
  const edgePaths = edgeDefs.map((edge) => edge.path).join('');
  let labelIndex = 0;
  const edgeLabels = edgeDefs
    .map((edge) => {
      if (!edge.label) return '';
      const placed = placements[labelIndex++];
      const bg = `<rect class="s2-arch-edge-label-bg" x="${placed.x - placed.tw / 2}" y="${placed.y - placed.th / 2}" width="${placed.tw}" height="${placed.th}" />`;
      const text = `<text class="s2-arch-edge-label" text-anchor="middle" dominant-baseline="middle" x="${placed.x}" y="${placed.y}">${escapeHtml(edge.label)}</text>`;
      return `${bg}${text}`;
    })
    .join('');
  const edges = `<g class="s2-arch-edges">${edgePaths}</g><g class="s2-arch-edge-labels">${edgeLabels}</g>`;

  const maxX = Math.max(
    0,
    ...nodes.map((n) => n.position.x + NODE_W),
    ...placements.map((p) => p.box.x + p.box.w)
  );
  const maxY = Math.max(
    0,
    ...nodes.map((n) => n.position.y + NODE_H),
    ...placements.map((p) => p.box.y + p.box.h)
  );
  const minX = Math.min(0, ...placements.map((p) => p.box.x));
  const minY = Math.min(0, ...placements.map((p) => p.box.y));
  const padLeft = minX < 0 ? Math.ceil(-minX) + 24 : 0;
  const padTop = minY < 0 ? Math.ceil(-minY) + 24 : 0;
  const width = Math.max(1240, maxX + 160 + padLeft);
  const height = Math.max(620, maxY + 160 + padTop);

  // If labels spilled into negative space, shift SVG content via a wrapping transform group.
  const shiftGroupOpen = padLeft || padTop ? `<g transform="translate(${padLeft} ${padTop})">` : '';
  const shiftGroupClose = padLeft || padTop ? '</g>' : '';
  const nodeOffsetStyle =
    padLeft || padTop
      ? `width:${width}px;height:${height}px;transform:translate(${padLeft}px,${padTop}px)`
      : `width:${width}px;height:${height}px`;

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

  const modelList = Array.isArray(dataModels) ? dataModels : [];
  const plainSentences = modelList.map((model) => plainDataModelSentence(model)).filter(Boolean);
  const models = modelList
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

  // Plain one-liners stay visible; field lists live in a closed Technical details block.
  const dataSummary = plainSentences.length
    ? el(
        'ul',
        { class: 's2-tech-details__plain', 'data-testid': 'architecture-data-summary' },
        plainSentences.map((sentence) => el('li', {}, escapeHtml(sentence)))
      )
    : '';
  const technicalDetails = modelList.length
    ? el('details', { class: 's2-tech-details', 'data-testid': 'architecture-tech-details' }, [
        el('summary', { class: 's2-tech-details__summary' }, 'Technical details'),
        el('div', { class: 's2-entity-grid' }, models)
      ])
    : el('p', { class: 's2-empty' }, 'No data models yet.');

  // Phone / tablet: stack boxes with connection text between them (readable ≥12px).
  // Desktop keeps the interactive graph; CSS toggles which surface is visible.
  const phoneStackItems = [];
  const stackShown = new Set();
  for (const edge of architecture.edges || []) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    if (!stackShown.has(from.id)) {
      phoneStackItems.push(
        el('li', { class: 's2-arch-stack__node', 'data-node-id': from.id }, [
          el('span', { class: 's2-arch-stack__type' }, escapeHtml(from.type || '')),
          el('span', { class: 's2-arch-stack__label' }, escapeHtml(from.label || from.id))
        ])
      );
      stackShown.add(from.id);
    }
    const stackLabel = plainArchitectureEdgeLabel(edge.label || edge.protocol || '');
    if (stackLabel) {
      phoneStackItems.push(
        el('li', { class: 's2-arch-stack__edge', 'aria-hidden': 'true' }, [
          el('span', { class: 's2-arch-stack__edge-arrow' }, '↓'),
          el('span', { class: 's2-arch-stack__edge-text' }, escapeHtml(stackLabel))
        ])
      );
    }
    if (!stackShown.has(to.id)) {
      phoneStackItems.push(
        el('li', { class: 's2-arch-stack__node', 'data-node-id': to.id }, [
          el('span', { class: 's2-arch-stack__type' }, escapeHtml(to.type || '')),
          el('span', { class: 's2-arch-stack__label' }, escapeHtml(to.label || to.id))
        ])
      );
      stackShown.add(to.id);
    }
  }
  for (const node of nodes) {
    if (stackShown.has(node.id)) continue;
    phoneStackItems.push(
      el('li', { class: 's2-arch-stack__node', 'data-node-id': node.id }, [
        el('span', { class: 's2-arch-stack__type' }, escapeHtml(node.type || '')),
        el('span', { class: 's2-arch-stack__label' }, escapeHtml(node.label || node.id))
      ])
    );
  }
  const phoneStack = phoneStackItems.length
    ? el(
        'ol',
        {
          class: 's2-arch-stack',
          'data-testid': 'architecture-phone-stack',
          'aria-label': 'How the parts connect'
        },
        phoneStackItems
      )
    : '';

  return el('section', { class: 's2-architecture' }, [
    el('header', { class: 's2-section-header' }, [
      el('p', { class: 's2-kicker' }, 'How It Works'),
      el('h2', { class: 's2-section-title' }, 'System graph & data model')
    ]),
    el(
      'div',
      {
        class: 's2-arch-canvas',
        role: 'img',
        'aria-label': 'Interactive system architecture graph',
        'data-arch-width': String(width),
        'data-arch-height': String(height)
      },
      [
        el(
          'div',
          {
            class: 's2-arch-stage',
            style: `--arch-w:${width};--arch-h:${height};width:${width}px;height:${height}px`
          },
          [
            `<svg class="s2-arch-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><marker id="s2-arch-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" class="s2-map-arrow"></path></marker></defs>${shiftGroupOpen}${edges}${shiftGroupClose}</svg>`,
            el('div', { class: 's2-arch-nodes', style: nodeOffsetStyle }, nodeHtml)
          ]
        )
      ]
    ),
    phoneStack,
    dataSummary,
    technicalDetails
  ]);
}

/**
 * Scale the System Graph stage to fit on wide viewports only.
 * Below 768px the phone stack is shown instead — never shrink graph text.
 * @param {HTMLElement|null} canvas
 * @returns {() => void} cleanup
 */
export function fitArchitectureCanvas(canvas) {
  if (!canvas || typeof window === 'undefined') return () => {};
  const stage = canvas.querySelector('.s2-arch-stage');
  if (!stage) return () => {};

  const designW = Number(canvas.getAttribute('data-arch-width')) || 0;
  const designH = Number(canvas.getAttribute('data-arch-height')) || 0;

  const apply = () => {
    const available = canvas.clientWidth;
    const wide = window.innerWidth >= 768;
    if (wide && designW > 0 && available > 0 && designW > available) {
      const scale = available / designW;
      stage.style.transform = `scale(${scale})`;
      stage.style.transformOrigin = 'top left';
      // transform does not shrink layout — pull margins so scrollWidth == visual width.
      stage.style.marginRight = `${designW * scale - designW}px`;
      stage.style.marginBottom = `${designH * scale - designH}px`;
      canvas.style.height = `${Math.ceil(designH * scale)}px`;
      canvas.style.overflowX = 'hidden';
    } else {
      stage.style.transform = '';
      stage.style.transformOrigin = '';
      stage.style.marginRight = '';
      stage.style.marginBottom = '';
      canvas.style.height = '';
      canvas.style.overflowX = 'hidden';
    }
  };

  apply();

  /** @type {ResizeObserver|null} */
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => apply());
    ro.observe(canvas);
  }
  window.addEventListener('resize', apply);

  return () => {
    if (ro) ro.disconnect();
    window.removeEventListener('resize', apply);
  };
}
