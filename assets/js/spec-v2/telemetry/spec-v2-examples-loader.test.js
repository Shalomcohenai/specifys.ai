/**
 * Spec 2.0 examples loader + integrity validator tests.
 * Run: node --test assets/js/spec-v2/telemetry/spec-v2-examples-loader.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listSpecV2Examples,
  getSpecV2Example,
  validateSpecV2Example,
  getSpecV2ExamplesCatalog
} from './spec-v2-examples-loader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../../..');
const jsonPath = path.join(root, 'assets/data/spec-v2-examples.json');

const BASE_IDS = ['saas-crm', 'habit-tracker-mobile', 'ai-support-agent'];
const SPRINT10_IDS = ['loyalcart', 'glowdesk', 'mathtrack', 'clientsprint'];
const EXPECTED_IDS = [...BASE_IDS, ...SPRINT10_IDS];

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('spec-v2-examples.json exists with exactly 3 base examples', () => {
  assert.equal(fs.existsSync(jsonPath), true);
  const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.equal(catalog.schemaVersion, '2.0');
  assert.equal(catalog.examples.length, 3);
  assert.deepEqual(
    catalog.examples.map((ex) => ex.id),
    BASE_IDS
  );
});

test('listSpecV2Examples merges base + Sprint 10 gallery ids', () => {
  const list = listSpecV2Examples();
  assert.equal(list.length, 7);
  assert.deepEqual(
    list.map((ex) => ex.id),
    EXPECTED_IDS
  );
});

test('getSpecV2Example resolves each id (case-insensitive) and misses unknown', () => {
  for (const id of EXPECTED_IDS) {
    const ex = getSpecV2Example(id);
    assert.ok(ex, `missing ${id}`);
    assert.equal(ex.id, id);
    assert.equal(ex.schemaVersion, '2.0');
    assert.equal(ex.defaultView, 'brief_map');
  }
  assert.equal(getSpecV2Example('SAAS-CRM').id, 'saas-crm');
  assert.equal(getSpecV2Example('LOYALCART').id, 'loyalcart');
  assert.equal(getSpecV2Example('not-real'), null);
  assert.equal(getSpecV2Example(''), null);
});

test('all examples include goToMarket with distinct pillars and tactics', () => {
  const withGtm = listSpecV2Examples().filter((ex) => ex.goToMarket != null);
  assert.equal(withGtm.length, 7);
  for (const ex of withGtm) {
    assert.ok(ex.goToMarket.positioning);
    assert.ok(Array.isArray(ex.goToMarket.acquisitionChannels));
    assert.ok(Array.isArray(ex.goToMarket.seoGeoKeywordThemes));
    assert.ok(Array.isArray(ex.goToMarket.contentPillars));
    assert.ok(Array.isArray(ex.goToMarket.launchChecklist));
    const queries = new Set(ex.goToMarket.seoGeoKeywordThemes.map((q) => String(q).toLowerCase()));
    for (const pillar of ex.goToMarket.contentPillars) {
      assert.equal(queries.has(String(pillar).toLowerCase()), false);
    }
    for (const step of ex.goToMarket.launchChecklist) {
      assert.ok(Array.isArray(step.tactics) && step.tactics.length > 0);
    }
  }
});

test('all catalog examples pass full Spec 2.0 structure + cross-link validation', () => {
  for (const ex of listSpecV2Examples()) {
    const result = validateSpecV2Example(ex);
    assert.equal(result.ok, true, `${ex.id}: ${result.errors.join('; ')}`);

    assert.ok(ex.brief.problem);
    assert.ok(ex.brief.targetUsers);
    assert.ok(ex.brief.valueProposition);
    assert.ok(ex.brief.coreGoals.length >= 1);
    assert.ok(ex.brief.nonGoals.length >= 1);
    assert.ok(ex.brief.successMetrics.length >= 1);

    assert.ok(ex.requirements.length >= 1);
    assert.ok(ex.screens.length >= 1);
    assert.ok(ex.architecture.nodes.length >= 1);
    assert.ok(ex.architecture.edges.length >= 1);
    assert.ok(ex.architecture.dataModels.length >= 1);
    assert.ok(ex.apiContract.endpoints.length >= 1);
    assert.ok(ex.tasks.length >= 1);

    for (const screen of ex.screens) {
      assert.ok(screen.wireframe);
      assert.ok(screen.wireframe.layout);
      assert.ok(screen.wireframe.components.length >= 1);
      assert.ok(screen.wireframe.states.includes('default'));
      assert.ok(screen.wireframe.states.includes('loading'));
      assert.ok(screen.wireframe.states.includes('empty'));
      assert.ok(screen.wireframe.states.includes('error'));
    }
  }
});

test('zero RelayDesk leakage across catalog JSON and loaded examples', () => {
  const raw = fs.readFileSync(jsonPath, 'utf8');
  assert.equal(/relaydesk/i.test(raw), false);

  for (const ex of listSpecV2Examples()) {
    const blob = JSON.stringify(ex);
    assert.equal(/relaydesk/i.test(blob), false, `${ex.id} leaked relaydesk`);
    for (const ep of ex.apiContract.endpoints) {
      assert.equal(/relaydesk/i.test(ep.path), false);
      assert.match(ep.path, /^\//);
    }
  }
});

test('API paths are domain-specific per example (no cross-product basePath collision)', () => {
  const saas = getSpecV2Example('saas-crm');
  const habit = getSpecV2Example('habit-tracker-mobile');
  const agent = getSpecV2Example('ai-support-agent');
  assert.match(saas.apiContract.basePath, /pipeflow/i);
  assert.match(habit.apiContract.basePath, /streakly/i);
  assert.match(agent.apiContract.basePath, /aether/i);
  assert.notEqual(saas.apiContract.basePath, habit.apiContract.basePath);
  assert.notEqual(habit.apiContract.basePath, agent.apiContract.basePath);
});

test('catalog snapshot is deeply immutable', () => {
  const catalog = getSpecV2ExamplesCatalog();
  assert.ok(Object.isFrozen(catalog));
  assert.ok(Object.isFrozen(catalog.examples));
  assert.ok(Object.isFrozen(catalog.examples[0]));
  assert.throws(() => {
    catalog.examples.push({ id: 'hacked' });
  });
  assert.throws(() => {
    catalog.examples[0].title = 'mutated';
  });
});

test('negative: broken REQ link on screen fails validation', () => {
  const broken = deepClone(getSpecV2Example('saas-crm'));
  broken.screens[0].requirementIds.push('REQ-999');
  const result = validateSpecV2Example(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /REQ-999/.test(e)));
});

test('negative: broken SCR link in userFlowNextIds fails validation', () => {
  const broken = deepClone(getSpecV2Example('habit-tracker-mobile'));
  broken.screens[0].userFlowNextIds.push('SCR-999');
  const result = validateSpecV2Example(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /SCR-999/.test(e)));
});

test('negative: broken architecture edge node fails validation', () => {
  const broken = deepClone(getSpecV2Example('ai-support-agent'));
  broken.architecture.edges.push({
    from: 'node-missing',
    to: broken.architecture.nodes[0].id,
    protocol: 'HTTPS',
    label: 'bad edge'
  });
  const result = validateSpecV2Example(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /node-missing/.test(e)));
});

test('negative: broken API / task cross-links fail validation', () => {
  const brokenApi = deepClone(getSpecV2Example('saas-crm'));
  brokenApi.apiContract.endpoints[0].requirementIds.push('REQ-404');
  const apiResult = validateSpecV2Example(brokenApi);
  assert.equal(apiResult.ok, false);
  assert.ok(apiResult.errors.some((e) => /REQ-404/.test(e)));

  const brokenTask = deepClone(getSpecV2Example('saas-crm'));
  brokenTask.tasks[0].apiIds.push('API-404');
  brokenTask.tasks[0].screenIds.push('SCR-404');
  const taskResult = validateSpecV2Example(brokenTask);
  assert.equal(taskResult.ok, false);
  assert.ok(taskResult.errors.some((e) => /API-404/.test(e)));
  assert.ok(taskResult.errors.some((e) => /SCR-404/.test(e)));
});

test('negative: wireframe component with missing REQ fails validation', () => {
  const broken = deepClone(getSpecV2Example('saas-crm'));
  broken.screens[0].wireframe.components[0].requirementIds = ['REQ-888'];
  const result = validateSpecV2Example(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /REQ-888/.test(e) && /wireframe/.test(e)));
});

test('negative: leaked relaydesk string is rejected', () => {
  const leaked = deepClone(getSpecV2Example('ai-support-agent'));
  leaked.tagline = 'Built like RelayDesk but cleaner';
  const result = validateSpecV2Example(leaked);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /relaydesk/i.test(e)));

  const leakedPath = deepClone(getSpecV2Example('saas-crm'));
  leakedPath.apiContract.endpoints[0].path = '/relaydesk/tickets';
  const pathResult = validateSpecV2Example(leakedPath);
  assert.equal(pathResult.ok, false);
  assert.ok(pathResult.errors.some((e) => /relaydesk/i.test(e)));
});

test('negative: wrong schemaVersion / defaultView fails', () => {
  const broken = deepClone(getSpecV2Example('saas-crm'));
  broken.schemaVersion = '1.0';
  broken.defaultView = 'overview';
  const result = validateSpecV2Example(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /schemaVersion/.test(e)));
  assert.ok(result.errors.some((e) => /defaultView/.test(e)));
});

test('exposes SpecifysSpecV2Examples on globalThis', () => {
  assert.ok(globalThis.SpecifysSpecV2Examples);
  assert.equal(typeof globalThis.SpecifysSpecV2Examples.validateSpecV2Example, 'function');
  assert.equal(globalThis.SpecifysSpecV2Examples.listSpecV2Examples().length, 7);
});
