import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOUR_STORAGE_KEY,
  hasCompletedTour,
  markTourCompleted,
  shouldAutoStartTour,
  createFirstRunTour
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
  // No document → open is a no-op but APIs exist.
  tour.open();
  assert.equal(tour.isActive(), false);
  tour.start({ mode: 'preview' });
  assert.equal(tour.isActive(), false);
});
