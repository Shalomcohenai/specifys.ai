/**
 * First-run Spec Viewer tour — short, plain-English, reopenable.
 */

export const TOUR_STORAGE_KEY = 'specifys_spec_v2_tour_done';

/** @constant — viewport padding for card clamping */
export const TOUR_VIEWPORT_PAD = 12;

/** @constant — gap between target and card */
export const TOUR_CARD_GAP = 12;

/** @constant — pad around target for spotlight hole */
export const TOUR_SPOTLIGHT_PAD = 8;

/** Spotlight CSS transition duration (ms) — keep in sync with founder-ux.css */
export const TOUR_SPOTLIGHT_TRANSITION_MS = 180;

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
    selector: '[data-testid="screen-mockup"]',
    prepareTab: 'wireframes',
    title: 'See a screen',
    body: 'This is how the screen could look. Pick another screen above to see it.'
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
 * When a tall target cannot share the viewport with the tour card,
 * highlight only the top part that fits.
 * @param {DomRectLike} targetRect
 * @param {{ cardHeight: number, viewportHeight: number, pad?: number, gap?: number }} opts
 * @returns {DomRectLike}
 */
export function computeTourFocusRect(targetRect, opts) {
  const pad = opts.pad ?? TOUR_VIEWPORT_PAD;
  const gap = opts.gap ?? TOUR_CARD_GAP;
  const cardHeight = Math.max(0, Number(opts.cardHeight) || 0);
  const viewportHeight = Math.max(0, Number(opts.viewportHeight) || 0);
  const free = viewportHeight - pad * 2 - cardHeight - gap;
  const height = Number(targetRect.height) || 0;
  if (free <= 0 || height <= free) {
    return {
      top: targetRect.top,
      left: targetRect.left,
      width: targetRect.width,
      height: targetRect.height,
      right: targetRect.right,
      bottom: targetRect.bottom
    };
  }
  const focusHeight = Math.max(48, free);
  return {
    top: targetRect.top,
    left: targetRect.left,
    width: targetRect.width,
    height: focusHeight,
    right: targetRect.right,
    bottom: targetRect.top + focusHeight
  };
}

/**
 * Scroll so the target (or its top part) and the tour card can both sit in the window.
 * @param {DomRectLike} targetRect
 * @param {{ cardHeight: number, viewportHeight: number, pad?: number, gap?: number }} opts
 * @returns {number} pixels to scroll down (negative scrolls up)
 */
export function computeTourScrollDelta(targetRect, opts) {
  const pad = opts.pad ?? TOUR_VIEWPORT_PAD;
  const gap = opts.gap ?? TOUR_CARD_GAP;
  const cardHeight = Math.max(0, Number(opts.cardHeight) || 0);
  const viewportHeight = Math.max(0, Number(opts.viewportHeight) || 0);
  const free = viewportHeight - pad * 2 - cardHeight - gap;
  const height = Number(targetRect.height) || 0;
  if (height > free && free > 0) {
    return targetRect.top - pad;
  }
  const roomBelow = viewportHeight - pad - targetRect.bottom - gap - cardHeight;
  if (roomBelow < 0) return -roomBelow;
  if (targetRect.top < pad) return targetRect.top - pad;
  return 0;
}

/**
 * @param {DomRectLike} targetRect
 * @param {number} [pad]
 * @returns {{ top: number, left: number, width: number, height: number }}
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
 * @returns {{ el: Element, matchedSelector: string } | null}
 */
function queryFirstMatch(selector, root) {
  if (!selector || !root?.querySelector) return null;
  const parts = String(selector)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const part of parts) {
    try {
      const el = root.querySelector(part);
      if (el) return { el, matchedSelector: part };
    } catch {
      /* invalid selector */
    }
  }
  return null;
}

/**
 * @param {string} selector
 * @param {ParentNode} root
 */
function queryFirst(selector, root) {
  return queryFirstMatch(selector, root)?.el || null;
}

/**
 * @param {{
 *   root?: HTMLElement|Document,
 *   storage?: Storage|null,
 *   document?: Document,
 *   steps?: typeof TOUR_STEPS,
 *   getTab?: () => string|null|undefined,
 *   setTab?: (tabId: string) => void
 * }} [options]
 */
export function createFirstRunTour(options = {}) {
  const doc = options.document || (typeof document !== 'undefined' ? document : null);
  const root = options.root || doc;
  const storage = options.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const allSteps = Array.isArray(options.steps) ? options.steps : TOUR_STEPS;
  const win = doc?.defaultView || (typeof window !== 'undefined' ? window : null);
  const getTab = typeof options.getTab === 'function' ? options.getTab : null;
  const setTab = typeof options.setTab === 'function' ? options.setTab : null;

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
  let stepBusy = false;
  /** Ignore scroll/resize while we programmatically place a step. */
  let suppressViewportReschedule = false;

  /** Tab / scroll when the tour opened — restored on Finish/Skip. */
  let entryTab = null;
  let entryScrollX = 0;
  let entryScrollY = 0;
  /** Tab before a prepareTab step — restored on Back from that step. */
  let tabBeforePrepare = null;

  function prefersReducedMotion() {
    try {
      return Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    } catch {
      return false;
    }
  }

  function resolveLiveSteps() {
    liveSteps = allSteps.filter((step) => {
      if (step.prepareTab) return true;
      return Boolean(queryFirst(step.selector, root));
    });
    return liveSteps;
  }

  function applySpotlight(target, matchedSelector, step, focusRect) {
    const spot = overlay?.querySelector?.('.s2-tour__spotlight');
    if (!spot || !target || !win) return;
    const rect = focusRect || target.getBoundingClientRect();
    const hole = computeSpotlightRect(rect);
    spot.style.top = `${Math.round(hole.top)}px`;
    spot.style.left = `${Math.round(hole.left)}px`;
    spot.style.width = `${Math.round(hole.width)}px`;
    spot.style.height = `${Math.round(hole.height)}px`;
    spot.setAttribute('data-testid', 'tour-spotlight');
    if (step?.id) spot.setAttribute('data-tour-target', step.id);
    if (matchedSelector) {
      spot.setAttribute('data-tour-matched-selector', matchedSelector);
      overlay?.setAttribute('data-tour-matched-selector', matchedSelector);
    }
  }

  function placeCard(target, card, matchedSelector, step) {
    if (!target || !card || !doc || !win) return;
    const narrow = win.innerWidth <= 720;
    overlay?.classList?.toggle?.('s2-tour--narrow', narrow);

    const cardWidth = card.offsetWidth || Math.min(352, win.innerWidth - TOUR_VIEWPORT_PAD * 2);
    const cardHeight = card.offsetHeight || 180;
    const live = target.getBoundingClientRect();
    const rect = computeTourFocusRect(live, {
      cardHeight,
      viewportHeight: win.innerHeight
    });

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

    applySpotlight(target, matchedSelector, step, rect);
  }

  function scrollTourTarget(target, card) {
    if (!target || !win) return;
    const cardHeight = card?.offsetHeight || 180;
    const live = target.getBoundingClientRect();
    const delta = computeTourScrollDelta(live, {
      cardHeight,
      viewportHeight: win.innerHeight
    });
    if (Math.abs(delta) < 1) return;
    try {
      win.scrollBy(0, delta);
    } catch {
      /* ignore */
    }
  }

  /**
   * Wait until the spotlight's CSS transition has painted its final box
   * (or one frame when reduced-motion disables the transition).
   * @param {number} generation
   */
  function waitForSpotlightPaint(generation) {
    return new Promise((resolve) => {
      if (generation !== placementGeneration || !active || !overlay) {
        resolve(false);
        return;
      }
      const spot = overlay.querySelector('.s2-tour__spotlight');
      const finish = () => {
        if (generation !== placementGeneration || !active) {
          resolve(false);
          return;
        }
        // One more frame so getBoundingClientRect reflects the painted end state.
        win.requestAnimationFrame(() => {
          win.requestAnimationFrame(() => {
            resolve(generation === placementGeneration && active);
          });
        });
      };

      if (!spot || prefersReducedMotion()) {
        finish();
        return;
      }

      let settled = false;
      const onEnd = (event) => {
        if (settled) return;
        if (event && event.target !== spot) return;
        if (event && event.propertyName && !/^(top|left|width|height)$/.test(event.propertyName)) {
          return;
        }
        settled = true;
        spot.removeEventListener('transitionend', onEnd);
        finish();
      };
      spot.addEventListener('transitionend', onEnd);
      win.setTimeout(() => onEnd(null), TOUR_SPOTLIGHT_TRANSITION_MS + 80);
    });
  }

  function markSettled(generation) {
    if (generation !== placementGeneration || !active || !overlay) return;
    overlay.setAttribute('data-tour-settled', '1');
  }

  function clearSettled() {
    overlay?.removeAttribute?.('data-tour-settled');
  }

  function runPlacement(generation) {
    if (!active || !overlay || !liveSteps.length) return null;
    if (generation !== placementGeneration) return null;
    const step = liveSteps[index];
    if (!step) return null;
    const match = queryFirstMatch(step.selector, root);
    const card = overlay.querySelector('.s2-tour__card');
    if (!match?.el || !card) return null;

    scrollTourTarget(match.el, card);
    placeCard(match.el, card, match.matchedSelector, step);
    return match;
  }

  /**
   * Measure → paint spotlight → wait for transition end → mark settled.
   * @param {{ clearFirst?: boolean }} [opts]
   */
  async function placeAndSettle(opts = {}) {
    if (!win || !active) return;
    const generation = ++placementGeneration;
    if (opts.clearFirst !== false) clearSettled();
    suppressViewportReschedule = true;

    try {
      const fonts = doc?.fonts;
      if (fonts?.ready && typeof fonts.ready.then === 'function') {
        try {
          await fonts.ready;
        } catch {
          /* ignore */
        }
      }

      await new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
      });
      if (generation !== placementGeneration || !active) return;

      runPlacement(generation);
      const ok = await waitForSpotlightPaint(generation);
      if (ok) markSettled(generation);
    } finally {
      win.requestAnimationFrame?.(() => {
        suppressViewportReschedule = false;
      });
    }
  }

  function schedulePlacement() {
    if (!win || !active || suppressViewportReschedule || stepBusy) return;
    // Scroll/resize refine — clear settled until the new hole has finished painting.
    void placeAndSettle({ clearFirst: true });
  }

  /**
   * Ensure prepareTab content exists; return false to skip the step.
   * @param {object} step
   */
  async function prepareStep(step) {
    if (!step?.prepareTab || !setTab) {
      return Boolean(queryFirst(step.selector, root));
    }

    const current = getTab?.() ?? null;
    if (current !== step.prepareTab) {
      if (tabBeforePrepare == null) tabBeforePrepare = current;
      setTab(step.prepareTab);
    }

    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (queryFirst(step.selector, root)) return true;
      await new Promise((r) => win?.setTimeout?.(r, 50) || setTimeout(r, 50));
    }
    return Boolean(queryFirst(step.selector, root));
  }

  function restoreTabBeforePrepare() {
    if (tabBeforePrepare != null && setTab && getTab) {
      if (getTab() !== tabBeforePrepare) setTab(tabBeforePrepare);
    }
    tabBeforePrepare = null;
  }

  function restoreEntryState() {
    if (entryTab != null && setTab && getTab && getTab() !== entryTab) {
      setTab(entryTab);
    }
    tabBeforePrepare = null;
    try {
      win?.scrollTo?.(entryScrollX, entryScrollY);
    } catch {
      /* ignore */
    }
  }

  async function paintStep() {
    if (!overlay || !liveSteps.length) return;
    const step = liveSteps[index];
    if (!step) return;

    clearSettled();
    overlay.setAttribute('data-tour-step', step.id || String(index + 1));
    overlay.setAttribute('data-tour-step-index', String(index + 1));
    overlay.removeAttribute('data-tour-matched-selector');

    const ready = await prepareStep(step);
    if (!ready) {
      // No target (e.g. no mockup) — skip this step.
      liveSteps = liveSteps.filter((_, i) => i !== index);
      if (!liveSteps.length) {
        finish(true);
        return;
      }
      if (index >= liveSteps.length) index = liveSteps.length - 1;
      await paintStep();
      return;
    }

    const match = queryFirstMatch(step.selector, root);
    if (!match?.el) {
      if (index < liveSteps.length - 1) {
        index += 1;
        await paintStep();
      } else {
        finish(true);
      }
      return;
    }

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

    await placeAndSettle({ clearFirst: true });
    nextBtn?.focus?.();
  }

  function onKeyDown(event) {
    if (!active || stepBusy) return;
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
    stepBusy = false;
    placementGeneration += 1;
    if (markDone) markTourCompleted(storage);
    restoreEntryState();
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

  function captureEntryState() {
    entryTab = getTab?.() ?? null;
    entryScrollX = win?.scrollX || 0;
    entryScrollY = win?.scrollY || 0;
    tabBeforePrepare = null;
  }

  function open() {
    if (!doc?.body) return;
    resolveLiveSteps();
    if (!liveSteps.length) return;
    if (active) {
      index = 0;
      void goToStep(0);
      return;
    }
    previousFocus = doc.activeElement || null;
    captureEntryState();
    active = true;
    index = 0;
    mountOverlay();
    void goToStep(0);
  }

  async function goToStep(nextIndex, { fromBack = false } = {}) {
    if (!active || !overlay) return;
    if (stepBusy) return;
    stepBusy = true;
    const nextBtn = overlay.querySelector('[data-testid="tour-next"]');
    const backBtn = overlay.querySelector('[data-testid="tour-back"]');
    if (nextBtn) nextBtn.disabled = true;
    if (backBtn) backBtn.disabled = true;
    try {
      const leaving = liveSteps[index];
      if (fromBack && leaving?.prepareTab) {
        restoreTabBeforePrepare();
      }
      index = nextIndex;
      await paintStep();
    } finally {
      stepBusy = false;
      if (nextBtn) nextBtn.disabled = false;
      if (backBtn) backBtn.disabled = index === 0;
    }
  }

  function start({ force = false } = {}) {
    if (!force && !shouldAutoStartTour({ mode: 'preview', storage })) {
      if (!force) return;
    }
    open();
  }

  function next() {
    if (!active || stepBusy) return;
    if (index >= liveSteps.length - 1) {
      finish(true);
      return;
    }
    void goToStep(index + 1);
  }

  function back() {
    if (!active || stepBusy || index === 0) return;
    void goToStep(index - 1, { fromBack: true });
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
