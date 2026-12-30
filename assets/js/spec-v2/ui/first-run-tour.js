/**
 * First-run Spec Viewer tour — short, plain-English, reopenable.
 */

import { escapeHtml } from './dom.js?v=20261228c';

export const TOUR_STORAGE_KEY = 'specifys_spec_v2_tour_done';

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

  let active = false;
  let index = 0;
  /** @type {HTMLElement|null} */
  let overlay = null;
  /** @type {Element|null} */
  let previousFocus = null;
  /** @type {Array<object>} */
  let liveSteps = [];

  function resolveLiveSteps() {
    liveSteps = allSteps.filter((step) => Boolean(queryFirst(step.selector, root)));
    return liveSteps;
  }

  function placeCard(target, card) {
    if (!target || !card || !doc) return;
    const rect = target.getBoundingClientRect();
    const pad = 12;
    const cardHeight = card.offsetHeight || 180;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeBelow = spaceBelow > cardHeight + pad || rect.top < cardHeight + pad;
    let top = placeBelow ? rect.bottom + pad : Math.max(pad, rect.top - cardHeight - pad);
    let left = Math.max(pad, Math.min(rect.left, window.innerWidth - card.offsetWidth - pad));
    if (window.innerWidth <= 420) {
      left = pad;
    }
    card.style.top = `${Math.round(top)}px`;
    card.style.left = `${Math.round(left)}px`;

    const spot = overlay?.querySelector?.('.s2-tour__spotlight');
    if (spot) {
      spot.style.top = `${Math.round(rect.top - 6)}px`;
      spot.style.left = `${Math.round(rect.left - 6)}px`;
      spot.style.width = `${Math.round(rect.width + 12)}px`;
      spot.style.height = `${Math.round(rect.height + 12)}px`;
    }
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

    const card = overlay.querySelector('.s2-tour__card');
    placeCard(target, card);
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
  }

  function finish(markDone) {
    if (!active) return;
    active = false;
    if (markDone) markTourCompleted(storage);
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
