/**
 * Run: node --test assets/js/pages/admin-journey-render.test.js
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRate,
  formatCount,
  escapeText,
  methodologyHe,
  STEP_LABELS_HE,
  GOAL_LABELS_HE
} from './admin-journey-render.js';

describe('admin-journey-render helpers', () => {
  test('formatRate caps at 100 and handles null', () => {
    assert.equal(formatRate(null), '—');
    assert.equal(formatRate(50), '50%');
    assert.equal(formatRate(55.6), '55.6%');
    assert.equal(formatRate(150), '100%');
  });

  test('formatCount and escapeText', () => {
    assert.equal(formatCount(0), '0');
    assert.equal(formatCount(12), '12');
    assert.equal(escapeText('<b>"x"&'), '&lt;b&gt;&quot;x&quot;&amp;');
  });

  test('Hebrew labels cover main path and goals', () => {
    assert.equal(STEP_LABELS_HE.visit, 'ביקור');
    assert.equal(STEP_LABELS_HE.payment_completed, 'תשלום');
    assert.equal(GOAL_LABELS_HE.visitors, 'מבקרים');
    assert.match(methodologyHe(), /קבוצה/);
    assert.match(methodologyHe(), /לא-מקושר/);
  });
});
