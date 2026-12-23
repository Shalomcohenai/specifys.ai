import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { renderWireframeHtml, resolveWireframeState, WIREFRAME_STATES } from './wireframe-view.js';

test('wireframe state switcher supports default/loading/empty/error', () => {
  const screen = createDemoSpecV2().screens[0];
  for (const state of WIREFRAME_STATES) {
    const resolved = resolveWireframeState(screen, state);
    assert.equal(resolved.key, state);
    assert.ok(resolved.payload);
    const html = renderWireframeHtml(screen, state);
    assert.match(html, new RegExp(`data-state="${state}"`));
    assert.match(html, /s2-state-btn/);
  }
  const loading = renderWireframeHtml(screen, 'loading');
  assert.match(loading, /Loading /);
  const empty = renderWireframeHtml(screen, 'empty');
  assert.match(empty, /Nothing here yet|Empty/i);
  const error = renderWireframeHtml(screen, 'error');
  assert.match(error, /Could not load|Retry/i);
});

test('wireframe components expose clickable REQ chips and inspector', () => {
  const spec = createDemoSpecV2();
  const screen = spec.screens[0];
  const req = spec.requirements.find((r) => r.id === 'REQ-001');
  const html = renderWireframeHtml(screen, 'default', req, { screens: spec.screens });
  assert.match(html, /data-action="select-requirement"/);
  assert.match(html, /REQ-001/);
  assert.match(html, /Acceptance criteria/);
  assert.match(html, /s2-wf-visual/);
  assert.match(html, /wireframe-screen-switcher|SCR-001/);
  assert.match(html, /REQ-linked wireframe/);
  assert.doesNotMatch(html, /<script>/);
});

test('unknown state falls back to default', () => {
  const screen = createDemoSpecV2().screens[0];
  const resolved = resolveWireframeState(screen, 'nope');
  assert.equal(resolved.key, 'default');
});
