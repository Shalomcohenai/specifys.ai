/**
 * Sprint 3 Wave 1 — Control Plane templates loader tests.
 * Run: node --test assets/js/workspace-v2/telemetry/templates-loader.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONTROL_PLANE_LIFECYCLE_STATES,
  listControlPlaneTemplates,
  getControlPlaneTemplate,
  cloneTemplateToWorkspaceState,
  validateControlPlaneTemplate,
  getTemplateCursorRules
} from './templates-loader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../../..');
const jsonPath = path.join(root, 'assets/data/workspace-v2-templates.json');

const EXPECTED_IDS = ['saas-mvp', 'mobile-app', 'ai-agent-tool'];

test('workspace-v2-templates.json lists exactly 3 control-plane starters', () => {
  assert.equal(fs.existsSync(jsonPath), true);
  const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.equal(catalog.version, 1);
  assert.equal(catalog.templates.length, 3);
  assert.deepEqual(
    catalog.templates.map((t) => t.id),
    EXPECTED_IDS
  );
});

test('listControlPlaneTemplates / getControlPlaneTemplate resolve all 3 ids', () => {
  const templates = listControlPlaneTemplates();
  assert.equal(templates.length, 3);
  for (const id of EXPECTED_IDS) {
    const tpl = getControlPlaneTemplate(id);
    assert.ok(tpl, `missing template ${id}`);
    assert.equal(tpl.id, id);
  }
  assert.equal(getControlPlaneTemplate('SaaS-MVP').id, 'saas-mvp');
  assert.equal(getControlPlaneTemplate('not-real'), null);
  assert.equal(getControlPlaneTemplate(''), null);
});

test('each template passes schema validation with all 5 lifecycle states', () => {
  for (const template of listControlPlaneTemplates()) {
    const result = validateControlPlaneTemplate(template);
    assert.equal(
      result.ok,
      true,
      `${template.id}: ${result.errors.join('; ')}`
    );

    const states = new Set(template.requirements.map((r) => r.state));
    for (const state of CONTROL_PLANE_LIFECYCLE_STATES) {
      assert.ok(states.has(state), `${template.id} missing lifecycle state ${state}`);
    }
  }
});

test('REQ-### <-> TASK-### links are valid for all templates', () => {
  for (const template of listControlPlaneTemplates()) {
    const reqIds = new Set(template.requirements.map((r) => r.id));
    assert.ok(template.requirements.every((r) => /^REQ-\d{3}$/.test(r.id)));
    assert.ok(template.tasks.every((t) => /^TASK-\d{3}$/.test(t.id)));

    for (const task of template.tasks) {
      assert.ok(Array.isArray(task.reqIds) && task.reqIds.length >= 1);
      for (const rid of task.reqIds) {
        assert.ok(reqIds.has(rid), `${template.id} ${task.id} -> missing ${rid}`);
      }
      assert.ok(task.agentPrompt && task.agentPrompt.length > 20);
      assert.ok(['agent', 'human'].includes(task.assigneeType));
      assert.ok(task.ideSync && typeof task.ideSync === 'object');
      assert.ok(Array.isArray(task.reqIds));
    }
  }
});

test('each template has non-empty driftAlerts, pending proposedChange, and MDC cursor rules', () => {
  for (const template of listControlPlaneTemplates()) {
    assert.ok(template.driftAlerts.length >= 1, `${template.id} needs driftAlerts`);
    for (const drift of template.driftAlerts) {
      assert.match(drift.id, /^DRIFT-\d{3}$/);
      assert.ok(['low', 'medium', 'high'].includes(drift.severity));
      assert.ok(drift.reqId && drift.summary && drift.filePath && drift.suggestedFix);
      assert.ok(drift.detectedAt);
    }

    const prop = template.proposedChange;
    assert.ok(prop);
    assert.match(prop.id, /^PROP-\d{3}$/);
    assert.ok(['cursor', 'claude', 'codex'].includes(prop.sourceIde));
    assert.equal(prop.status, 'pending');
    assert.ok(prop.summary && prop.diffPreview && prop.reqId);

    const rules = template.cursorRulesPreview;
    assert.ok(rules.trimStart().startsWith('---'));
    assert.match(rules, /alwaysApply:\s*true/);
    assert.match(rules, /REQ-\d{3}/);
    assert.match(rules, /Specifys|MCP|control plane/i);

    assert.equal(getTemplateCursorRules(template.id), rules);
  }
});

test('cloneTemplateToWorkspaceState is immutable w.r.t. catalog + accepts overrides', () => {
  const before = getControlPlaneTemplate('saas-mvp');
  const originalTitle = before.requirements[0].title;

  const state = cloneTemplateToWorkspaceState('saas-mvp', {
    workspaceName: 'My LaunchPad Clone',
    project: { name: 'Custom LaunchPad' }
  });

  assert.equal(state.templateId, 'saas-mvp');
  assert.equal(state.workspaceName, 'My LaunchPad Clone');
  assert.equal(state.project.name, 'Custom LaunchPad');
  assert.equal(state.meta.controlPlaneReady, true);
  assert.ok(Array.isArray(state.requirements) && state.requirements.length >= 5);
  assert.ok(Array.isArray(state.tasks) && state.tasks.length >= 1);
  assert.ok(state.driftAlerts.length >= 1);
  assert.equal(state.proposedChange.status, 'pending');

  // Mutate clone — catalog must stay intact
  state.requirements[0].title = 'MUTATED';
  const after = getControlPlaneTemplate('saas-mvp');
  assert.equal(after.requirements[0].title, originalTitle);

  // list() returns defensive copies
  const listed = listControlPlaneTemplates();
  listed[0].name = 'MUTATED-NAME';
  assert.notEqual(getControlPlaneTemplate(listed[0].id).name, 'MUTATED-NAME');
});

test('unknown template ids throw TEMPLATE_NOT_FOUND', () => {
  assert.throws(
    () => cloneTemplateToWorkspaceState('does-not-exist'),
    (err) => err && err.code === 'TEMPLATE_NOT_FOUND'
  );
  assert.throws(
    () => getTemplateCursorRules('does-not-exist'),
    (err) => err && err.code === 'TEMPLATE_NOT_FOUND'
  );
});

test('validateControlPlaneTemplate rejects incomplete objects', () => {
  const bad = validateControlPlaneTemplate({ id: 'x', name: 'x' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 1);

  const missingState = getControlPlaneTemplate('saas-mvp');
  missingState.requirements = missingState.requirements.filter((r) => r.state !== 'draft');
  const result = validateControlPlaneTemplate(missingState);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /draft/.test(e)));
});

test('template names match Sprint 3 brief', () => {
  assert.equal(getControlPlaneTemplate('saas-mvp').name, 'SaaS MVP');
  assert.equal(getControlPlaneTemplate('mobile-app').name, 'Mobile App');
  assert.equal(getControlPlaneTemplate('ai-agent-tool').name, 'AI Agent Tool');
  assert.match(getControlPlaneTemplate('saas-mvp').shortDesc, /Auth|billing|analytics|tenant/i);
  assert.match(getControlPlaneTemplate('mobile-app').shortDesc, /habit|health/i);
  assert.match(getControlPlaneTemplate('ai-agent-tool').shortDesc, /MCP|code-review|agent/i);
});

test('globalThis.SpecifysControlPlaneTemplates mirrors the module API', () => {
  assert.ok(globalThis.SpecifysControlPlaneTemplates);
  assert.equal(typeof globalThis.SpecifysControlPlaneTemplates.listControlPlaneTemplates, 'function');
  assert.equal(globalThis.SpecifysControlPlaneTemplates.CONTROL_PLANE_LIFECYCLE_STATES.length, 5);
});
