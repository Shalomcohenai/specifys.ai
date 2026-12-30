import { el, escapeHtml, escapeAttr } from './dom.js?v=20261228c';
import { renderCodeBadgeHtml } from './spec-codes.js?v=20261230b';

/**
 * Auto-layout screens on a grid when positions are missing.
 * @param {Array<object>} screens
 * @param {{cols?: number, gapX?: number, gapY?: number, originX?: number, originY?: number}} [opts]
 */
export function layoutScreens(screens = [], opts = {}) {
  const cols = opts.cols ?? 3;
  const gapX = opts.gapX ?? 280;
  const gapY = opts.gapY ?? 160;
  const originX = opts.originX ?? 80;
  const originY = opts.originY ?? 80;

  return screens.map((screen, index) => {
    if (screen.position?.x != null && screen.position?.y != null) {
      return { ...screen, position: { ...screen.position } };
    }
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      ...screen,
      position: { x: originX + col * gapX, y: originY + row * gapY }
    };
  });
}

/**
 * @param {Array<object>} screens
 */
export function buildEdges(screens = []) {
  const byId = new Map(screens.map((s) => [s.id, s]));
  /** @type {Array<{id:string,from:string,to:string,fromPos:{x:number,y:number},toPos:{x:number,y:number}}>} */
  const edges = [];
  for (const screen of screens) {
    for (const nextId of screen.userFlowNextIds || []) {
      const target = byId.get(nextId);
      if (!target) continue;
      edges.push({
        id: `${screen.id}->${nextId}`,
        from: screen.id,
        to: nextId,
        fromPos: screen.position,
        toPos: target.position
      });
    }
  }
  return edges;
}

/**
 * @param {object} spec
 * @param {string|null} [selectedScreenId]
 */
export function renderScreenMapHtml(spec, selectedScreenId = null) {
  const laidOut = layoutScreens(spec?.screens || []);
  const edges = buildEdges(laidOut);
  const width = Math.max(720, ...laidOut.map((s) => (s.position?.x || 0) + 220), 720);
  const height = Math.max(360, ...laidOut.map((s) => (s.position?.y || 0) + 140), 360);

  const edgeSvg = edges
    .map((edge) => {
      const x1 = edge.fromPos.x + 160;
      const y1 = edge.fromPos.y + 44;
      const x2 = edge.toPos.x;
      const y2 = edge.toPos.y + 44;
      const midX = (x1 + x2) / 2;
      return `<path class="s2-map-edge" data-edge-from="${escapeAttr(edge.from)}" data-edge-to="${escapeAttr(edge.to)}" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" marker-end="url(#s2-arrow)" />`;
    })
    .join('');

  const nodes = laidOut
    .map((screen) => {
      const reqCount = (screen.requirementIds || []).length;
      const selected = screen.id === selectedScreenId ? ' is-selected' : '';
      return el(
        'button',
        {
          type: 'button',
          class: `s2-map-node${selected}`,
          'data-entity-type': 'screen',
          'data-entity-id': screen.id,
          'data-action': 'select-screen',
          'aria-pressed': screen.id === selectedScreenId ? 'true' : 'false',
          style: `left:${screen.position.x}px;top:${screen.position.y}px`
        },
        [
          el('span', { class: 's2-map-node-name' }, escapeHtml(screen.name)),
          el('span', { class: 's2-map-node-id' }, renderCodeBadgeHtml(screen.id)),
          el(
            'span',
            { class: 's2-map-node-badge', title: 'Linked goals' },
            `${reqCount} goal${reqCount === 1 ? '' : 's'}`
          )
        ]
      );
    })
    .join('');

  return el('section', { class: 's2-screen-map', 'aria-label': 'Screen map' }, [
    el('header', { class: 's2-map-header' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Screen Map'),
        el('h2', { class: 's2-section-title' }, 'How people move through your app')
      ]),
      el('p', { class: 's2-map-hint' }, 'Click a screen to open its mockup and see linked goals.')
    ]),
    el(
      'div',
      {
        class: 's2-map-canvas',
        tabindex: '0',
        role: 'group',
        'aria-label': 'Panable screen flow canvas',
        'data-pan-root': 'true'
      },
      [
        `<svg class="s2-map-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><defs><marker id="s2-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" class="s2-map-arrow"></path></marker></defs>${edgeSvg}</svg>`,
        el('div', { class: 's2-map-nodes', style: `width:${width}px;height:${height}px` }, nodes)
      ]
    )
  ]);
}

/**
 * Wire pan behavior for the map canvas (optional progressive enhancement).
 * @param {HTMLElement} canvas
 */
export function attachMapPan(canvas) {
  if (!canvas) return () => {};
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let scrollLeft = 0;
  let scrollTop = 0;

  const onDown = (e) => {
    if (e.target?.closest?.('.s2-map-node')) return;
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    scrollLeft = canvas.scrollLeft;
    scrollTop = canvas.scrollTop;
    canvas.classList.add('is-panning');
  };
  const onMove = (e) => {
    if (!dragging) return;
    canvas.scrollLeft = scrollLeft - (e.clientX - startX);
    canvas.scrollTop = scrollTop - (e.clientY - startY);
  };
  const onUp = () => {
    dragging = false;
    canvas.classList.remove('is-panning');
  };

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
}
