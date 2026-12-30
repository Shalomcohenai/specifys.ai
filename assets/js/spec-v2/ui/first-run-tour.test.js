import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOUR_STORAGE_KEY,
  hasCompletedTour,
  markTourCompleted,
  shouldAutoStartTour,
  createFirstRunTour,
  computeSpotlightRect,
  spotlightContainsTarget,
  computeCardPosition,
  computeTourFocusRect,
  computeTourScrollDelta,
  rectsOverlapWithGap,
  TOUR_SPOTLIGHT_PAD,
  TOUR_VIEWPORT_PAD
} from './first-run-tour.js';

function memoryStorage(seed = {}) {
  const store = { ...seed };
  return {
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
    },
    setItem(k, v) {
      store[k] = String(v);
    },
    removeItem(k) {
      delete store[k];
    },
    _store: store
  };
}

/** @param {Partial<DOMRect>} r */
function rect(r) {
  const top = r.top ?? 0;
  const left = r.left ?? 0;
  const width = r.width ?? 100;
  const height = r.height ?? 40;
  return {
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height
  };
}

test('shouldAutoStartTour only for preview and incomplete browsers', () => {
  const fresh = memoryStorage();
  assert.equal(shouldAutoStartTour({ mode: 'preview', storage: fresh }), true);
  assert.equal(shouldAutoStartTour({ mode: 'share', storage: fresh }), false);
  assert.equal(shouldAutoStartTour({ mode: 'example', storage: fresh }), false);
  assert.equal(shouldAutoStartTour({ mode: 'saved', storage: fresh }), false);

  markTourCompleted(fresh);
  assert.equal(hasCompletedTour(fresh), true);
  assert.equal(shouldAutoStartTour({ mode: 'preview', storage: fresh }), false);
  assert.equal(fresh.getItem(TOUR_STORAGE_KEY), '1');
});

test('createFirstRunTour open works even after completed; start respects mode', () => {
  const storage = memoryStorage({ [TOUR_STORAGE_KEY]: '1' });
  const tour = createFirstRunTour({
    storage,
    document: null,
    root: null,
    steps: []
  });
  tour.open();
  assert.equal(tour.isActive(), false);
  tour.start({ mode: 'preview' });
  assert.equal(tour.isActive(), false);
});

test('computeSpotlightRect expands target by pad on all sides', () => {
  const target = rect({ top: 100, left: 200, width: 120, height: 36 });
  const hole = computeSpotlightRect(target, 8);
  assert.equal(hole.top, 92);
  assert.equal(hole.left, 192);
  assert.equal(hole.width, 136);
  assert.equal(hole.height, 52);
  assert.equal(spotlightContainsTarget(hole, target), true);
});

test('spotlightContainsTarget fails when hole is too small', () => {
  const target = rect({ top: 50, left: 80, width: 200, height: 44 });
  const hole = computeSpotlightRect(target, 0);
  assert.equal(spotlightContainsTarget(hole, target), true);
  const shifted = { ...hole, left: hole.left + 20 };
  assert.equal(spotlightContainsTarget(shifted, target), false);
});

test('computeCardPosition keeps card in viewport and off the target (desktop)', () => {
  const target = rect({ top: 120, left: 880, width: 320, height: 40 });
  const cardW = 352;
  const cardH = 200;
  const vw = 1440;
  const vh = 900;
  const { top, left } = computeCardPosition({
    targetRect: target,
    cardWidth: cardW,
    cardHeight: cardH,
    viewportWidth: vw,
    viewportHeight: vh
  });
  const card = rect({ top, left, width: cardW, height: cardH });
  assert.ok(left >= TOUR_VIEWPORT_PAD - 0.5);
  assert.ok(top >= TOUR_VIEWPORT_PAD - 0.5);
  assert.ok(card.right <= vw - TOUR_VIEWPORT_PAD + 0.5);
  assert.ok(card.bottom <= vh - TOUR_VIEWPORT_PAD + 0.5);
  assert.equal(rectsOverlapWithGap(card, target, 4), false);
  assert.ok(top >= target.bottom || card.bottom <= target.top);
});

test('computeCardPosition prefers below when space allows', () => {
  const target = rect({ top: 200, left: 400, width: 200, height: 36 });
  const { top } = computeCardPosition({
    targetRect: target,
    cardWidth: 300,
    cardHeight: 160,
    viewportWidth: 1440,
    viewportHeight: 900
  });
  assert.ok(top >= target.bottom);
});

test('computeCardPosition narrow layout uses viewport padding for horizontal inset', () => {
  const target = rect({ top: 400, left: 40, width: 310, height: 40 });
  const { left } = computeCardPosition({
    targetRect: target,
    cardWidth: 366,
    cardHeight: 180,
    viewportWidth: 390,
    viewportHeight: 844,
    narrow: true
  });
  assert.equal(left, TOUR_VIEWPORT_PAD);
});

test('mocked getBoundingClientRect: spotlight style contains target', () => {
  const targetBox = rect({ top: 88, left: 640, width: 280, height: 42 });
  const hole = computeSpotlightRect(targetBox, TOUR_SPOTLIGHT_PAD);
  const spotlightDom = rect({
    top: hole.top,
    left: hole.left,
    width: hole.width,
    height: hole.height
  });
  assert.equal(spotlightContainsTarget(spotlightDom, targetBox), true);
});

test('tall mockup focus keeps the top part that fits beside the card', () => {
  const target = rect({ top: 180, left: 520, width: 390, height: 820 });
  const focus = computeTourFocusRect(target, { cardHeight: 200, viewportHeight: 900 });
  assert.equal(focus.top, 180);
  assert.ok(focus.height < target.height);
  assert.ok(focus.bottom <= 900);
  const delta = computeTourScrollDelta(target, { cardHeight: 200, viewportHeight: 900 });
  assert.equal(delta, 180 - TOUR_VIEWPORT_PAD);
});