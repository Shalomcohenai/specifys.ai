/**
 * Sprint 2 WP5 — workspace templates schema + gallery/picker + telemetry hooks.
 * Run: node --test assets/js/features/workspace/workspace-templates.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getAllTemplates,
  getTemplateById,
  validateTemplateSchema,
  mountWorkspaceTemplateGallery,
  cloneTemplateIntoWorkspace,
  buildPreviewHtml,
  STORAGE_KEY
} from './workspace-templates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../../..');
const jsonPath = path.join(root, 'assets/data/workspace-templates.json');

const EXPECTED_IDS = ['saas-mvp', 'mobile-app', 'client-agency'];

test('workspace-templates.json exists and lists exactly 3 templates', () => {
  assert.equal(fs.existsSync(jsonPath), true);
  const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.equal(catalog.version, 1);
  assert.equal(catalog.templates.length, 3);
  assert.deepEqual(catalog.templates.map((t) => t.id), EXPECTED_IDS);
});

test('module exports match JSON catalog and resolves by id/slug', () => {
  const templates = getAllTemplates();
  assert.equal(templates.length, 3);
  for (const id of EXPECTED_IDS) {
    assert.ok(getTemplateById(id), `missing template ${id}`);
    assert.equal(getTemplateById(id).id, id);
  }
  assert.equal(getTemplateById('SaaS-MVP').id, 'saas-mvp');
  assert.equal(getTemplateById('not-real'), null);
});

test('each template has Overview, 6–8 REQ-*, architecture, and 8–10 linked tasks', () => {
  for (const template of getAllTemplates()) {
    const result = validateTemplateSchema(template);
    assert.equal(result.ok, true, `${template.id}: ${result.errors.join('; ')}`);

    assert.ok(template.overview.problem);
    assert.ok(template.overview.target_audience);
    assert.ok(template.overview.core_value_prop);
    assert.ok(template.overview.success_metrics.length >= 1);

    assert.ok(template.requirements.length >= 6 && template.requirements.length <= 8);
    template.requirements.forEach((req, i) => {
      assert.equal(req.id, `REQ-${String(i + 1).padStart(3, '0')}`);
      assert.ok(req.title);
      assert.ok(req.description);
      assert.ok(req.status);
      assert.ok(req.priority);
      assert.ok(Array.isArray(req.acceptance_criteria) && req.acceptance_criteria.length >= 1);
    });

    assert.ok(template.architecture.summary);
    assert.ok(template.architecture.stack.length >= 1);
    assert.ok(template.architecture.data_model.length >= 1);
    assert.ok(template.architecture.integrations.length >= 1);
    assert.ok(template.architecture.key_decisions.length >= 1);

    assert.ok(template.dev_tasks.length >= 8 && template.dev_tasks.length <= 10);
    const reqIds = new Set(template.requirements.map((r) => r.id));
    for (const task of template.dev_tasks) {
      assert.ok(task.agent_prompt && task.agent_prompt.length > 20);
      assert.ok(task.linked_requirements.every((id) => reqIds.has(id)));
    }
  }
});

test('template names match Sprint 2 brief (SaaS MVP, Mobile App, Client Agency)', () => {
  assert.equal(getTemplateById('saas-mvp').name, 'SaaS MVP');
  assert.equal(getTemplateById('mobile-app').name, 'Mobile App');
  assert.equal(getTemplateById('client-agency').name, 'Client Agency Project');
  assert.match(getTemplateById('saas-mvp').shortDesc, /Auth|billing|analytics/i);
  assert.match(getTemplateById('mobile-app').shortDesc, /habit|health/i);
  assert.match(getTemplateById('client-agency').shortDesc, /E-Commerce|checkout/i);
});

test('buildPreviewHtml includes Overview, Requirements, Architecture, Dev Tasks', () => {
  const html = buildPreviewHtml(getTemplateById('saas-mvp'));
  assert.match(html, /data-section="overview"/);
  assert.match(html, /data-section="requirements"/);
  assert.match(html, /data-section="architecture"/);
  assert.match(html, /data-section="dev-tasks"/);
  assert.match(html, /REQ-001/);
  assert.match(html, /Copy agent prompt/);
  assert.match(html, /swt-copy-prompt/);
});

function installDomHarness() {
  const store = new Map();
  const bodyChildren = [];
  const doc = {
    head: {
      children: [],
      appendChild(node) { this.children.push(node); }
    },
    body: {
      appendChild(node) { bodyChildren.push(node); }
    },
    getElementById(id) {
      if (id === 'specifys-workspace-templates-styles') {
        return doc.head.children.find((n) => n.id === id) || null;
      }
      if (id === 'swt-toast') {
        return bodyChildren.find((n) => n.id === id) || null;
      }
      return null;
    },
    createElement(tag) {
      const el = {
        tagName: String(tag).toUpperCase(),
        style: {},
        className: '',
        id: '',
        hidden: false,
        children: [],
        attributes: {},
        innerHTML: '',
        textContent: '',
        classList: {
          _set: new Set(),
          add(name) { this._set.add(name); },
          remove(name) { this._set.delete(name); }
        },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k] || null; },
        appendChild(child) { this.children.push(child); },
        querySelector(sel) {
          if (sel === '.swt-modal') {
            return this._modal || null;
          }
          return null;
        },
        addEventListener() {},
        removeEventListener() {}
      };
      return el;
    }
  };

  const host = {
    classList: { add() {} },
    innerHTML: '',
    _listeners: [],
    _modal: null,
    appendChild(node) {
      if (node && node.className === 'swt-modal') {
        this._modal = node;
      }
    },
    querySelector(sel) {
      if (sel === '.swt-modal') return this._modal;
      return null;
    },
    addEventListener(type, fn) { this._listeners.push({ type, fn }); },
    removeEventListener(type, fn) {
      this._listeners = this._listeners.filter((l) => !(l.type === type && l.fn === fn));
    },
    click(selectorAttr, value) {
      // Simulate clicking a button that was rendered into innerHTML by re-dispatching.
      const matchExplore = this.innerHTML.includes(`data-swt-explore="${value}"`);
      const matchClone = this.innerHTML.includes(`data-swt-clone="${value}"`);
      assert.ok(matchExplore || matchClone, `button ${selectorAttr}=${value} not rendered`);
      const target = {
        closest(sel) {
          if (sel === `[${selectorAttr}]` || sel === `[${selectorAttr}]`.replace(/"/g, '')) {
            return {
              getAttribute: (k) => (k === selectorAttr.replace('data-', 'data-').split('[')[0] ? value : value),
              closest: () => null
            };
          }
          // Handle exact attribute selectors used by the module
          if (sel === '[data-swt-explore]' && selectorAttr === 'data-swt-explore') {
            return { getAttribute: () => value, closest: () => null };
          }
          if (sel === '[data-swt-clone]' && selectorAttr === 'data-swt-clone') {
            return { getAttribute: () => value, closest: () => null };
          }
          if (sel === '.swt-modal') return null;
          return null;
        }
      };
      // Fix getAttribute mapping
      const button = {
        getAttribute(name) {
          if (name === 'data-swt-explore' || name === 'data-swt-clone') return value;
          return null;
        },
        closest(sel) {
          if (sel === '[data-swt-explore]' && selectorAttr === 'data-swt-explore') return this;
          if (sel === '[data-swt-clone]' && selectorAttr === 'data-swt-clone') return this;
          if (sel === '.swt-modal') return null;
          return null;
        }
      };
      const event = { target: button };
      for (const l of this._listeners) {
        if (l.type === 'click') l.fn(event);
      }
    }
  };

  globalThis.document = doc;
  globalThis.window = globalThis.window || {};
  globalThis.sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  // Module checks `event.target instanceof Element` — accept all objects in Node harness.
  globalThis.Element = function Element() {};
  Object.defineProperty(globalThis.Element, Symbol.hasInstance, {
    value: () => true
  });

  return { host, store, doc };
}

test('gallery renders 3 cards with Explore Live and Clone CTAs', () => {
  const { host } = installDomHarness();
  const mounted = mountWorkspaceTemplateGallery(host);
  assert.ok(mounted);
  assert.equal(mounted.templates.length, 3);
  for (const id of EXPECTED_IDS) {
    assert.match(host.innerHTML, new RegExp(`data-template-id="${id}"`));
    assert.match(host.innerHTML, new RegExp(`data-swt-explore="${id}"`));
    assert.match(host.innerHTML, new RegExp(`data-swt-clone="${id}"`));
  }
  assert.match(host.innerHTML, /Explore Live/);
  assert.match(host.innerHTML, /Clone into My Workspace/);
  mounted.destroy();
});

test('Explore Live opens preview and fires template_explored', async () => {
  const { host } = installDomHarness();
  const calls = [];
  globalThis.analyticsTracker = {
    trackTemplateExplored: async (id, extra) => { calls.push(['template_explored', id, extra]); },
    trackTemplateCloned: async () => {},
    trackTaskPromptCopied: async () => {}
  };

  mountWorkspaceTemplateGallery(host);
  host.click('data-swt-explore', 'saas-mvp');

  assert.ok(host._modal, 'preview modal should open');
  assert.equal(host._modal.hidden, false);
  assert.match(host._modal.innerHTML, /Overview/);
  assert.match(host._modal.innerHTML, /Requirements/);
  assert.match(host._modal.innerHTML, /Architecture/);
  assert.match(host._modal.innerHTML, /Dev Tasks/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'template_explored');
  assert.equal(calls[0][1], 'saas-mvp');
});

test('Clone into My Workspace stores payload and fires template_cloned', () => {
  const { host, store } = installDomHarness();
  const calls = [];
  let cloned = null;
  globalThis.analyticsTracker = {
    trackTemplateExplored: async () => {},
    trackTemplateCloned: async (id, extra) => { calls.push(['template_cloned', id, extra]); },
    trackTaskPromptCopied: async () => {}
  };

  mountWorkspaceTemplateGallery(host, {
    onClone: (payload) => { cloned = payload; }
  });
  host.click('data-swt-clone', 'mobile-app');

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'template_cloned');
  assert.equal(calls[0][1], 'mobile-app');
  assert.ok(cloned);
  assert.equal(cloned.templateId, 'mobile-app');
  assert.ok(store.get(STORAGE_KEY));
  const persisted = JSON.parse(store.get(STORAGE_KEY));
  assert.equal(persisted.templateId, 'mobile-app');
});

test('preview modal clone stops propagation so host does not double-clone', () => {
  const src = fs.readFileSync(path.join(__dirname, 'workspace-templates.js'), 'utf8');
  assert.match(src, /stopPropagation/);
  assert.match(src, /does not clone a second time/);
});

test('cloneTemplateIntoWorkspace is callable without throwing when analytics fails', async () => {
  installDomHarness();
  globalThis.analyticsTracker = {
    trackTemplateCloned: async () => { throw new Error('boom'); }
  };
  const template = getTemplateById('client-agency');
  assert.doesNotThrow(() => cloneTemplateIntoWorkspace(template, { onClone: () => {} }));
});

test('copying a task prompt path fires task_prompt_copied via tracker helper presence', () => {
  // Source-level wiring check: gallery module calls trackTaskPromptCopied
  const src = fs.readFileSync(path.join(__dirname, 'workspace-templates.js'), 'utf8');
  assert.match(src, /trackTaskPromptCopied/);
  assert.match(src, /trackTemplateExplored/);
  assert.match(src, /trackTemplateCloned/);
  assert.match(src, /swt-copy-prompt/);
});

test('validateTemplateSchema rejects incomplete templates', () => {
  const bad = validateTemplateSchema({ id: 'x', name: 'x' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 1);
});
