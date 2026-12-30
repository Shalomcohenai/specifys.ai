/**
 * Every Browse example screen must ship realistic mockup rows or field examples.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { listSpecV2Examples } from '../telemetry/spec-v2-examples-loader.js';
import { listSprint10GalleryExamples } from './sprint10-gallery-examples.js';
import { getWorkspaceTemplateAsSpec } from './workspace-template-to-spec.js';
import { UNIFIED_TEMPLATE_IDS } from './handoff-map.js';
import { componentVisualKind } from './screen-mockups.js';

const SKIP_KINDS = new Set(['header', 'nav', 'button']);

/**
 * @param {object} component
 */
function componentHasContent(component) {
  const rows = Array.isArray(component?.sampleRows) ? component.sampleRows : [];
  if (rows.length >= 2) return true;
  if (String(component?.example || '').trim()) return true;
  return false;
}

/**
 * @param {object} screen
 */
function screenNeedsContent(screen) {
  const comps = screen?.wireframe?.components || [];
  return comps.some((c) => {
    const kind = componentVisualKind(c);
    if (SKIP_KINDS.has(kind)) return false;
    if (/filter-bar/i.test(String(c?.type || ''))) return false;
    return kind === 'rows' || kind === 'fields' || kind === 'block' || kind === 'metrics' || kind === 'message';
  });
}

/**
 * @param {object} example
 * @returns {string[]}
 */
function findEmptyScreens(example) {
  const gaps = [];
  for (const screen of example?.screens || []) {
    if (!screenNeedsContent(screen)) continue;
    const comps = (screen.wireframe?.components || []).filter((c) => {
      const kind = componentVisualKind(c);
      if (SKIP_KINDS.has(kind)) return false;
      if (/filter-bar/i.test(String(c?.type || ''))) return false;
      return true;
    });
    const ok = comps.some(componentHasContent);
    if (!ok) gaps.push(`${example.id}/${screen.id || screen.name}`);
  }
  return gaps;
}

test('every Spec Viewer example screen has sampleRows or filled fields', () => {
  /** @type {Map<string, object>} */
  const byId = new Map();

  for (const ex of listSpecV2Examples()) {
    if (ex?.id) byId.set(String(ex.id), ex);
  }
  for (const ex of listSprint10GalleryExamples()) {
    if (ex?.id) byId.set(String(ex.id), ex);
  }
  for (const id of ['saas-mvp', 'mobile-app', 'ai-agent-tool']) {
    const spec = getWorkspaceTemplateAsSpec(id);
    assert.ok(spec, `missing workspace template ${id}`);
    byId.set(id, { id, screens: spec.screens });
  }

  for (const id of UNIFIED_TEMPLATE_IDS) {
    assert.ok(byId.has(id), `Browse catalog missing example ${id}`);
  }

  const gaps = [];
  for (const id of UNIFIED_TEMPLATE_IDS) {
    gaps.push(...findEmptyScreens(byId.get(id)));
  }

  assert.deepEqual(gaps, [], `screens missing mockup content: ${gaps.join(', ')}`);
});

test('Pipeflow CRM workspace setup and pipeline board use the expected samples', () => {
  const crm = listSpecV2Examples().find((ex) => ex.id === 'saas-crm');
  assert.ok(crm);
  const setup = crm.screens.find((s) => s.id === 'SCR-001');
  const board = crm.screens.find((s) => s.id === 'SCR-002');
  const name = setup.wireframe.components.find((c) => c.id === 'cmp-ws-name');
  const invite = setup.wireframe.components.find((c) => c.id === 'cmp-ws-invite');
  const kanban = board.wireframe.components.find((c) => c.id === 'cmp-board-columns');
  assert.equal(name.example, 'Northwind Studio');
  assert.equal(invite.example, 'maya@northwind.example');
  assert.ok(kanban.sampleRows.length >= 2);
  assert.match(kanban.sampleRows[0][0], /Acme/);
  assert.match(kanban.sampleRows[0][2], /Negotiation|Qualified|Discovery/);
});
