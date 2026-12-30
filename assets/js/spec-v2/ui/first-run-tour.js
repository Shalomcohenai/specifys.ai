/**
 * First-run Spec Viewer tour — short, plain-English, reopenable.
 */

import { escapeHtml } from './dom.js?v=20261228c';

export const TOUR_STORAGE_KEY = 'specifys_spec_v2_tour_done';

/** @constant — viewport padding for card clamping */
export const TOUR_VIEWPORT_PAD = 12;

/** @constant — gap between target and card */
export const TOUR_CARD_GAP = 12;

/** @constant — pad around target for spotlight hole */
export const TOUR_SPOTLIGHT_PAD = 8;

export const TOUR_STEPS = Object.freeze([
  {
    id: 'title',
    selector: '[data-testid="spec-title-edit"], [data-role="spec-title"]',
    title: 'Your app name',
    body: 'This is your app name. You can change it anytime.'
  },
  {
    id: 'actions',
    selector: '[data-testid="viewer-actions"]',
    title: 'What you can do next',
    body: 'Use Add to grow your plan, Share to send a link, or reopen this guide.'
  },
  {
    id: 'tabs',
    selector: '.s2-tabs',
    title: 'The parts of your plan',
    body: 'These tabs are the parts of your plan — screens, build steps, launch ideas, and Ask AI.'
  },
  {
    id: 'screens-tab',
    selector: '[data-tab="wireframes"]',
    title: 'App Screens',
    body: 'App Screens shows mockups of what people will see and tap.'
  },
  {
    id: 'mockup',
    selector: '[data-testid="screen-mockup"], [data-testid="spec-v2-main"]',
    title: 'Real labels, not jargon',
    body: 'Each mockup uses your real labels — not developer jargon.'
  },
  {
    id: 'reopen',
    selector: '[data-testid="how-this-works"]',
    title: 'Come back anytime',
    body: 'Come back here anytime if you get stuck.'
  }
]);

/**
 * @typedef {{ top: number, left: number, width: number, height: number, right: number, bottom: number }} DomRectLike
 */

/**
 * @param {DomRectLike} targetRect
 * @param {number} [pad]
 * @returns {{ top: number, left: number, width: number, height: number }}
 */
export function computeSpotlightRect(targetRect, pad = TOUR_SPOTLIGHT_PAD) {
  return {
    top: targetRect.top - pad,
    left: targetRect.left - pad,
    width: targetRect.width + pad * 2,
    height: targetRect.height + pad * 2
  };
}

/**
 * Spotlight rect must fully contain the target bounding box (within float tolerance).
 * @param {DomRectLike} spotlightRect
 * @param {DomRectLike} targetRect
 * @param {number} [tolerance]
 */
export function spotlightContainsTarget(spotlightRect, targetRect, tolerance = 1) {
  const sRight = spotlightRect.left + spotlightRect.width;
  const sBottom = spotlightRect.top + spotlightRect.height;
  return (
    spotlightRect.left <= targetRect.left + tolerance &&
    spotlightRect.top <= targetRect.top + tolerance &&
    sRight >= targetRect.right - tolerance &&
    sBottom >= targetRect.bottom - tolerance
  );
}

/**
 * @param {DomRectLike} a
 * @param {DomRectLike} b
 * @param {number} [gap]
 */
export function rectsOverlapWithGap(a, b, gap = 0) {
  return !(
    a.left + a.width + gap <= b.left ||
    b.left + b.width + gap <= a.left ||
    a.top + a.height + gap <= b.top ||
    b.top + b.height + gap <= a.top
  );
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * @param {{
 *   targetRect: DomRectLike,
 *   cardWidth: number,
 *   cardHeight: number,
 *   viewportWidth: number,
 *   viewportHeight: number,
 *   viewportPad?: number,
 *   cardGap?: number,
 *   narrow?: boolean
 * }} params
 * @returns {{ top: number, left: number }}
 */
export function computeCardPosition(params) {
  const viewportPad = params.viewportPad ?? TOUR_VIEWPORT_PAD;
  const cardGap = params.cardGap ?? TOUR_CARD_GAP;
  const { targetRect, cardWidth, cardHeight, viewportWidth, viewportHeight } = params;
  const narrow = Boolean(params.narrow);

  const effectiveCardW = narrow
    ? Math.min(cardWidth, viewportWidth - viewportPad * 2)
    : cardWidth;
  const effectiveCardH = cardHeight;

  const targetBox = {
    top: targetRect.top,
    left: targetRect.left,
    width: targetRect.width,
    height: targetRect.height
  };

  const spaceBelow = viewportHeight - targetRect.bottom - cardGap - viewportPad;
  const spaceAbove = targetRect.top - cardGap - viewportPad;
  const preferBelow = spaceBelow >= effectiveCardH || spaceBelow >= spaceAbove;

  /** @type {Array<{ top: number, left: number, primary: boolean }>} */
  const candidates = [];

  const alignLeft = () =>
    narrow ? viewportPad : clamp(targetRect.left, viewportPad, viewportWidth - effectiveCardW - viewportPad);

  if (preferBelow) {
    candidates.push({
      top: targetRect.bottom + cardGap,
      left: alignLeft(),
      primary: true
    });
    candidates.push({
      top: targetRect.top - cardGap - effectiveCardH,
      left: alignLeft(),
      primary: false
    });
  } else {
    candidates.push({
      top: targetRect.top - cardGap - effectiveCardH,
      left: alignLeft(),
      primary: true
    });
    candidates.push({
      top: targetRect.bottom + cardGap,
      left: alignLeft(),
      primary: false
    });
  }

  /** @type {{ top: number, left: number } | null} */
  let best = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    let top = cand.top;
    let left = cand.left;
    top = clamp(top, viewportPad, viewportHeight - effectiveCardH - viewportPad);
    left = clamp(left, viewportPad, viewportWidth - effectiveCardW - viewportPad);

    const cardRect = {
      top,
      left,
      width: effectiveCardW,
      height: effectiveCardH
    };

    const inViewport =
      top >= viewportPad - 0.5 &&
      left >= viewportPad - 0.5 &&
      top + effectiveCardH <= viewportHeight - viewportPad + 0.5 &&
      left + effectiveCardW <= viewportWidth - viewportPad + 0.5;

    const overlaps = rectsOverlapWithGap(cardRect, targetBox, 4);
    const score =
      (inViewport ? 1000 : 0) +
      (overlaps ? -500 : 200) +
      (cand.primary ? 50 : 0) +
      (preferBelow && cand.top > targetRect.bottom ? 30 : 0);

    if (score > bestScore) {
      bestScore = score;
      best = { top, left };
    }
  }

  if (!best) {
    best = {
      top: clamp(targetRect.bottom + cardGap, viewportPad, viewportHeight - effectiveCardH - viewportPad),
      left: alignLeft()
    };
  }

  let { top, left } = best;
  const cardRect = { top, left, width: effectiveCardW, height: effectiveCardH };
  if (rectsOverlapWithGap(cardRect, targetBox, 4)) {
    if (targetRect.bottom + cardGap + effectiveCardH <= viewportHeight - viewportPad) {
      top = targetRect.bottom + cardGap;
    } else {
      top = targetRect.top - cardGap - effectiveCardH;
    }
    top = clamp(top, viewportPad, viewportHeight - effectiveCardH - viewportPad);
    left = clamp(left, viewportPad, viewportWidth - effectiveCardW - viewportPad);
  }

  return { top, left };
}

/**
 * @param {Storage|null|undefined} storage
 */
export function hasCompletedTour(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  try {
    return store?.getItem?.(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * @param {Storage|null|undefined} storage
 */
export function markTourCompleted(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  try {
    store?.setItem?.(TOUR_STORAGE_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Auto-start only after a first wizard generation (preview) for new browsers.
 * @param {{ mode?: string, storage?: Storage|null }} opts
 */
export function shouldAutoStartTour(opts = {}) {
  if (opts.mode !== 'preview') return false;
  return !hasCompletedTour(opts.storage);
}

/**
 * @param {string} selector
 * @param {ParentNode} root
 */
function queryFirst(selector, root) {
  if (!selector || !root?.querySelector) return null;
  const parts = String(selector)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const part of parts) {
    try {
      const el = root.querySelector(part);
      if (el) return el;
    } catch {
      /* invalid selector */
    }
  }
  return null;
}

/**
 * @param {{
 *   root?: HTMLElement|Document,
 *   storage?: Storage|null,
 *   document?: Document,
 *   steps?: typeof TOUR_STEPS
 * }} [options]
 */
export function createFirstRunTour(options = {}) {
  const doc = options.document || (typeof document !== 'undefined' ? document : null);
  const root = options.root || doc;
  const storage = options.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const allSteps = Array.isArray(options.steps) ? options.steps : TOUR_STEPS;
  const win = doc?.defaultView || (typeof window !== 'undefined' ? window : null);

  let active = false;
  let index = 0;
  /** @type {HTMLElement|null} */
  let overlay = null;
  /** @type {Element|null} */
  let previousFocus = null;
  /** @type {Array<object>} */
  let liveSteps = [];
  let placementGeneration = 0;
  /** @type {((event: Event) => void)|null} */
  let onViewportChange = null;

  function resolveLiveSteps() {
    liveSteps = allSteps.filter((step) => Boolean(queryFirst(step.selector, root)));
    return liveSteps;
  }

  function applySpotlight(target) {
    const spot = overlay?.querySelector?.('.s2-tour__spotlight');
    if (!spot || !target || !win) return;
    const rect = target.getBoundingClientRect();
    const hole = computeSpotlightRect(rect);
    spot.style.top = `${Math.round(hole.top)}px`;
    spot.style.left = `${Math.round(hole.left)}px`;
    spot.style.width = `${Math.round(hole.width)}px`;
    spot.style.height = `${Math.round(hole.height)}px`;
    spot.setAttribute('data-testid', 'tour-spotlight');
    const step = liveSteps[index];
    if (step?.id) spot.setAttribute('data-tour-target', step.id);
  }

  function placeCard(target, card) {
    if (!target || !card || !doc || !win) return;
    const rect = target.getBoundingClientRect();
    const narrow = win.innerWidth <= 720;
    overlay?.classList?.toggle?.('s2-tour--narrow', narrow);

    const cardWidth = card.offsetWidth || Math.min(352, win.innerWidth - TOUR_VIEWPORT_PAD * 2);
    const cardHeight = card.offsetHeight || 180;

    const { top, left } = computeCardPosition({
      targetRect: rect,
      cardWidth,
      cardHeight,
      viewportWidth: win.innerWidth,
      viewportHeight: win.innerHeight,
      narrow
    });

    card.style.top = `${Math.round(top)}px`;
    if (narrow) {
      card.style.removeProperty('left');
      card.style.removeProperty('width');
    } else {
      card.style.left = `${Math.round(left)}px`;
      card.style.removeProperty('right');
    }

    applySpotlight(target);
  }

  function runPlacement() {
    if (!active || !overlay || !liveSteps.length) return;
    const step = liveSteps[index];
    if (!step) return;
    const target = queryFirst(step.selector, root);
    const card = overlay.querySelector('.s2-tour__card');
    if (!target || !card) return;
    try {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    } catch {
      try {
        target.scrollIntoView();
      } catch {
        /* ignore */
      }
    }
    placeCard(target, card);
    overlay.setAttribute('data-tour-settled', '1');
  }

  function schedulePlacement() {
    if (!win) return;
    const generation = ++placementGeneration;
    const done = () => {
      if (generation !== placementGeneration || !active) return;
      runPlacement();
    };

    const afterFonts = (fn) => {
      const fonts = doc?.fonts;
      if (fonts?.ready && typeof fonts.ready.then === 'function') {
        fonts.ready.then(fn).catch(fn);
      } else {
        fn();
      }
    };

    win.requestAnimationFrame(() => {
      win.requestAnimationFrame(() => {
        afterFonts(() => {
          if (typeof win.requestIdleCallback === 'function') {
            win.requestIdleCallback(done, { timeout: 120 });
          } else {
            done();
          }
        });
      });
    });
  }

  function paintStep() {
    if (!overlay || !liveSteps.length) return;
    const step = liveSteps[index];
    if (!step) return;
    const target = queryFirst(step.selector, root);
    if (!target) {
      // Skip missing targets without blocking the page.
      if (index < liveSteps.length - 1) {
        index += 1;
        paintStep();
      } else {
        finish(true);
      }
      return;
    }

    overlay.removeAttribute('data-tour-settled');
    overlay.setAttribute('data-tour-step', step.id || String(index + 1));
    overlay.setAttribute('data-tour-step-index', String(index + 1));

    const progress = overlay.querySelector('[data-testid="tour-progress"]');
    const title = overlay.querySelector('[data-testid="tour-title"]');
    const body = overlay.querySelector('[data-testid="tour-body"]');
    const nextBtn = overlay.querySelector('[data-testid="tour-next"]');
    const backBtn = overlay.querySelector('[data-testid="tour-back"]');
    if (progress) progress.textContent = `Step ${index + 1} of ${liveSteps.length}`;
    if (title) title.textContent = step.title;
    if (body) body.textContent = step.body;
    if (nextBtn) nextBtn.textContent = index >= liveSteps.length - 1 ? 'Finish' : 'Next';
    if (backBtn) backBtn.disabled = index === 0;

    // Place immediately so card copy and spotlight never diverge across a step change.
    // schedulePlacement() then refines after fonts/layout settle.
    runPlacement();
    overlay.setAttribute('data-tour-settled', '1');
    schedulePlacement();
    nextBtn?.focus?.();
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      skip();
    } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
      if (event.target?.matches?.('button, a, input, textarea, select')) {
        if (event.key === 'Enter' && event.target?.matches?.('button')) return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        next();
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      back();
    }
  }

  function mountOverlay() {
    if (!doc?.body) return;
    overlay = doc.createElement('div');
    overlay.className = 's2-tour';
    overlay.setAttribute('data-testid', 'first-run-tour');
    overlay.innerHTML = `
      <div class="s2-tour__scrim" data-action="tour-skip" aria-hidden="true"></div>
      <div class="s2-tour__spotlight" aria-hidden="true"></div>
      <div class="s2-tour__card" role="dialog" aria-modal="true" aria-labelledby="s2-tour-title" tabindex="-1">
        <p class="s2-tour__progress" data-testid="tour-progress"></p>
        <h2 class="s2-tour__title" id="s2-tour-title" data-testid="tour-title"></h2>
        <p class="s2-tour__body" data-testid="tour-body"></p>
        <div class="s2-tour__actions">
          <button type="button" class="s2-btn s2-btn-ghost" data-action="tour-skip" data-testid="tour-skip">Skip</button>
          <span class="s2-tour__spacer" aria-hidden="true"></span>
          <button type="button" class="s2-btn s2-btn-ghost" data-action="tour-back" data-testid="tour-back">Back</button>
          <button type="button" class="s2-btn s2-btn-primary" data-action="tour-next" data-testid="tour-next">Next</button>
        </div>
      </div>`;
    doc.body.appendChild(overlay);
    overlay.addEventListener('click', (event) => {
      const action = event.target?.closest?.('[data-action]')?.getAttribute('data-action');
      if (action === 'tour-skip') skip();
      else if (action === 'tour-next') next();
      else if (action === 'tour-back') back();
    });
    doc.addEventListener('keydown', onKeyDown, true);

    onViewportChange = () => {
      if (active) schedulePlacement();
    };
    win?.addEventListener?.('scroll', onViewportChange, true);
    win?.addEventListener?.('resize', onViewportChange);
  }

  function finish(markDone) {
    if (!active) return;
    active = false;
    placementGeneration += 1;
    if (markDone) markTourCompleted(storage);
    if (onViewportChange) {
      win?.removeEventListener?.('scroll', onViewportChange, true);
      win?.removeEventListener?.('resize', onViewportChange);
      onViewportChange = null;
    }
    if (overlay?.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    doc?.removeEventListener?.('keydown', onKeyDown, true);
    if (previousFocus && typeof previousFocus.focus === 'function') {
      try {
        previousFocus.focus();
      } catch {
        /* ignore */
      }
    }
    previousFocus = null;
  }

  function open() {
    if (!doc?.body) return;
    resolveLiveSteps();
    if (!liveSteps.length) return;
    if (active) {
      index = 0;
      paintStep();
      return;
    }
    previousFocus = doc.activeElement || null;
    active = true;
    index = 0;
    mountOverlay();
    paintStep();
  }

  function start({ force = false } = {}) {
    if (!force && !shouldAutoStartTour({ mode: 'preview', storage })) {
      // Caller may pass mode via options later — force path used by How this works.
      if (!force) return;
    }
    open();
  }

  function next() {
    if (!active) return;
    if (index >= liveSteps.length - 1) {
      finish(true);
      return;
    }
    index += 1;
    paintStep();
  }

  function back() {
    if (!active || index === 0) return;
    index -= 1;
    paintStep();
  }

  function skip() {
    finish(true);
  }

  function close() {
    finish(false);
  }

  function destroy() {
    finish(false);
  }

  return {
    start: (opts) => {
      if (opts?.force) {
        open();
        return;
      }
      if (shouldAutoStartTour({ mode: opts?.mode || 'preview', storage })) open();
    },
    open,
    close,
    next,
    back,
    skip,
    destroy,
    isActive: () => active,
    getStepIndex: () => index
  };
}