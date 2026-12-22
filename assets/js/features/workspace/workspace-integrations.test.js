/**
 * Wave 2 — Execution Bridge + template clone helpers (unit).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  mapTemplateStatus,
  mapTemplatePriority,
  templateToLivingState,
  templateToOverview,
  seedLivingWorkspaceFromTemplate
} from './template-clone.js';
import { getTemplateById } from './workspace-templates.js';
import { loadWorkspaceState, storageKeyForSpec } from '../spec-viewer/modules/workspace/WorkspaceState.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('template status/priority maps align with living Hub enums', () => {
  assert.equal(mapTemplateStatus('ready'), 'Approved');
  assert.equal(mapTemplateStatus('draft'), 'Draft');
  assert.equal(mapTemplatePriority('P0'), 'Critical');
  assert.equal(mapTemplatePriority('P1'), 'High');
  assert.equal(mapTemplatePriority('P2'), 'Medium');
});

test('templateToLivingState produces REQ/TASK boards for SaaS MVP', () => {
  const template = getTemplateById('saas-mvp');
  const living = templateToLivingState(template);
  assert.ok(living.requirements.length >= 6);
  assert.ok(living.tasks.length >= 8);
  assert.equal(living.requirements[0].id, 'REQ-001');
  assert.equal(living.tasks[0].id, 'TASK-001');
  assert.ok(Array.isArray(living.tasks[0].requirementIds));
});

test('templateToOverview carries problem + value for Firestore create', () => {
  const template = getTemplateById('mobile-app');
  const overview = templateToOverview(template);
  assert.ok(overview.ideaSummary);
  assert.ok(overview.valueProposition);
  assert.equal(overview.templateId, 'mobile-app');
});

test('seedLivingWorkspaceFromTemplate persists localStorage board', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
  const template = getTemplateById('client-agency');
  const state = seedLivingWorkspaceFromTemplate('spec-clone-1', template, storage);
  assert.ok(state.requirements.length);
  assert.ok(state.tasks.length);
  assert.equal(map.has(storageKeyForSpec('spec-clone-1')), true);
  const loaded = loadWorkspaceState(storage, 'spec-clone-1');
  assert.equal(loaded.requirements[0].id, 'REQ-001');
  assert.equal(loaded.meta.clonedFromTemplate, 'client-agency');
});

test('WorkspaceHub no longer ships soft placeholder hook behaviors', () => {
  const hub = fs.readFileSync(
    path.join(__dirname, '../spec-viewer/modules/workspace/WorkspaceHub.js'),
    'utf8'
  );
  assert.doesNotMatch(hub, /Export Agent Pack hook ready/);
  assert.doesNotMatch(hub, /Default soft behaviors until Workspace Architecture/);
  assert.match(hub, /trackWorkspaceTabViewed/);
  assert.match(hub, /trackRequirementEdited/);
  assert.match(hub, /trackInlineAiRefineApplied/);
  assert.match(hub, /trackImpactPreviewViewed/);
  assert.match(hub, /trackVersionRestored/);
  assert.match(hub, /trackTaskChecked/);
  assert.match(hub, /trackTaskPromptCopied/);
  assert.match(hub, /applyChatActionResult/);
});

test('workspace-integrations wires agent-pack + share modals to header events', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../spec-viewer/modules/workspace/workspace-integrations.js'),
    'utf8'
  );
  assert.match(src, /createAgentPackModal/);
  assert.match(src, /createShareModal/);
  assert.match(src, /workspace:export-agent-pack|EXPORT_EVENT/);
  assert.match(src, /workspace:share-link|SHARE_EVENT/);
  assert.match(src, /trackAgentPackExported/);
  assert.match(src, /trackShareLinkCreated/);
  assert.match(src, /getMergedWorkspaceSpec/);
});

test('chat Apply to Spec wiring is present in spec-viewer-chat', () => {
  const chat = fs.readFileSync(
    path.join(__dirname, '../spec-viewer/spec-viewer-chat.js'),
    'utf8'
  );
  assert.match(chat, /suggestedActions/);
  assert.match(chat, /apply-chat-action/);
  assert.match(chat, /trackChatApplyToSpecClicked/);
  assert.match(chat, /Apply to Spec/);
  assert.match(chat, /applyChatActionResult/);
});
