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
import { buildWorkspaceUrl, isDemoMode } from './nav-links.js';
import { adaptSpecV2Example } from './example-adapter.js';
import { listSpecV2Examples, getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js';
import { createSpecV2Telemetry } from '../telemetry/spec-v2-telemetry.js';

export const TABS = [
  { id: 'overview', label: 'Brief + Map' },
  { id: 'wireframes', label: 'Wireframes' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'api', label: 'API' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'gtm', label: 'GTM Add-On' }
];

const TAB_TO_TELEMETRY_VIEW = Object.freeze({
  overview: 'brief_map',
  wireframes: 'wireframes',
  architecture: 'architecture',
  api: 'api',
  requirements: 'requirements',
  tasks: 'tasks',
  gtm: 'gtm'
});

/**
 * @param {URLSearchParams|object} params
 */
export function readBootOptions(params) {
  const get = (key) => {
    if (typeof params?.get === 'function') return params.get(key);
    return params?.[key] ?? null;
  };
  const legacyDemo = get('legacy') === '1' || get('legacy') === 'true';
  const demo =
    get('e2e') === '1' ||
    get('demo') === '1' ||
    get('example') === '1' ||
    legacyDemo ||
    !get('id');
  return {
    specId: get('specId') || get('id') || 'saas-crm',
    legacyDemo,
    demo,
    tab: get('tab') || 'overview'
  };
}

/**
 * @param {HTMLElement} root
 * @param {object} [options]
 */
export function createSpecV2App(root, options = {}) {
  if (!root) throw new Error('Spec 2.0 root element required');

  const boot = readBootOptions(options.params || new URLSearchParams(globalThis.location?.search || ''));
  const api =
    options.api ||
    createSpecV2Api({
      ...(options.apiOptions || {}),
      forceDemo: options.forceDemo === true || boot.demo
    });
  const telemetry = options.telemetry || createSpecV2Telemetry(options.telemetryOptions || {});
  const examples = listSpecV2Examples();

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
  let generateBusy = false;
  let wireframeBusy = false;
  let upgradeMessage = null;
  let modalOpen = false;
  /** @type {(() => void)|null} */
  let detachPan = null;

  function trackSafe(fn) {
    try {
      const result = fn();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      /* never block UX */
    }
  }

  function workspaceHref() {
    return buildWorkspaceUrl(spec?.id || boot.specId, globalThis.location?.search || '');
  }

  function selectedScreen() {
    if (!spec) return null;
    const id = selection?.type === 'screen' ? selection.id : spec.screens?.[0]?.id;
    return (spec.screens || []).find((s) => s.id === id) || null;
  }

  function selectedRequirement() {
    if (!spec || selection?.type !== 'requirement') return null;
    return (spec.requirements || []).find((r) => r.id === selection.id) || null;
  }

  function exampleSwitcherHtml() {
    if (!boot.demo || !examples.length) return '';
    const buttons = examples
      .map((ex) => {
        const active = (spec?.exampleId || spec?.id) === ex.id ? ' is-active' : '';
        return `<button type="button" class="s2-example-btn${active}" data-action="load-example" data-example-id="${escapeHtml(ex.id)}" data-testid="example-${escapeHtml(ex.id)}">${escapeHtml(ex.title || ex.id)}</button>`;
      })
      .join('');
    return `
      <div class="s2-example-switcher" data-testid="example-switcher" role="group" aria-label="Spec 2.0 examples">
        <span class="s2-example-label">Examples</span>
        ${buttons}
      </div>`;
  }

  function modalHtml() {
    if (!modalOpen) return '';
    return `
      <div class="s2-modal" data-testid="new-spec-modal" role="dialog" aria-modal="true" aria-labelledby="s2-new-spec-title">
        <div class="s2-modal__dialog">
          <header class="s2-modal__header">
            <h2 id="s2-new-spec-title">New Spec 2.0</h2>
            <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
          </header>
          <form class="s2-modal__body" data-action="submit-new-spec">
            <label class="s2-field">
              <span>Product idea</span>
              <textarea name="idea" rows="4" required placeholder="Describe the product you want to specify…" data-testid="new-spec-idea"></textarea>
            </label>
            <label class="s2-field">
              <span>Title (optional)</span>
              <input type="text" name="title" placeholder="e.g. Pipeflow CRM" data-testid="new-spec-title-input" />
            </label>
            <footer class="s2-modal__footer">
              <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
              <button type="submit" class="s2-btn s2-btn-primary" data-testid="generate-spec-submit" ${generateBusy ? 'disabled' : ''}>
                ${generateBusy ? 'Generating…' : 'Generate Spec 2.0'}
              </button>
            </footer>
          </form>
        </div>
      </div>`;
  }

  function renderShell() {
    const tabs = TABS.map(
      (tab) =>
        `<button type="button" class="s2-tab${tab.id === activeTab ? ' is-active' : ''}" data-action="set-tab" data-tab="${tab.id}" role="tab" aria-selected="${tab.id === activeTab ? 'true' : 'false'}">${escapeHtml(tab.label)}</button>`
    ).join('');

    root.innerHTML = `
      <div class="s2-app" data-testid="spec-v2-app">
        <header class="s2-topbar">
          <div class="s2-brand-block">
            <p class="s2-product-name">Specifys.ai</p>
            <h1 class="s2-page-title">Spec 2.0</h1>
            <p class="s2-page-sub" data-role="spec-title">Loading…</p>
          </div>
          <div class="s2-topbar-meta">
            <span class="s2-pill" data-role="source-pill" data-testid="spec-source">source</span>
            <span class="s2-pill s2-pill-muted" data-role="spec-id" data-testid="spec-id"></span>
            <button type="button" class="s2-btn s2-btn-ghost" data-action="open-new-spec" data-testid="new-spec-btn">New Spec 2.0</button>
            <a class="s2-btn s2-btn-primary" data-action="open-control-plane" data-testid="top-open-workspace" href="${escapeHtml(workspaceHref())}">Open in Control Plane Workspace</a>
          </div>
        </header>
        ${exampleSwitcherHtml()}
        <div data-role="upgrade-slot"></div>
        <nav class="s2-tabs" role="tablist" aria-label="Spec 2.0 views">${tabs}</nav>
        <div class="s2-main" data-role="main" role="tabpanel" data-testid="spec-v2-main"></div>
        <div class="s2-toast" data-role="toast" data-testid="spec-v2-toast" hidden></div>
        <div data-role="modal-slot">${modalHtml()}</div>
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
        return renderWireframeHtml(selectedScreen(), wireframeState, selectedRequirement(), {
          regenerating: wireframeBusy
        });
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
          selectedId: selection?.type === 'task' ? selection.id : null,
          specId: spec.id,
          workspaceHref: workspaceHref()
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
    const modalSlot = qs(root, '[data-role="modal-slot"]');
    const topWorkspace = qs(root, '[data-testid="top-open-workspace"]');

    if (title) title.textContent = spec?.title || 'Untitled Spec 2.0';
    if (sourcePill) sourcePill.textContent = sourceLabel === 'api' ? 'Live API' : 'Demo mode';
    if (specIdEl) specIdEl.textContent = spec?.id || '';
    if (topWorkspace) topWorkspace.setAttribute('href', workspaceHref());
    if (upgradeSlot) {
      setHtml(
        upgradeSlot,
        renderUpgradeBannerHtml(spec || {}, { busy: upgradeBusy, message: upgradeMessage })
      );
    }
    if (modalSlot) setHtml(modalSlot, modalHtml());

    const switcher = qs(root, '[data-testid="example-switcher"]');
    if (switcher) {
      qsa(switcher, '[data-example-id]').forEach((btn) => {
        const id = btn.getAttribute('data-example-id');
        btn.classList.toggle('is-active', (spec?.exampleId || spec?.id) === id);
      });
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
    trackSafe(() =>
      telemetry.trackSpecV2LegacyUpgradeClicked({ spec_id: spec.id, source: sourceLabel })
    );
    upgradeBusy = true;
    upgradeMessage = null;
    paint();
    const result = await api.upgradeLegacySpec(spec.id);
    spec = result.spec;
    sourceLabel = result.source;
    upgradeBusy = false;
    upgradeMessage = result.source === 'demo' ? 'Upgraded in demo mode (API offline).' : 'Upgrade complete.';
    trackSafe(() =>
      telemetry.trackSpecV2LegacyUpgradeCompleted({
        spec_id: spec.id,
        source: result.source
      })
    );
    paint();
    showToast(upgradeMessage);
  }

  async function onGenerateGtm() {
    if (!spec || gtmBusy) return;
    trackSafe(() =>
      telemetry.trackSpecV2GtmAddonRequested({ spec_id: spec.id, source: sourceLabel })
    );
    gtmBusy = true;
    paint();
    const result = await api.generateGoToMarket(spec.id);
    spec = { ...spec, goToMarket: result.goToMarket };
    api.seedCache(spec);
    sourceLabel = result.source === 'api' ? 'api' : sourceLabel;
    gtmBusy = false;
    activeTab = 'gtm';
    paint();
    showToast(result.source === 'demo' ? 'GTM generated (demo fallback)' : 'GTM generated');
  }

  async function onRegenerateWireframe(screenId) {
    if (!spec || wireframeBusy) return;
    const id = screenId || selectedScreen()?.id;
    if (!id) return;
    wireframeBusy = true;
    paint();
    const result = await api.regenerateWireframe(spec.id, id);
    spec = {
      ...spec,
      screens: (spec.screens || []).map((s) => (s.id === id ? { ...s, wireframe: result.wireframe } : s))
    };
    api.seedCache(spec);
    wireframeBusy = false;
    paint();
    showToast(result.source === 'demo' ? 'Wireframe refreshed (demo)' : 'Wireframe regenerated');
  }

  async function onGenerateSpec(form) {
    if (generateBusy) return;
    const data = new FormData(form);
    const idea = String(data.get('idea') || '').trim();
    const title = String(data.get('title') || '').trim();
    if (!idea) return;
    generateBusy = true;
    paint();
    const result = await api.generateSpec({ idea, title: title || undefined });
    spec = result.spec;
    sourceLabel = result.source;
    api.seedCache(spec);
    generateBusy = false;
    modalOpen = false;
    activeTab = 'overview';
    selection = null;
    paint();
    showToast(result.source === 'demo' ? 'Spec generated (demo fallback)' : 'Spec generated');
  }

  function loadExample(exampleId) {
    const example = getSpecV2Example(exampleId);
    if (!example) {
      showToast('Example not found');
      return;
    }
    spec = adaptSpecV2Example(example);
    sourceLabel = 'demo';
    api.seedCache(spec);
    selection = null;
    wireframeState = 'default';
    activeTab = 'overview';
    const url = new URL(globalThis.location?.href || `http://local/pages/spec-v2.html?id=${exampleId}`);
    url.searchParams.set('id', exampleId);
    if (boot.demo && !url.searchParams.get('e2e') && !url.searchParams.get('demo')) {
      url.searchParams.set('demo', '1');
    }
    try {
      globalThis.history?.replaceState?.({}, '', url);
    } catch {
      /* ignore */
    }
    paint();
    trackSafe(() =>
      telemetry.trackSpecV2Opened({
        spec_id: spec.id,
        example_id: exampleId,
        source: 'example'
      })
    );
    showToast(`Loaded ${example.title}`);
  }

  function onAction(action, target, event) {
    switch (action) {
      case 'set-tab': {
        activeTab = target.getAttribute('data-tab') || 'overview';
        paint();
        trackSafe(() =>
          telemetry.trackSpecV2ViewSwitched(TAB_TO_TELEMETRY_VIEW[activeTab] || 'brief_map', {
            spec_id: spec?.id,
            tab: activeTab
          })
        );
        break;
      }
      case 'select-screen': {
        const id = target.getAttribute('data-entity-id');
        selection = { type: 'screen', id };
        activeTab = 'wireframes';
        paint();
        trackSafe(() =>
          telemetry.trackSpecV2ScreenSelected({ spec_id: spec?.id, screen_id: id })
        );
        break;
      }
      case 'select-requirement': {
        const id = target.getAttribute('data-entity-id');
        selection = { type: 'requirement', id };
        if (activeTab === 'overview') activeTab = 'requirements';
        if (activeTab === 'wireframes') {
          trackSafe(() =>
            telemetry.trackSpecV2WireframeReqClicked({
              spec_id: spec?.id,
              req_id: id,
              screen_id: selectedScreen()?.id
            })
          );
        }
        paint();
        break;
      }
      case 'select-api': {
        const id =
          target.closest('[data-entity-id]')?.getAttribute('data-entity-id') ||
          target.getAttribute('data-entity-id');
        selection = { type: 'api', id };
        activeTab = 'api';
        paint();
        break;
      }
      case 'select-task': {
        const id =
          target.closest('[data-entity-id]')?.getAttribute('data-entity-id') ||
          target.getAttribute('data-entity-id');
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
      case 'regenerate-wireframe':
        onRegenerateWireframe(target.getAttribute('data-screen-id'));
        break;
      case 'copy-agent-brief':
        copyAgentBrief(target.getAttribute('data-task-id'));
        break;
      case 'open-new-spec':
        modalOpen = true;
        paint();
        break;
      case 'close-modal':
        modalOpen = false;
        paint();
        break;
      case 'load-example':
        loadExample(target.getAttribute('data-example-id'));
        break;
      case 'open-control-plane':
        trackSafe(() =>
          telemetry.trackSpecV2SentToWorkspace({
            spec_id: spec?.id,
            href: workspaceHref()
          })
        );
        // Let the anchor navigate.
        return;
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
      if (action === 'submit-new-spec') return;
      if (action === 'open-control-plane') {
        onAction(action, target, event);
        return;
      }
      onAction(action, target, event);
    });

    root.addEventListener('keydown', (event) => {
      const target = event.target?.closest?.(
        '[data-action][role="button"], [data-action].s2-map-node, .s2-tab'
      );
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

    root.addEventListener('submit', (event) => {
      const form = event.target?.closest?.('[data-action="submit-new-spec"]');
      if (!form || !root.contains(form)) return;
      event.preventDefault();
      onGenerateSpec(form);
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
    trackSafe(() =>
      telemetry.trackSpecV2Opened({
        spec_id: spec?.id,
        source: sourceLabel,
        demo: boot.demo
      })
    );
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
      reqStatus,
      modalOpen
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
  const params = new URLSearchParams(globalThis.location?.search || '');
  const app = createSpecV2App(root, {
    params,
    forceDemo: isDemoMode(params) || !params.get('id')
  });
  app.boot();
  return app;
}

export { createDemoSpecV2 };
