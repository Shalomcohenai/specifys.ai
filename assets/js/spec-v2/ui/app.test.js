import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoSpecV2 } from './demo-data.js';
import { createSpecV2Api } from './spec-v2-api.js';
import { createSpecV2App, readBootOptions, TABS, whenDocumentReady } from './app.js';
import { renderBriefHtml } from './brief-view.js';
import { renderArchitectureHtml } from './architecture-view.js';

function createMemoryDom() {
  const listeners = [];

  function makeEl(tag = 'div') {
    const attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      children: [],
      style: {},
      classList: {
        _set: new Set(),
        add(name) { this._set.add(name); },
        remove(name) { this._set.delete(name); },
        toggle(name, on) {
          if (on) this._set.add(name);
          else this._set.delete(name);
        },
        contains(name) { return this._set.has(name); }
      },
      get className() {
        return [...this.classList._set].join(' ');
      },
      set className(value) {
        this.classList._set = new Set(String(value || '').split(/\s+/).filter(Boolean));
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      setAttribute(name, value) {
        attrs.set(name, String(value));
        if (name === 'class') this.className = value;
      },
      removeAttribute(name) {
        attrs.delete(name);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      contains() {
        return true;
      },
      focus() {},
      click() {},
      addEventListener() {},
      removeEventListener() {},
      closest(sel) {
        if (sel.startsWith('[data-action')) {
          if (attrs.has('data-action')) return this;
        }
        if (sel.includes('data-entity-id') && attrs.has('data-entity-id')) return this;
        return this;
      },
      querySelector(sel) {
        return query(this, sel);
      },
      querySelectorAll(sel) {
        return queryAll(this, sel);
      }
    };

    Object.defineProperty(el, 'innerHTML', {
      get() {
        return this._html || '';
      },
      set(value) {
        this._html = String(value);
        // Lightweight parse for data-role / data-action hooks used by tests
        this._nodes = [];
        const roleMatches = [...String(value).matchAll(/data-role="([^"]+)"/g)];
        for (const match of roleMatches) {
          const node = makeEl('div');
          node.setAttribute('data-role', match[1]);
          if (match[1] === 'toast') node.hidden = true;
          this._nodes.push(node);
        }
        const actionMatches = [...String(value).matchAll(/data-action="([^"]+)"[^>]*(?:data-tab="([^"]*)")?/g)];
        for (const match of actionMatches) {
          const node = makeEl('button');
          node.setAttribute('data-action', match[1]);
          if (match[2]) node.setAttribute('data-tab', match[2]);
          if (match[1] === 'set-tab') node.classList.add('s2-tab');
          this._nodes.push(node);
        }
        const entityMatches = [...String(value).matchAll(/data-entity-type="([^"]+)"[^>]*data-entity-id="([^"]+)"|data-entity-id="([^"]+)"[^>]*data-entity-type="([^"]+)"/g)];
        for (const match of entityMatches) {
          const node = makeEl('button');
          const type = match[1] || match[4];
          const id = match[2] || match[3];
          node.setAttribute('data-entity-type', type);
          node.setAttribute('data-entity-id', id);
          node.setAttribute('data-action', `select-${type}`);
          this._nodes.push(node);
        }
      }
    });

    Object.defineProperty(el, 'textContent', {
      get() { return this._text || ''; },
      set(v) { this._text = String(v); }
    });

    Object.defineProperty(el, 'value', {
      get() { return this._value || ''; },
      set(v) { this._value = String(v); }
    });

    return el;
  }

  function query(root, sel) {
    const nodes = root._nodes || [];
    if (sel.startsWith('[data-role="')) {
      const role = sel.slice('[data-role="'.length, -2);
      return nodes.find((n) => n.getAttribute('data-role') === role) || null;
    }
    if (sel === '[data-pan-root]') {
      return null;
    }
    if (sel.startsWith('[data-action="')) {
      const action = sel.slice('[data-action="'.length, -2);
      return nodes.find((n) => n.getAttribute('data-action') === action) || null;
    }
    return null;
  }

  function queryAll(root, sel) {
    const nodes = root._nodes || [];
    if (sel === '.s2-tab') return nodes.filter((n) => n.classList.contains('s2-tab'));
    if (sel === '[data-entity-type][data-entity-id]') {
      return nodes.filter((n) => n.getAttribute('data-entity-type') && n.getAttribute('data-entity-id'));
    }
    return [];
  }

  const root = makeEl('div');
  root.id = 'spec-v2-root';
  root.addEventListener = (type, fn) => listeners.push({ type, fn });
  root.removeEventListener = () => {};
  root.contains = () => true;

  return { root, listeners, makeEl };
}

test('readBootOptions parses legacy demo and tab', () => {
  const opts = readBootOptions(new URLSearchParams('specId=abc&legacy=1&tab=api'));
  assert.equal(opts.specId, 'abc');
  assert.equal(opts.legacyDemo, true);
  assert.equal(opts.tab, 'system');
  assert.ok(TABS.some((t) => t.id === 'wireframes'));
  assert.ok(TABS.some((t) => t.label === 'Overview & Goals'));
  assert.ok(TABS.some((t) => t.label === 'Ask AI'));
});

test('brief and architecture renderers cover Spec 2.0 opening surfaces', () => {
  const spec = createDemoSpecV2();
  const brief = renderBriefHtml(spec.brief);
  assert.match(brief, /Problem/);
  assert.match(brief, /Core Goals/);
  assert.match(brief, /Non-Goals/);
  assert.match(brief, /Target Users/);
  assert.match(brief, /Success Metrics/);
  const arch = renderArchitectureHtml(spec.architecture, spec.dataModels);
  assert.match(arch, /System graph/);
  assert.match(arch, /Pipeflow|Workspace|Deal/);
  assert.match(arch, /s2-arch-node/);
});

test('createSpecV2App boots with API fallback and legacy upgrade UI stays retired', async () => {
  const { root } = createMemoryDom();
  const api = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  const app = createSpecV2App(root, {
    api,
    params: new URLSearchParams('id=saas-crm&legacy=1&tab=overview&demo=1')
  });
  const result = await app.boot();
  assert.equal(result.source, 'demo');
  const preview = root.querySelector('[data-role="preview-slot"]');
  const main = root.querySelector('[data-role="main"]');
  assert.equal(preview?.innerHTML || '', '');
  assert.doesNotMatch(root.innerHTML, /Upgrade Legacy Spec/);
  assert.match(main.innerHTML, /Product Brief|s2-brief|Screen Map|s2-screen-map/);
});

test('whenDocumentReady runs immediately when document is already interactive', async () => {
  const order = [];
  const prev = globalThis.document;
  globalThis.document = { readyState: 'interactive', addEventListener() { throw new Error('should not wait'); } };
  try {
    await new Promise((resolve) => {
      whenDocumentReady(() => {
        order.push('ready');
        resolve();
      });
    });
  } finally {
    globalThis.document = prev;
  }
  assert.deepEqual(order, ['ready']);
});

test('whenDocumentReady waits for DOMContentLoaded while loading', async () => {
  const order = [];
  let listener = null;
  const prev = globalThis.document;
  globalThis.document = {
    readyState: 'loading',
    addEventListener(type, fn) {
      assert.equal(type, 'DOMContentLoaded');
      listener = fn;
    }
  };
  try {
    const done = new Promise((resolve) => {
      whenDocumentReady(() => {
        order.push('ready');
        resolve();
      });
    });
    assert.equal(order.length, 0);
    assert.equal(typeof listener, 'function');
    listener();
    await done;
  } finally {
    globalThis.document = prev;
  }
  assert.deepEqual(order, ['ready']);
});

test('boot surfaces a visible error instead of staying on Loading Spec 2.0', async () => {
  const { root } = createMemoryDom();
  root.innerHTML = '<p class="s2-boot-msg">Loading Spec 2.0…</p>';
  const api = {
    getSpec: async () => {
      throw new Error('boom-boot');
    },
    seedCache() {}
  };
  const app = createSpecV2App(root, {
    api,
    params: new URLSearchParams('id=x&demo=1'),
    forceDemo: true
  });
  await assert.rejects(() => app.boot(), /boom-boot/);
  assert.match(root.innerHTML, /spec-v2-boot-error/);
  assert.match(root.innerHTML, /boom-boot/);
  assert.doesNotMatch(root.innerHTML, /Loading Spec 2\.0/);
});

test('createSpecV2App switches to wireframes when a screen is selected', async () => {
  const { root, listeners } = createMemoryDom();
  const api = createSpecV2Api({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    demoFactory: createDemoSpecV2
  });
  const app = createSpecV2App(root, { api, params: new URLSearchParams('id=saas-crm&demo=1') });
  await app.boot();

  const click = listeners.find((l) => l.type === 'click');
  assert.ok(click, 'click handler bound');

  const target = {
    getAttribute(name) {
      if (name === 'data-action') return 'select-screen';
      if (name === 'data-entity-id') return 'SCR-002';
      return null;
    },
    closest() {
      return this;
    }
  };
  click.fn({
    target,
    preventDefault() {}
  });

  assert.equal(app.getState().activeTab, 'wireframes');
  assert.equal(app.getState().activeScreenId, 'SCR-002');
  const main = root.querySelector('[data-role="main"]');
  assert.match(main.innerHTML, /App Screens|SCR-002|Pipeline/);
});

test('saved Spec without document id still persists Quick-Add, Ask AI, and Share', async () => {
  const prevWindow = globalThis.window;
  const authUser = {
    uid: 'user-1',
    email: 'founder@example.com',
    getIdToken: async () => 'bearer-test-token'
  };
  globalThis.window = {
    auth: {
      currentUser: authUser,
      onAuthStateChanged(cb) {
        cb(authUser);
        return () => {};
      }
    }
  };

  const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const locDesc = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {
          throw new Error('clipboard blocked');
        }
      }
    }
  });
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: {
      origin: 'https://www.specifys-ai.com',
      href: 'https://www.specifys-ai.com/pages/spec-v2.html?id=test-123',
      search: '?id=test-123',
      pathname: '/pages/spec-v2.html',
      hash: ''
    }
  });

  const calls = [];
  const { root, listeners } = createMemoryDom();
  const api = {
    async getSpec(id) {
      assert.equal(id, 'test-123');
      // Intentionally omit document id — mirrors wizard Firestore payloads.
      return {
        source: 'api',
        usedFallback: false,
        specId: 'test-123',
        spec: {
          schemaVersion: '2.0',
          version: 1,
          title: 'Sprint9 Verified App',
          screens: [{ id: 'SCR-001', name: 'Home', purpose: 'Land' }],
          requirements: [{ id: 'REQ-001', title: 'Login', status: 'must' }],
          integrations: [],
          tasks: [],
          goToMarket: {
            launchChecklist: [{ id: 'check-demo', label: 'Ship a demo', phase: 'Launch Day' }]
          }
        }
      };
    },
    async quickAdd(specId, body) {
      calls.push({ type: 'quick-add', specId, body });
      return {
        ok: true,
        specId,
        specV2: {
          id: specId,
          title: 'Sprint9 Verified App',
          screens: [
            { id: 'SCR-001', name: 'Home', purpose: 'Land' },
            ...(body.kind === 'screen'
              ? [{ id: 'SCR-002', name: body.name, purpose: body.purpose }]
              : [])
          ],
          requirements: [{ id: 'REQ-001', title: 'Login', status: 'must' }],
          integrations: [],
          tasks: [],
          checklistState: body.kind === 'checklist_toggle' ? { [body.itemId]: body.done } : {}
        },
        addedItem:
          body.kind === 'screen'
            ? { id: 'SCR-002', name: body.name }
            : body.kind === 'checklist_toggle'
              ? { kind: 'checklist_toggle', itemId: body.itemId }
              : null
      };
    },
    async askAi(specId, body) {
      calls.push({ type: 'ask-ai', specId, body });
      return {
        answer: 'This Spec has one screen and one feature.',
        readOnly: true,
        mutated: false,
        source: 'spec-grounded',
        suggestedFollowUps: ['What should we build first?']
      };
    },
    async createShareLink(specId) {
      calls.push({ type: 'share', specId });
      return {
        shareToken: 'shr_test_token_abc123',
        shareUrl: '/pages/spec-v2.html?share=shr_test_token_abc123'
      };
    },
    seedCache() {}
  };

  try {
    const app = createSpecV2App(root, {
      api,
      params: new URLSearchParams('id=test-123'),
      forceDemo: false,
      getAuthToken: async () => 'bearer-test-token'
    });
    await app.boot();

    const state = app.getState();
    assert.equal(state.isPersistedSpec, true);
    assert.equal(state.resolvedSpecId, 'test-123');
    assert.equal(state.spec.id, 'test-123');
    assert.equal(state.canPersistQuickAdd, true);
    // paint() updates the export-menu slot node (memory DOM keeps root.innerHTML stale).
    const exportSlot = root.querySelector('[data-role="export-menu-slot"]');
    assert.match(exportSlot?.innerHTML || '', /Share Link|export-share-link/);

    const click = listeners.find((l) => l.type === 'click');
    const change = listeners.find((l) => l.type === 'change');
    assert.ok(click);
    assert.ok(change);

    // Checklist toggle → POST /quick-add with kind checklist_toggle
    change.fn({
      target: {
        getAttribute(name) {
          if (name === 'data-action') return 'toggle-launch-check';
          if (name === 'data-check-key') return 'check-demo';
          return null;
        },
        checked: true,
        closest() {
          return this;
        }
      }
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(
      calls.some(
        (c) =>
          c.type === 'quick-add' &&
          c.specId === 'test-123' &&
          c.body?.kind === 'checklist_toggle' &&
          c.body?.itemId === 'check-demo'
      )
    );

    // Ask AI starter → /api/v2/spec/test-123/ask-ai (not demo)
    click.fn({
      target: {
        getAttribute(name) {
          if (name === 'data-action') return 'ask-ai-starter';
          if (name === 'data-starter-id') return 'mvp-scope';
          return null;
        },
        closest() {
          return this;
        }
      },
      preventDefault() {}
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(calls.some((c) => c.type === 'ask-ai' && c.specId === 'test-123'));
    assert.equal(
      calls.filter((c) => c.type === 'ask-ai' && c.specId === 'demo').length,
      0
    );

    // Share Link → POST /share + toast with URL (clipboard blocked)
    click.fn({
      target: {
        getAttribute(name) {
          if (name === 'data-action') return 'share-link';
          return null;
        },
        closest() {
          return this;
        }
      },
      preventDefault() {}
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(calls.some((c) => c.type === 'share' && c.specId === 'test-123'));
    const toast = root.querySelector('[data-role="toast"]');
    assert.match(
      toast?.textContent || '',
      /Share link.*spec-v2\.html\?share=shr_test_token_abc123/
    );
  } finally {
    globalThis.window = prevWindow;
    if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
    else delete globalThis.navigator;
    if (locDesc) Object.defineProperty(globalThis, 'location', locDesc);
    else delete globalThis.location;
  }
});
