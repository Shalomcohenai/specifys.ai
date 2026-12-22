/**
 * Spec 2.0 visual-first interactive UI bootstrap.
 */

import { createSpecV2Api } from './spec-v2-api.js';
import { createDemoSpecV2 } from './demo-data.js';
import { qs, qsa, setHtml, escapeHtml } from './dom.js';
import { resolveLinkedIds, applyHighlights } from './cross-links.js';
import { renderBriefHtml } from './brief-view.js';
import { renderScreenMapHtml, attachMapPan } from './screen-map.js';
import { renderWireframeHtml } from './wireframe-view.js';
import { renderArchitectureHtml } from './architecture-view.js';
import { renderApiExplorerHtml } from './api-explorer.js';
import { renderRequirementsHtml } from './requirements-view.js';
import { renderTasksHtml, buildAgentBriefClipboardText } from './tasks-view.js';
import { renderGtmAddonHtml } from './gtm-addon.js';
import { renderUpgradeBannerHtml } from './upgrade-banner.js';

export const TABS = [
  { id: 'overview', label: 'Brief + Map' },
  { id: 'wireframes', label: 'Wireframes' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'api', label: 'API' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'gtm', label: 'GTM Add-On' }
];

/**
 * @param {URLSearchParams|object} params
 */
export function readBootOptions(params) {
  const get = (key) => {
    if (typeof params?.get === 'function') return params.get(key);
    return params?.[key] ?? null;
  };
  const legacyDemo = get('legacy') === '1' || get('legacy') === 'true';
  return {
    specId: get('specId') || get('id') || 'demo-relaydesk-v2',
    legacyDemo,
    tab: get('tab') || 'overview'
  };
}

/**
 * @param {HTMLElement} root
 * @param {object} [options]
 */
export function createSpecV2App(root, options = {}) {
  if (!root) throw new Error('Spec 2.0 root element required');

  const api = options.api || createSpecV2Api(options.apiOptions || {});
  const boot = readBootOptions(options.params || new URLSearchParams(globalThis.location?.search || ''));

  /** @type {object|null} */
  let spec = null;
  let activeTab = TABS.some((t) => t.id === boot.tab) ? boot.tab : 'overview';
  /** @type {{type: string, id: string}|null} */
  let selection = null;
  let wireframeState = 'default';
  let apiQuery = '';
  let apiMethod = '';
  let reqQuery = '';
  let reqStatus = '';
  let sourceLabel = 'demo';
  let upgradeBusy = false;
  let gtmBusy = false;
  let upgradeMessage = null;
  /** @type {(() => void)|null} */
  let detachPan = null;

  function selectedScreen() {
    if (!spec) return null;
    const id = selection?.type === 'screen' ? selection.id : spec.screens?.[0]?.id;
    return (spec.screens || []).find((s) => s.id === id) || null;
  }

  function selectedRequirement() {
    if (!spec || selection?.type !== 'requirement') return null;
    return (spec.requirements || []).find((r) => r.id === selection.id) || null;
  }

  function renderShell() {
    const tabs = TABS.map((tab) =>
      `<button type="button" class="s2-tab${tab.id === activeTab ? ' is-active' : ''}" data-action="set-tab" data-tab="${tab.id}" role="tab" aria-selected="${tab.id === activeTab ? 'true' : 'false'}">${escapeHtml(tab.label)}</button>`
    ).join('');

    root.innerHTML = `
      <div class="s2-app">
        <header class="s2-topbar">
          <div class="s2-brand-block">
            <p class="s2-product-name">Specifys.ai</p>
            <h1 class="s2-page-title">Spec 2.0</h1>
            <p class="s2-page-sub" data-role="spec-title">Loading…</p>
          </div>
          <div class="s2-topbar-meta">
            <span class="s2-pill" data-role="source-pill">source</span>
            <span class="s2-pill s2-pill-muted" data-role="spec-id"></span>
          </div>
        </header>
        <div data-role="upgrade-slot"></div>
        <nav class="s2-tabs" role="tablist" aria-label="Spec 2.0 views">${tabs}</nav>
        <div class="s2-main" data-role="main" role="tabpanel"></div>
        <div class="s2-toast" data-role="toast" hidden></div>
      </div>
    `;
  }

  function showToast(message) {
    const toast = qs(root, '[data-role="toast"]');
    if (!toast) return;
    toast.hidden = false;
    toast.textContent = message;
    globalThis.setTimeout?.(() => {
      toast.hidden = true;
    }, 2200);
  }

  function syncHighlights() {
    if (!spec) return;
    const linked = resolveLinkedIds(spec, selection);
    applyHighlights(root, linked);
  }

  function renderOverview() {
    return `${renderBriefHtml(spec.brief)}${renderScreenMapHtml(spec, selectedScreen()?.id || null)}`;
  }

  function renderActive() {
    if (!spec) {
      return '<p class="s2-empty">Unable to load Spec 2.0 document.</p>';
    }
    switch (activeTab) {
      case 'wireframes':
        return renderWireframeHtml(selectedScreen(), wireframeState, selectedRequirement());
      case 'architecture':
        return renderArchitectureHtml(spec.architecture, spec.dataModels);
      case 'api':
        return renderApiExplorerHtml(spec.apis, {
          query: apiQuery,
          method: apiMethod,
          selectedId: selection?.type === 'api' ? selection.id : null
        });
      case 'requirements':
        return renderRequirementsHtml(spec.requirements, {
          query: reqQuery,
          status: reqStatus,
          selectedId: selection?.type === 'requirement' ? selection.id : null
        });
      case 'tasks':
        return renderTasksHtml(spec.tasks, {
          selectedId: selection?.type === 'task' ? selection.id : null
        });
      case 'gtm':
        return renderGtmAddonHtml(spec.goToMarket, { busy: gtmBusy, source: sourceLabel });
      case 'overview':
      default:
        return renderOverview();
    }
  }

  function paint() {
    const title = qs(root, '[data-role="spec-title"]');
    const sourcePill = qs(root, '[data-role="source-pill"]');
    const specIdEl = qs(root, '[data-role="spec-id"]');
    const upgradeSlot = qs(root, '[data-role="upgrade-slot"]');
    const main = qs(root, '[data-role="main"]');

    if (title) title.textContent = spec?.title || 'Untitled Spec 2.0';
    if (sourcePill) sourcePill.textContent = sourceLabel === 'api' ? 'Live API' : 'Demo mode';
    if (specIdEl) specIdEl.textContent = spec?.id || '';
    if (upgradeSlot) {
      setHtml(
        upgradeSlot,
        renderUpgradeBannerHtml(spec || {}, { busy: upgradeBusy, message: upgradeMessage })
      );
    }

    qsa(root, '.s2-tab').forEach((tab) => {
      const id = tab.getAttribute('data-tab');
      const on = id === activeTab;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    if (detachPan) {
      detachPan();
      detachPan = null;
    }

    if (main) {
      setHtml(main, renderActive());
      const canvas = qs(main, '[data-pan-root]');
      if (canvas) detachPan = attachMapPan(canvas);
    }

    // Restore filter field values after re-render
    const apiSearch = qs(root, '[data-action="filter-apis"]');
    if (apiSearch) apiSearch.value = apiQuery;
    const apiMethodEl = qs(root, '[data-action="filter-api-method"]');
    if (apiMethodEl) apiMethodEl.value = apiMethod;
    const reqSearch = qs(root, '[data-action="filter-requirements"]');
    if (reqSearch) reqSearch.value = reqQuery;
    const reqStatusEl = qs(root, '[data-action="filter-req-status"]');
    if (reqStatusEl) reqStatusEl.value = reqStatus;

    syncHighlights();
  }

  async function copyAgentBrief(taskId) {
    const task = (spec?.tasks || []).find((t) => t.id === taskId);
    if (!task) return;
    const text = buildAgentBriefClipboardText(task);
    try {
      if (globalThis.navigator?.clipboard?.writeText) {
        await globalThis.navigator.clipboard.writeText(text);
      }
      showToast(`Copied ${task.id} agent brief`);
    } catch {
      showToast('Could not copy brief');
    }
  }

  async function onUpgrade() {
    if (!spec || upgradeBusy) return;
    upgradeBusy = true;
    upgradeMessage = null;
    paint();
    const result = await api.upgradeLegacySpec(spec.id);
    spec = result.spec;
    sourceLabel = result.source;
    upgradeBusy = false;
    upgradeMessage = result.source === 'demo' ? 'Upgraded in demo mode (API offline).' : 'Upgrade complete.';
    paint();
  }

  async function onGenerateGtm() {
    if (!spec || gtmBusy) return;
    gtmBusy = true;
    paint();
    const result = await api.generateGoToMarket(spec.id);
    spec = { ...spec, goToMarket: result.goToMarket };
    api.seedCache(spec);
    sourceLabel = result.source === 'api' ? sourceLabel : sourceLabel;
    gtmBusy = false;
    activeTab = 'gtm';
    paint();
    showToast(result.source === 'demo' ? 'GTM generated (demo fallback)' : 'GTM generated');
  }

  function onAction(action, target, event) {
    switch (action) {
      case 'set-tab':
        activeTab = target.getAttribute('data-tab') || 'overview';
        paint();
        break;
      case 'select-screen': {
        const id = target.getAttribute('data-entity-id');
        selection = { type: 'screen', id };
        activeTab = 'wireframes';
        paint();
        break;
      }
      case 'select-requirement': {
        const id = target.getAttribute('data-entity-id');
        selection = { type: 'requirement', id };
        if (activeTab === 'overview') activeTab = 'requirements';
        paint();
        break;
      }
      case 'select-api': {
        const id = target.closest('[data-entity-id]')?.getAttribute('data-entity-id') || target.getAttribute('data-entity-id');
        selection = { type: 'api', id };
        activeTab = 'api';
        paint();
        break;
      }
      case 'select-task': {
        const id = target.closest('[data-entity-id]')?.getAttribute('data-entity-id') || target.getAttribute('data-entity-id');
        selection = { type: 'task', id };
        activeTab = 'tasks';
        paint();
        break;
      }
      case 'wireframe-state':
        wireframeState = target.getAttribute('data-state') || 'default';
        paint();
        break;
      case 'filter-apis':
        apiQuery = target.value || '';
        paint();
        break;
      case 'filter-api-method':
        apiMethod = target.value || '';
        paint();
        break;
      case 'filter-requirements':
        reqQuery = target.value || '';
        paint();
        break;
      case 'filter-req-status':
        reqStatus = target.value || '';
        paint();
        break;
      case 'upgrade-legacy':
        onUpgrade();
        break;
      case 'generate-gtm':
        onGenerateGtm();
        break;
      case 'copy-agent-brief':
        copyAgentBrief(target.getAttribute('data-task-id'));
        break;
      case 'open-control-plane':
        // Let the anchor navigate; no-op hook for tests.
        break;
      default:
        break;
    }
    event?.preventDefault?.();
  }

  function bindEvents() {
    root.addEventListener('click', (event) => {
      const target = event.target?.closest?.('[data-action]');
      if (!target || !root.contains(target)) return;
      const action = target.getAttribute('data-action');
      if (action === 'filter-apis' || action === 'filter-requirements') return;
      if (action === 'open-control-plane') return;
      onAction(action, target, event);
    });

    root.addEventListener('keydown', (event) => {
      const target = event.target?.closest?.('[data-action][role="button"], [data-action].s2-map-node, .s2-tab');
      if (!target || !root.contains(target)) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const action = target.getAttribute('data-action');
      if (!action) return;
      event.preventDefault();
      onAction(action, target, event);
    });

    root.addEventListener('input', (event) => {
      const target = event.target?.closest?.('[data-action]');
      if (!target) return;
      const action = target.getAttribute('data-action');
      if (action === 'filter-apis' || action === 'filter-requirements') {
        onAction(action, target, event);
      }
    });

    root.addEventListener('change', (event) => {
      const target = event.target?.closest?.('[data-action]');
      if (!target) return;
      const action = target.getAttribute('data-action');
      if (action === 'filter-api-method' || action === 'filter-req-status') {
        onAction(action, target, event);
      }
    });
  }

  async function bootApp() {
    renderShell();
    bindEvents();
    const result = await api.getSpec(boot.specId);
    spec = result.spec;
    sourceLabel = result.source;
    if (boot.legacyDemo) {
      spec = { ...spec, legacyAvailable: true, upgraded: false };
      api.seedCache(spec);
    }
    paint();
    return { spec, source: sourceLabel };
  }

  return {
    boot: bootApp,
    paint,
    getState: () => ({
      spec,
      activeTab,
      selection,
      wireframeState,
      sourceLabel,
      apiQuery,
      apiMethod,
      reqQuery,
      reqStatus
    }),
    setTab: (tabId) => {
      activeTab = tabId;
      paint();
    },
    select: (next) => {
      selection = next;
      paint();
    }
  };
}

/**
 * Auto-mount when the page includes #spec-v2-root.
 */
export function autoMountSpecV2() {
  const root = globalThis.document?.getElementById?.('spec-v2-root');
  if (!root) return null;
  const app = createSpecV2App(root);
  app.boot();
  return app;
}

if (globalThis.document?.readyState === 'loading') {
  globalThis.document.addEventListener('DOMContentLoaded', () => {
    autoMountSpecV2();
  });
} else if (globalThis.document) {
  autoMountSpecV2();
}

export { createDemoSpecV2 };
