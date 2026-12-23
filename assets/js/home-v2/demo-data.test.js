/**
 * Run: node --test assets/js/home-v2/demo-data.test.js
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { UNIFIED_TEMPLATE_META } from '../spec-v2/ui/handoff-map.js';
import {
  CONTROL_PLANE_SAMPLE,
  DEMO_STAGES,
  HOME_TEMPLATES,
  TEMPLATE_PREVIEWS,
  openProductHref,
  productHref
} from './homeDemoData.js';

test('homepage templates match UNIFIED_TEMPLATE_META ids and titles', () => {
  assert.equal(HOME_TEMPLATES.length, 6);
  assert.deepEqual(
    HOME_TEMPLATES.map((t) => t.id),
    UNIFIED_TEMPLATE_META.map((t) => t.id)
  );
  assert.deepEqual(
    HOME_TEMPLATES.map((t) => t.title),
    UNIFIED_TEMPLATE_META.map((t) => t.title)
  );
});

test('homepage demo stages cover Spec and Workspace tabs', () => {
  assert.equal(DEMO_STAGES.length, 5);
  assert.deepEqual(
    DEMO_STAGES.map((s) => s.id),
    ['brief', 'screens', 'traceability', 'drift', 'ide']
  );
});

test('control plane sample uses Habitide DEMO DATA with coverage and drift', () => {
  assert.equal(CONTROL_PLANE_SAMPLE.projectTitle, 'Habitide');
  assert.equal(CONTROL_PLANE_SAMPLE.coverage, 86);
  assert.equal(CONTROL_PLANE_SAMPLE.lifecycle.length, 5);
  assert.match(CONTROL_PLANE_SAMPLE.drift.chip, /Drift detected/);
  assert.deepEqual(CONTROL_PLANE_SAMPLE.ideTargets, ['Cursor', 'Claude Code', 'Codex']);
});

test('every template has a preview and live product href', () => {
  for (const template of HOME_TEMPLATES) {
    assert.ok(TEMPLATE_PREVIEWS[template.id], `missing preview for ${template.id}`);
    const specHref = productHref(template, 'spec');
    const wsHref = productHref(template, 'workspace');
    assert.match(specHref, /\/pages\/spec-v2\.html\?demo=1&id=/);
    assert.match(wsHref, /\/pages\/workspace\.html\?demo=1&id=/);
    assert.match(openProductHref(template, 'brief'), /spec-v2\.html/);
    assert.match(openProductHref(template, 'ide'), /workspace\.html/);
  }
});
