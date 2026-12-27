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
  IDE_AGENTS,
  TEMPLATE_PREVIEWS,
  openProductHref,
  productHref
} from './homeDemoData.js';

const EXPECTED_COVERAGE = {
  'saas-crm': 86,
  'habit-tracker-mobile': 92,
  'ai-support-agent': 81,
  'saas-mvp': 89,
  'mobile-app': 84,
  'ai-agent-tool': 94
};

test('homepage featured templates are a subset of UNIFIED_TEMPLATE_META with matching titles', () => {
  assert.equal(HOME_TEMPLATES.length, 6);
  const metaById = new Map(UNIFIED_TEMPLATE_META.map((t) => [t.id, t]));
  for (const template of HOME_TEMPLATES) {
    const meta = metaById.get(template.id);
    assert.ok(meta, `${template.id} missing from UNIFIED_TEMPLATE_META`);
    assert.equal(template.title, meta.title);
  }
  assert.equal(new Set(HOME_TEMPLATES.map((t) => t.id)).size, HOME_TEMPLATES.length);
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

test('every template has unique rich preview panels and live product href', () => {
  const briefs = new Set();
  const drifts = new Set();
  const traces = new Set();

  for (const template of HOME_TEMPLATES) {
    const preview = TEMPLATE_PREVIEWS[template.id];
    assert.ok(preview, `missing preview for ${template.id}`);
    assert.equal(preview.coverage, EXPECTED_COVERAGE[template.id]);

    assert.equal(preview.brief.requirements.length, 4);
    assert.equal(preview.brief.acceptance.length, 3);
    assert.ok(preview.brief.targetUsers);
    assert.ok(preview.brief.coreOutcome);
    assert.ok(preview.brief.stack);
    assert.equal(preview.screens.length, 3);
    assert.equal(preview.traceability.length, 4);
    assert.ok(preview.drift.screen && preview.drift.req);
    assert.ok(preview.drift.codeSnippet && preview.drift.specSnippet);
    assert.ok(preview.ide.agentsMd && preview.ide.mcpJson && preview.ide.taskPrompt);

    briefs.add(preview.brief.summary);
    drifts.add(preview.drift.summary);
    traces.add(preview.traceability.map((r) => `${r.req}:${r.task}:${r.status}`).join('|'));

    const specHref = productHref(template, 'spec');
    const wsHref = productHref(template, 'workspace');
    assert.match(specHref, /\/pages\/spec-v2\.html\?demo=1&id=/);
    assert.match(wsHref, /\/pages\/workspace\.html\?demo=1&id=/);
    assert.match(openProductHref(template, 'brief'), /spec-v2\.html/);
    assert.match(openProductHref(template, 'ide'), /workspace\.html/);
  }

  assert.equal(briefs.size, 6);
  assert.equal(drifts.size, 6);
  assert.equal(traces.size, 6);
  assert.deepEqual(IDE_AGENTS, ['Cursor', 'Claude Code', 'Codex']);
});
