/**
 * Spec 2.0 visual-first interactive UI bootstrap.
 */

import { createSpecV2Api } from './spec-v2-api.js?v=20261230m';
import { createDemoSpecV2 } from './demo-data.js?v=20261230m';
import { qs, qsa, setHtml, setHtmlIfChanged, escapeHtml } from './dom.js?v=20261228c';
import { resolveLinkedIds, applyHighlights } from './cross-links.js?v=20261228c';
import { renderBriefHtml } from './brief-view.js?v=20261231a';
import { renderScreenMapHtml, attachMapPan } from './screen-map.js?v=20261230f';
import { renderWireframeHtml, pickLinkedGoalForScreen } from './wireframe-view.js?v=20261231a';
import { renderArchitectureHtml, fitArchitectureCanvas } from './architecture-view.js?v=20261230f';
import { renderApiExplorerHtml } from './api-explorer.js?v=20261230f';
import { renderRequirementsHtml } from './requirements-view.js?v=20261230d';
import { renderTasksHtml, buildAgentBriefClipboardText } from './tasks-view.js?v=20261230m';
import { renderGtmAddonHtml, hydrateLaunchChecksFromSpec } from './gtm-addon.js?v=20261230n';
import { buildWorkspaceUrl, buildWizardPreviewWorkspaceUrl, isDemoMode } from './nav-links.js?v=20261228c';
import { adaptSpecV2Example } from './example-adapter.js?v=20261228c';
import { listSpecV2Examples, getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js?v=20261230m';
import { createSpecV2Telemetry } from '../telemetry/spec-v2-telemetry.js?v=20261228c';
import {
  ensureAuthSession,
  getAuthToken,
  getCurrentUser,
  onAuthChange,
  renderAuthControlsHtml,
  signOut,
  startSignIn,
  waitForAuthReady
} from './auth-session.js?v=20261230m';
import { UNIFIED_TEMPLATE_META, canonicalizeProjectId } from './handoff-map.js?v=20261228c';
import { brandLockupHtml } from '../../brand/brand-lockup.js?v=20261228c';
import {
  toolbarMenuHtml,
  templatePickerHtml,
  TOOLBAR_ICONS,
  bindToolbarMenus
} from '../../brand/toolbar-menu.js?v=20261228c';
import { getWorkspaceTemplateAsSpec } from './workspace-template-to-spec.js?v=20261230m';
import { tabIconHtml } from './tab-icons.js?v=20261228c';
import { exampleShortTitle, exampleCategoryTag, exampleMenuLabel } from './example-meta.js?v=20261228c';
import {
  renderQuickAddModalHtml,
  renderContextualAddCta,
  renderIntegrationsHtml,
  addScreenToSpec,
  addIntegrationToSpec,
  addFeatureToSpec
} from './quick-add.js?v=20261228c';
import {
  renderAskAiHtml,
  answerSpecQuestion,
  starterQuestionText,
  normalizeAskAiAnswer
} from './ask-ai-view.js?v=20261230m';
import { findIntegrationPreset } from './integration-presets.js?v=20261228c';
import { adaptGoToMarket } from './example-adapter.js?v=20261228c';
import {
  trackJourneyStepAsync,
  trackProCtaJourney
} from '../../shared/journey/journey-telemetry.js?v=20261230a';
import { mountSpecFeedbackPrompt } from '../../shared/journey/spec-feedback.js?v=20261230k';
import { trackFunnelEventAsync } from '../../shared/funnel-telemetry.js?v=20261228a';
import {
  WIZARD_PREVIEW_STORAGE_KEY,
  stageWizardPreviewHandoff,
  writeWizardPreviewSpec
} from '../../workspace-v2/wizard-preview-workspace.js?v=20261230b';
import {
  canEditSpec,
  renderViewerActionsHtml,
  showCreateOwnSpec
} from './viewer-actions.js?v=20261230b';
import {
  applyLocalRename,
  displayAppName,
  renderSpecTitleHtml
} from './spec-title-edit.js?v=20261230k';
import { attachCodeTipBehavior } from './spec-codes.js?v=20261230c';
import { createFirstRunTour } from './first-run-tour.js?v=20261230k';
import {
  accountCanSavePreview,
  clearSaveLimit,
  previewSaveStatusHtml,
  readSaveError,
  readSaveLimit,
  saveWizardPreview
} from './save-preview.js?v=20261230p';

const MIN_NEW_SPEC_IDEA_LENGTH = 12;
const WIZARD_SAVE_BANNER =
  'Sign in free to save this spec permanently to your account';

/**
 * @param {{
 *   isWizardPreview?: boolean,
 *   isSharedReadOnly?: boolean,
 *   isPersistedSpec?: boolean,
 *   boot?: { exampleId?: string|null, demo?: boolean, wizardPreview?: boolean },
 *   sourceLabel?: string
 * }} state
 * @returns {'preview'|'example'|'saved'|'share'}
 */
export function resolveSpecViewMode(state = {}) {
  if (state.isSharedReadOnly) return 'share';
  if (state.isWizardPreview || state.boot?.wizardPreview) return 'preview';
  if (state.boot?.exampleId || state.sourceLabel === 'example' || state.boot?.demo) {
    return 'example';
  }
  if (state.isPersistedSpec) return 'saved';
  return 'example';
}

/**
 * Prefer GTM `source: "generated"` for wizard previews — never show "demo".
 * @param {object|null|undefined} doc
 * @param {string} [fallback]
 */
export function resolveGtmSourceLabel(doc, fallback = 'generated') {
  const raw = doc?.gtm?.source || doc?.goToMarket?.source || '';
  const source = String(raw || '').trim().toLowerCase();
  if (source && source !== 'demo') return source;
  if (doc?.preview || doc?.meta?.wizardPreview || doc?.demoMode) return 'generated';
  return fallback;
}

/** Friendly tabs for non-technical founders (internal ids keep telemetry stable). */
export const TABS = [
  { id: 'overview', label: 'Overview & Goals', icon: 'overview' },
  { id: 'wireframes', label: 'App Screens', icon: 'screens' },
  { id: 'system', label: 'How It Works & Integrations', icon: 'system' },
  { id: 'tasks', label: 'Build Plan', icon: 'tasks' },
  { id: 'gtm', label: 'Launch & Marketing', icon: 'gtm' },
  { id: 'ask', label: 'Ask AI', icon: 'ask' }
];

/** Map legacy URL/tab ids onto the consolidated founder-facing tabs. */
const TAB_ALIASES = Object.freeze({
  overview: 'overview',
  brief: 'overview',
  'brief-map': 'overview',
  requirements: 'overview',
  wireframes: 'wireframes',
  screens: 'wireframes',
  architecture: 'system',
  api: 'system',
  system: 'system',
  tasks: 'tasks',
  build: 'tasks',
  gtm: 'gtm',
  launch: 'gtm',
  ask: 'ask',
  'ask-ai': 'ask'
});

const TAB_TO_TELEMETRY_VIEW = Object.freeze({
  overview: 'brief_map',
  wireframes: 'wireframes',
  system: 'architecture',
  architecture: 'architecture',
  api: 'api',
  requirements: 'requirements',
  tasks: 'tasks',
  gtm: 'gtm',
  ask: 'brief_map'
});

/**
 * @param {string|null|undefined} raw
 */
export function resolveTabId(raw) {
  const key = String(raw || 'overview').toLowerCase();
  return TAB_ALIASES[key] || (TABS.some((t) => t.id === key) ? key : 'overview');
}

/**
 * @param {URLSearchParams|object} params
 */
export function readBootOptions(params) {
  const get = (key) => {
    if (typeof params?.get === 'function') return params.get(key);
    return params?.[key] ?? null;
  };
  const legacyDemo = get('legacy') === '1' || get('legacy') === 'true';
  const preview = String(get('preview') || '').toLowerCase();
  const wizardPreview = preview === 'wizard';
  const shareToken = String(get('share') || '').trim() || null;
  const exampleParam = String(get('example') || '').trim();
  const exampleId =
    exampleParam && exampleParam !== '1' && exampleParam.toLowerCase() !== 'true'
      ? exampleParam
      : null;
  const hasId = Boolean(get('id') || get('specId') || exampleId);
  const demo =
    !shareToken &&
    (get('e2e') === '1' ||
      get('demo') === '1' ||
      get('example') === '1' ||
      Boolean(exampleId) ||
      legacyDemo ||
      (!hasId && !wizardPreview));
  return {
    specId:
      get('specId') ||
      get('id') ||
      exampleId ||
      (wizardPreview ? 'wizard-preview' : 'saas-crm'),
    exampleId,
    legacyDemo,
    demo,
    wizardPreview,
    shareToken,
    tab: resolveTabId(get('tab') || 'overview')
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
      forceDemo: options.forceDemo === true || boot.demo,
      getAuthToken: options.getAuthToken || getAuthToken
    });
  const telemetry = options.telemetry || createSpecV2Telemetry(options.telemetryOptions || {});
  const catalogExamples = listSpecV2Examples();
  const examples = UNIFIED_TEMPLATE_META.map((meta) => {
    const fromCatalog = catalogExamples.find((ex) => ex.id === meta.id);
    return {
      id: meta.id,
      title: fromCatalog?.title || meta.title,
      kind: meta.kind
    };
  });

  /** @type {object|null} */
  let spec = null;
  let activeTab = resolveTabId(boot.tab);
  /** @type {{type: string, id: string}|null} */
  let selection = null;
  /** @type {string|null} */
  let activeScreenId = null;
  let wireframeState = 'default';
  let apiQuery = '';
  let apiMethod = '';
  let reqQuery = '';
  let reqStatus = '';
  let sourceLabel = 'demo';
  let gtmBusy = false;
  let generateBusy = false;
  let wireframeBusy = false;
  let modalOpen = false;
  /** @type {'form'|'signin'|'screen'|'integration'|'feature'} */
  let modalMode = 'form';
  /** @type {{idea: string, title: string}|null} */
  let pendingNewSpec = null;
  /** @type {string} */
  let modalValidationError = '';
  /** @type {boolean} */
  let notFoundFallback = false;
  /** @type {string|null} */
  let requestedMissingId = null;
  /** @type {object|null} */
  let authUser = getCurrentUser();
  /** @type {(() => void)|null} */
  let detachPan = null;
  let detachArchFit = null;
  /** @type {(() => void)|null} */
  let detachAuth = null;
  /** @type {string} */
  let integrationPresetId = 'stripe';
  /** Custom service display name when preset is `custom`. */
  let customServiceName = '';
  /** @type {string} */
  let askQuestion = '';
  /** @type {{ title: string, body: string, bullets: string[] } | null} */
  let askAnswer = null;
  /** @type {string[]} */
  let askFollowUps = [];
  let askBusy = false;
  /** @type {Record<string, boolean>} */
  let launchChecks = {};
  /** True when viewing an unsaved wizard preview from sessionStorage. */
  let isWizardPreview = Boolean(boot.wizardPreview);
  /** True when the loaded Spec is a persisted account document (live Quick-Add). */
  let isPersistedSpec = false;
  /** True when viewing a public shared Spec (`?share=`). */
  let isSharedReadOnly = Boolean(boot.shareToken);
  /** @type {string|null} */
  let shareTokenLoaded = boot.shareToken || null;
  let shareBusy = false;
  let addMenuOpen = false;
  let renameEditing = false;
  let renameDraft = '';
  let advancedOpen = false;
  let redesignConfirmOpen = false;
  /** @type {string|null} */
  let redesignScreenId = null;
  /** @type {ReturnType<typeof createFirstRunTour>|null} */
  let tour = null;
  let tourBooted = false;

  function trackSafe(fn) {
    try {
      const result = fn();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      /* never block UX */
    }
  }

  /**
   * Firestore document id for the loaded Spec.
   * Prefer stamped `spec.id`, then the boot `?id=` / `?specId=` param.
   */
  function resolvedSpecId() {
    const fromSpec = String(spec?.id || '').trim();
    if (fromSpec) return fromSpec;
    const fromBoot = String(boot.specId || '').trim();
    return fromBoot || null;
  }

  function workspaceHref() {
    // Wizard preview → Workspace preview handoff (sessionStorage, ZERO 401).
    if (isWizardPreview || boot.wizardPreview) {
      return buildWizardPreviewWorkspaceUrl(globalThis.location?.search || '');
    }
    // Live saved Specs must open Workspace with the real id — never demo=1.
    const id = resolvedSpecId();
    if (isPersistedSpec && id && !isSharedReadOnly) {
      return buildWorkspaceUrl(id, '', { live: true });
    }
    if (boot.shareToken) {
      return '/pages/workspace.html';
    }
    return buildWorkspaceUrl(id || boot.specId, globalThis.location?.search || '');
  }

  function showShareButton() {
    return !isSharedReadOnly;
  }

  function currentViewMode() {
    return resolveSpecViewMode({
      isWizardPreview,
      isSharedReadOnly,
      isPersistedSpec,
      boot,
      sourceLabel
    });
  }

  function viewerCanEdit() {
    return canEditSpec(currentViewMode()) && !isSharedReadOnly;
  }

  function isPreviewOrDemoShare() {
    return Boolean(isWizardPreview || boot.wizardPreview || !isPersistedSpec || boot.demo);
  }

  function selectedScreen() {
    if (!spec) return null;
    const id =
      activeScreenId ||
      (selection?.type === 'screen' ? selection.id : null) ||
      spec.screens?.[0]?.id;
    return (spec.screens || []).find((s) => s.id === id) || null;
  }

  function selectedRequirement() {
    if (!spec || selection?.type !== 'requirement') return null;
    return (spec.requirements || []).find((r) => r.id === selection.id) || null;
  }

  function exampleSwitcherHtml() {
    if (!boot.demo || !examples.length) return '';
    const activeId = canonicalizeProjectId(spec?.exampleId || spec?.templateId || spec?.id) || spec?.id;
    const active = examples.find((ex) => ex.id === activeId) || examples[0];
    const items = examples.map((ex) => ({
      id: ex.id,
      title: exampleMenuLabel(ex.id, ex.title),
      subtitle: exampleCategoryTag(ex.id),
      active: activeId === ex.id,
      attrs: {
        'data-action': 'load-example',
        'data-example-id': ex.id,
        'data-testid': `example-${ex.id}`
      }
    }));
    return `
      <div class="s2-example-switcher" data-testid="example-switcher" role="group" aria-label="Example apps">
        ${templatePickerHtml({
          id: 's2-templates',
          label: 'Example App',
          activeLabel: exampleShortTitle(active?.id || '', active?.title || ''),
          testId: 'example-switcher-picker',
          btnClass: 's2-btn s2-btn-ghost',
          items
        })}
      </div>`;
  }

  function toolsMenuItems() {
    const taskId =
      (selection?.type === 'task' && selection.id) ||
      spec?.tasks?.find((t) => t.status !== 'done')?.id ||
      spec?.tasks?.[0]?.id ||
      '';
    const screenId = activeScreenId || spec?.screens?.[0]?.id || '';
    return [
      {
        title: 'New Spec 2.0',
        subtitle: 'Start a fresh Spec 2.0 from your product idea',
        icon: TOOLBAR_ICONS.spark,
        testId: 'new-spec-btn',
        attrs: { 'data-action': 'open-new-spec' }
      },
      ...(viewerCanEdit()
        ? [
            {
              title: 'Redesign this screen',
              subtitle: 'Redraw the current screen mockup from your Spec',
              icon: TOOLBAR_ICONS.refresh,
              testId: 'tools-regenerate-wireframe',
              attrs: {
                'data-action': 'confirm-redesign-wireframe',
                'data-screen-id': screenId
              }
            }
          ]
        : []),
      {
        title: 'Generate Launch & Marketing',
        subtitle: 'Create or refresh audience, pitch, channels, and launch checklist',
        icon: TOOLBAR_ICONS.megaphone,
        testId: 'tools-generate-gtm',
        attrs: { 'data-action': 'generate-gtm' }
      },
      {
        title: 'Browse Example Apps',
        subtitle: 'Switch between demo Spec 2.0 product examples',
        icon: TOOLBAR_ICONS.grid,
        testId: 'tools-browse-templates',
        attrs: { 'data-action': 'focus-templates' }
      },
      {
        title: 'Ask AI',
        subtitle: 'Ask questions about this Spec — never edits your plan',
        icon: TOOLBAR_ICONS.spark,
        testId: 'tools-ask-ai',
        attrs: { 'data-action': 'open-ask-ai' }
      },
      {
        title: 'Copy for my coding tool',
        subtitle: 'Copy a ready-to-paste brief for the selected or next task',
        icon: TOOLBAR_ICONS.brief,
        testId: 'tools-copy-agent-brief',
        attrs: {
          'data-action': 'copy-agent-brief',
          'data-task-id': taskId
        }
      }
    ];
  }

  function toolsMenuHtml() {
    return toolbarMenuHtml({
      id: 'tools-menu',
      label: 'Tools',
      testId: 'tools-menu-toggle',
      btnClass: 's2-btn s2-btn-ghost',
      items: toolsMenuItems()
    });
  }

  function clientBriefHref() {
    if (boot.wizardPreview || isWizardPreview) {
      return '/pages/spec-brief.html?preview=wizard';
    }
    if (boot.exampleId) {
      return `/pages/spec-brief.html?example=${encodeURIComponent(boot.exampleId)}`;
    }
    const id = String(spec?.id || boot.specId || '').trim();
    if (id && boot.demo && !options.params?.get?.('id') && !boot.shareToken) {
      // Demo / catalog mode — prefer example query for offline brief rendering.
      return `/pages/spec-brief.html?example=${encodeURIComponent(id)}`;
    }
    if (id && id !== 'wizard-preview') {
      return `/pages/spec-brief.html?id=${encodeURIComponent(id)}`;
    }
    return '/pages/spec-brief.html?example=loyalcart';
  }

  function exportMenuItems() {
    /** @type {import('../../brand/toolbar-menu.js?v=20261228c').ToolbarMenuItem[]} */
    const items = [
      {
        title: 'Open in Workspace',
        subtitle: 'Continue building in your Workspace',
        icon: TOOLBAR_ICONS.view,
        tag: 'a',
        href: workspaceHref(),
        testId: 'export-open-workspace',
        attrs: { 'data-action': 'open-control-plane' }
      }
    ];
    if (showShareButton()) {
      items.push({
        title: shareBusy ? 'Creating Share Link…' : 'Share Link',
        subtitle: isPreviewOrDemoShare()
          ? 'Sign in free to save this Spec and generate a shareable read-only link'
          : 'Copy a read-only link anyone can open — no sign-in required',
        icon: TOOLBAR_ICONS.share,
        testId: 'export-share-link',
        attrs: { 'data-action': 'share-link', disabled: shareBusy ? true : null }
      });
    }
    items.push(
      {
        title: 'Client / Freelancer Brief (PDF)',
        subtitle: 'Clean printable brief for quotes, clients, and developers',
        icon: TOOLBAR_ICONS.brief,
        tag: 'a',
        href: clientBriefHref(),
        testId: 'export-client-brief',
        attrs: { 'data-action': 'open-client-brief', target: '_blank', rel: 'noopener' }
      },
      {
        title: 'Copy for my coding tool',
        subtitle: 'Download-ready text for Cursor, Claude Code, or Codex',
        icon: TOOLBAR_ICONS.copy,
        testId: 'export-copy-agent-brief',
        attrs: {
          'data-action': 'copy-agent-brief',
          'data-task-id':
            (selection?.type === 'task' && selection.id) ||
            spec?.tasks?.find((t) => t.status !== 'done')?.id ||
            spec?.tasks?.[0]?.id ||
            ''
        }
      }
    );
    return items;
  }

  function exportMenuCallout() {
    return {
      text: 'Want unlimited specs & ongoing AI updates? Pro is $1.99/mo',
      href: '/pages/pricing.html',
      cta: 'Upgrade to Pro — $1.99/mo',
      testId: 'export-pro-callout',
      ctaTestId: 'export-pro-cta',
      surface: 'spec-export'
    };
  }

  function exportMenuHtml() {
    return toolbarMenuHtml({
      id: 'export-menu',
      label: 'Export / Sync',
      testId: 'export-menu-toggle',
      btnClass: 's2-btn s2-btn-ghost',
      items: exportMenuItems(),
      callout: exportMenuCallout()
    });
  }

  function isExampleView() {
    return currentViewMode() === 'example' || currentViewMode() === 'share';
  }

  function isPreviewView() {
    return currentViewMode() === 'preview';
  }

  /** Combined Tools + Export on narrow viewports so Open Workspace is not clipped. */
  function moreMenuHtml() {
    const baseItems = [...toolsMenuItems(), ...exportMenuItems()];
    // On example phones, Open Workspace lives in Menu so the logo row stays short.
    if (isExampleView()) {
      const already = baseItems.some(
        (item) => item.testId === 'export-open-workspace' || item.testId === 'top-open-workspace'
      );
      if (!already) {
        baseItems.unshift({
          title: 'Open Workspace',
          subtitle: 'Continue building in your Workspace',
          icon: TOOLBAR_ICONS.view,
          tag: 'a',
          href: workspaceHref(),
          testId: 'top-open-workspace',
          attrs: { 'data-action': 'open-control-plane' }
        });
      }
    }
    const items = baseItems.map((item) => {
      const next = { ...item };
      if (next.testId) next.testId = `more-${next.testId}`;
      const attrs = { ...(next.attrs || {}) };
      // Keep data-action hooks; drop duplicate testids that collide with desktop menus.
      if (attrs['data-testid']) attrs['data-testid'] = `more-${attrs['data-testid']}`;
      next.attrs = attrs;
      return next;
    });
    const callout = {
      ...exportMenuCallout(),
      testId: 'more-export-pro-callout',
      ctaTestId: 'more-export-pro-cta'
    };
    return toolbarMenuHtml({
      id: 'more-menu',
      label: 'Menu',
      testId: 'more-menu-toggle',
      btnClass: 's2-btn s2-btn-ghost',
      items,
      callout
    });
  }

  function sharedBannerHtml() {
    if (!isSharedReadOnly) return '';
    return `
      <div class="s2-shared-banner" data-testid="shared-readonly-banner" role="status">
        <div>
          <strong>Shared Spec (view only)</strong>
          <p class="s2-muted" style="margin:0.25rem 0 0;">You’re viewing a shared Spec. Editing is turned off — Ask AI still works.</p>
        </div>
        <a class="s2-btn s2-btn-primary" href="/pages/new-spec.html" data-testid="shared-create-own">Create Your Own Spec</a>
      </div>`;
  }

  function fallbackBannerHtml() {
    if (isSharedReadOnly) return sharedBannerHtml();
    if (!notFoundFallback) return '';
    return `
      <div class="s2-fallback-banner" data-testid="spec-not-found-banner" role="status">
        <div>
          <strong>This Spec isn’t available — showing an example instead</strong>
          <p class="s2-muted" style="margin:0.25rem 0 0;">Sign in if you expected a saved Spec, or start a new one.</p>
        </div>
        <div class="s2-fallback-banner__actions">
          <button type="button" class="s2-btn s2-btn-primary" data-action="sign-in" data-testid="banner-sign-in">Sign In</button>
          <button type="button" class="s2-btn s2-btn-ghost" data-action="focus-templates" data-testid="banner-templates">Templates</button>
        </div>
      </div>`;
  }

  function modalHtml() {
    if (redesignConfirmOpen) return redesignConfirmModalHtml();
    if (!modalOpen) return '';
    if (modalMode === 'share-preview') {
      return `
      <div class="s2-modal" data-testid="share-preview-modal" role="dialog" aria-modal="true" aria-labelledby="s2-share-preview-title">
        <div class="s2-modal__dialog">
          <header class="s2-modal__header">
            <h2 id="s2-share-preview-title">Share this Spec</h2>
            <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
          </header>
          <div class="s2-modal__body" data-testid="share-preview-body">
            <p>Sign in free (takes 10 seconds) to save this Spec and generate a shareable read-only link for your developer or client.</p>
            <footer class="s2-modal__footer s2-modal__footer--stack">
              <a class="s2-btn s2-btn-primary" href="/pages/auth.html" data-testid="share-preview-sign-in">Sign In &amp; Save</a>
              <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Not now</button>
            </footer>
          </div>
        </div>
      </div>`;
    }
    if (modalMode === 'screen' || modalMode === 'integration' || modalMode === 'feature') {
      return renderQuickAddModalHtml(modalMode, {
        busy: generateBusy,
        selectedPreset: integrationPresetId,
        customServiceName: customServiceName
      });
    }
    if (modalMode === 'signin') {
      return `
      <div class="s2-modal" data-testid="new-spec-modal" role="dialog" aria-modal="true" aria-labelledby="s2-new-spec-title">
        <div class="s2-modal__dialog">
          <header class="s2-modal__header">
            <h2 id="s2-new-spec-title">Sign in to generate</h2>
            <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
          </header>
          <div class="s2-modal__body" data-testid="new-spec-signin-banner">
            <p class="s2-signin-banner__lead">Sign in to generate your live AI Spec 2.0</p>
            <p class="s2-muted">Live generation needs your Specifys account. Or try an honest interactive preview tailored to your idea — never a silent Pipeflow CRM clone.</p>
            <footer class="s2-modal__footer s2-modal__footer--stack">
              <button type="button" class="s2-btn s2-btn-primary" data-action="sign-in" data-testid="new-spec-sign-in">Sign In</button>
              <button type="button" class="s2-btn s2-btn-ghost" data-action="try-preview" data-testid="try-interactive-preview">
                Try Interactive Preview
              </button>
              <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
            </footer>
          </div>
        </div>
      </div>`;
    }
    return `
      <div class="s2-modal" data-testid="new-spec-modal" role="dialog" aria-modal="true" aria-labelledby="s2-new-spec-title">
        <div class="s2-modal__dialog">
          <header class="s2-modal__header">
            <h2 id="s2-new-spec-title">New Spec 2.0</h2>
            <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
          </header>
          <form class="s2-modal__body" data-action="submit-new-spec" novalidate>
            <label class="s2-field">
              <span>Product idea</span>
              <textarea name="idea" rows="4" required minlength="${MIN_NEW_SPEC_IDEA_LENGTH}" placeholder="Describe the product you want to specify…" data-testid="new-spec-idea">${escapeHtml(pendingNewSpec?.idea || '')}</textarea>
              ${
                modalValidationError
                  ? `<p class="s2-field-error" data-testid="new-spec-validation">${escapeHtml(modalValidationError)}</p>`
                  : ''
              }
            </label>
            <label class="s2-field">
              <span>Title (optional)</span>
              <input type="text" name="title" placeholder="e.g. LaunchPad CRM" data-testid="new-spec-title-input" value="${escapeHtml(pendingNewSpec?.title || '')}" />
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
    const tabs = TABS.map((tab) => {
      const badge = tab.badge
        ? `<span class="s2-tab-badge">${escapeHtml(tab.badge)}</span>`
        : '';
      return `<button type="button" class="s2-tab${tab.id === activeTab ? ' is-active' : ''}" data-action="set-tab" data-tab="${tab.id}" role="tab" aria-selected="${tab.id === activeTab ? 'true' : 'false'}"><span class="s2-tab-inner">${tabIconHtml(tab.icon)}<span class="s2-tab-label">${escapeHtml(tab.label)}</span>${badge}</span></button>`;
    }).join('');

    const viewMode = currentViewMode();
    const workspacePrimary = viewMode === 'saved';
    const workspaceClass = workspacePrimary ? 's2-btn s2-btn-primary' : 's2-btn s2-btn-ghost';
    root.innerHTML = `
      <div class="s2-app" data-testid="spec-v2-app" data-view-mode="${escapeHtml(viewMode)}">
        <header class="s2-topbar" data-testid="spec-v2-toolbar">
          <div class="s2-brand-block">
            ${brandLockupHtml({ className: 's2-brand-lockup', testId: 'spec-v2-brand' })}
            <div class="s2-brand-context">
              <div class="s2-title-slot" data-role="title-slot">
                <p class="s2-page-sub" data-role="spec-title">Loading…</p>
              </div>
              <span class="s2-status-pill" data-role="source-pill" data-testid="spec-source" hidden></span>
              <span class="s2-meta-id" data-role="spec-id" data-testid="spec-id" hidden></span>
            </div>
          </div>
          <div class="s2-topbar-meta">
            <div class="s2-menus-desktop" data-role="menus-desktop">
              <div data-role="tools-menu-slot">${toolsMenuHtml()}</div>
              <div data-role="export-menu-slot">${exportMenuHtml()}</div>
            </div>
            <div class="s2-menus-mobile" data-role="menus-mobile">
              <div data-role="more-menu-slot">${moreMenuHtml()}</div>
            </div>
            <div class="s2-auth-slot" data-role="auth-slot">${authControlsHtml()}</div>
            <a class="${workspaceClass}" data-action="open-control-plane" data-testid="top-open-workspace" href="${escapeHtml(workspaceHref())}">Open Workspace</a>
          </div>
        </header>
        <div data-role="fallback-slot">${fallbackBannerHtml()}</div>
        <div data-role="preview-save-slot">${previewSaveHtml()}</div>
        <div class="s2-subheader" data-testid="spec-subheader">
          ${exampleSwitcherHtml()}
          <div class="s2-subheader-actions" data-role="viewer-actions-slot">
            ${renderViewerActionsHtml({
              mode: currentViewMode(),
              canEdit: viewerCanEdit(),
              showCreateOwn: showCreateOwnSpec(currentViewMode()),
              showShare: showShareButton(),
              shareBusy,
              addMenuOpen
            })}
          </div>
        </div>
        <div class="s2-tabs-shell" data-role="tabs-shell" data-testid="spec-tabs-shell">
          <nav class="s2-tabs" role="tablist" aria-label="Spec views" data-testid="spec-tabs">${tabs}</nav>
        </div>
        <div class="s2-main" data-role="main" role="tabpanel" data-testid="spec-v2-main"></div>
        <div data-role="feedback-slot" data-testid="spec-feedback-slot"></div>
        <div class="s2-toast" data-role="toast" data-testid="spec-v2-toast" hidden></div>
        <div data-role="modal-slot">${modalHtml()}</div>
      </div>
    `;
  }

  function authControlsHtml() {
    const previewMode = Boolean(isWizardPreview || boot.wizardPreview || spec?.preview);
    return renderAuthControlsHtml(authUser, {
      signInLabel: !authUser && previewMode ? 'Sign in to save' : 'Sign In',
      signInPrimary: !authUser && previewMode
    });
  }

  function showToast(message, durationMs = 2200) {
    const toast = qs(root, '[data-role="toast"]');
    if (!toast) return;
    toast.hidden = false;
    toast.textContent = message;
    const ms = Math.max(1200, Number(durationMs) || 2200);
    globalThis.setTimeout?.(() => {
      toast.hidden = true;
    }, ms);
  }

  function syncHighlights() {
    if (!spec) return;
    const linked = resolveLinkedIds(spec, selection);
    applyHighlights(root, linked);
  }

  function maybeContextualAdd(kind) {
    if (!viewerCanEdit()) return '';
    return renderContextualAddCta(kind);
  }

  function redesignConfirmModalHtml() {
    if (!redesignConfirmOpen) return '';
    return `
      <div class="s2-modal" data-testid="redesign-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="s2-redesign-title">
        <div class="s2-modal__dialog">
          <header class="s2-modal__header">
            <h2 id="s2-redesign-title">Redesign this screen?</h2>
            <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
          </header>
          <div class="s2-modal__body">
            <p>This redraws the screen mockup from your Spec. Your screen name, goals, and labels stay the same — only the layout preview refreshes.</p>
            <footer class="s2-modal__footer">
              <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
              <button type="button" class="s2-btn s2-btn-primary" data-action="regenerate-wireframe" data-screen-id="${escapeHtml(redesignScreenId || '')}" data-testid="confirm-redesign">Redesign screen</button>
            </footer>
          </div>
        </div>
      </div>`;
  }

  function renderOverview() {
    return [
      renderBriefHtml(spec.brief, {
        canEdit: viewerCanEdit(),
        requirements: spec.requirements || [],
        screens: spec.screens || []
      }),
      maybeContextualAdd('feature'),
      renderRequirementsHtml(spec.requirements, {
        query: reqQuery,
        status: reqStatus,
        selectedId: selection?.type === 'requirement' ? selection.id : null,
        screenNames: Object.fromEntries(
          (spec.screens || []).map((s) => [s.id, s.name || s.title || s.id]).filter(([id]) => id)
        ),
        taskNames: Object.fromEntries(
          (spec.tasks || []).map((t) => [t.id, t.title || t.name || t.id]).filter(([id]) => id)
        ),
        apiNames: Object.fromEntries(
          (spec.apis || [])
            .map((a) => [a.id, a.summary || a.name || `${a.method || ''} ${a.path || ''}`.trim() || a.id])
            .filter(([id]) => id)
        )
      }),
      renderScreenMapHtml(spec, selectedScreen()?.id || null)
    ].join('');
  }

  function renderSystemView() {
    return [
      renderArchitectureHtml(spec.architecture, spec.dataModels),
      // Integrations section already includes one + Add Integration CTA.
      renderIntegrationsHtml(spec.integrations || []),
      renderApiExplorerHtml(spec.apis, {
        query: apiQuery,
        method: apiMethod,
        selectedId: selection?.type === 'api' ? selection.id : null
      })
    ].join('');
  }

  function renderActive() {
    if (!spec) {
      return '<p class="s2-empty">Unable to load Spec 2.0 document.</p>';
    }
    switch (activeTab) {
      case 'wireframes':
        return [
          maybeContextualAdd('screen'),
          renderWireframeHtml(selectedScreen(), wireframeState, selectedRequirement(), {
            regenerating: wireframeBusy,
            screens: spec.screens || [],
            canEdit: viewerCanEdit(),
            advancedOpen
          })
        ].join('');
      case 'system':
      case 'architecture':
      case 'api':
        return renderSystemView();
      case 'requirements':
        return renderOverview();
      case 'tasks':
        return renderTasksHtml(spec.tasks, {
          selectedId: selection?.type === 'task' ? selection.id : null,
          specId: spec.id,
          workspaceHref: workspaceHref()
        });
      case 'gtm': {
        const exampleLike = isExampleView();
        const previewLike = isPreviewView() || isWizardPreview || boot.wizardPreview;
        return renderGtmAddonHtml(resolveGoToMarket(spec), {
          busy: gtmBusy,
          source: exampleLike
            ? ''
            : previewLike
              ? resolveGtmSourceLabel(spec, 'generated')
              : sourceLabel,
          showSource: !exampleLike && Boolean(sourceLabel || previewLike),
          showRefresh: !exampleLike,
          checked: launchChecks,
          launchChecklist: spec?.gtm?.launchChecklist || spec?.goToMarket?.launchChecklist
        });
      }
      case 'ask':
        return renderAskAiHtml(spec, {
          question: askQuestion,
          answer: askAnswer,
          busy: askBusy,
          suggestedFollowUps: askFollowUps,
          readOnly: true
        });
      case 'overview':
      default:
        return renderOverview();
    }
  }

  /**
   * Prefer adapted goToMarket; fall back to wizard `gtm` shape.
   * @param {object|null} doc
   */
  function resolveGoToMarket(doc) {
    if (!doc) return null;
    if (doc.goToMarket) return doc.goToMarket;
    if (doc.gtm) return adaptGoToMarket(doc.gtm) || doc.gtm;
    return null;
  }

  /** Full-width preview save banner removed — sign-in lives once in the header. */
  function previewBannerHtml() {
    return '';
  }

  let previewSaveBusy = false;
  let previewSaveSaving = false;

  function previewScope() {
    return {
      userId: authUser?.uid || '',
      previewId: String(spec?.previewId || spec?.metadata?.previewId || '').trim()
    };
  }

  function previewSaveHtml() {
    if (!isWizardPreview && !boot.wizardPreview) return '';
    const limit = readSaveLimit(previewScope());
    return previewSaveStatusHtml({
      saving: previewSaveSaving,
      limit: previewSaveSaving ? false : limit,
      error: previewSaveSaving ? '' : readSaveError()
    });
  }

  async function saveSignedInPreview({ force = false } = {}) {
    if (!isWizardPreview || !authUser || previewSaveBusy) return;
    const scope = previewScope();
    // Free-limit for this account+preview: do not POST again unless they can save now
    // (credits/plan read) or they pressed Save again.
    if (!force && readSaveLimit(scope)) {
      const token = await getAuthToken().catch(() => '');
      const canSave = await accountCanSavePreview({ token });
      if (!canSave) {
        paint();
        return;
      }
      clearSaveLimit();
    }
    if (force) clearSaveLimit();
    previewSaveBusy = true;
    previewSaveSaving = true;
    paint();
    if (spec) persistWizardPreviewSpec(spec);
    const token = await getAuthToken().catch(() => '');
    const saved = await saveWizardPreview({ token, userId: authUser.uid });
    previewSaveBusy = false;
    previewSaveSaving = false;
    if (saved.ok) {
      globalThis.location?.assign?.(saved.viewerUrl);
      return;
    }
    paint();
  }

  function canPersistQuickAdd() {
    return Boolean(
      isPersistedSpec &&
        authUser &&
        resolvedSpecId() &&
        !isWizardPreview &&
        !boot.demo &&
        !isSharedReadOnly
    );
  }

  function absoluteShareUrl(shareUrl) {
    const path = String(shareUrl || '').trim();
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    const origin =
      (typeof globalThis.location !== 'undefined' && globalThis.location.origin) ||
      'https://www.specifys-ai.com';
    return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
  }

  async function onShareLink() {
    if (isSharedReadOnly || shareBusy) return;
    // Preview / demo: discoverability modal — sign in to save & share.
    if (isPreviewOrDemoShare()) {
      modalOpen = true;
      modalMode = 'share-preview';
      paint();
      return;
    }
    const id = resolvedSpecId();
    if (!isPersistedSpec || !id) return;
    shareBusy = true;
    paint();
    try {
      const result = await api.createShareLink(id);
      const fullUrl = absoluteShareUrl(
        result.shareUrl ||
          (result.shareToken
            ? `/pages/spec-v2.html?share=${encodeURIComponent(result.shareToken)}`
            : '')
      );
      if (!fullUrl) {
        showToast('Could not create share link');
        return;
      }
      let copied = false;
      try {
        if (globalThis.navigator?.clipboard?.writeText) {
          await globalThis.navigator.clipboard.writeText(fullUrl);
          copied = true;
        }
      } catch {
        copied = false;
      }
      showToast(
        copied
          ? `Share link copied — ${fullUrl}`
          : `Share link (copy manually): ${fullUrl}`,
        6000
      );
    } catch {
      showToast('Could not create share link — try again');
    } finally {
      shareBusy = false;
      paint();
    }
  }

  function syncTabsFade() {
    const tabs = qs(root, '[data-testid="spec-tabs"]');
    const shell = qs(root, '[data-role="tabs-shell"]');
    if (!tabs || !shell) return;
    const maxScroll = Math.max(0, tabs.scrollWidth - tabs.clientWidth);
    const canScroll = maxScroll > 2;
    shell.classList.toggle('is-scrollable', canScroll);
    shell.classList.toggle('is-at-start', !canScroll || tabs.scrollLeft <= 1);
    shell.classList.toggle('is-at-end', !canScroll || tabs.scrollLeft >= maxScroll - 1);
  }

  function syncTabsChrome() {
    const tabs = qs(root, '[data-testid="spec-tabs"]');
    if (!tabs) return;
    if (!tabs.dataset.tabsChromeBound) {
      tabs.dataset.tabsChromeBound = '1';
      tabs.addEventListener('scroll', () => syncTabsFade(), { passive: true });
      globalThis.addEventListener?.('resize', () => {
        const active = qs(tabs, '.s2-tab.is-active');
        active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest', behavior: 'auto' });
        syncTabsFade();
      });
    }
    const active = qs(tabs, '.s2-tab.is-active');
    if (active && typeof active.scrollIntoView === 'function') {
      try {
        active.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'auto' });
      } catch {
        /* ignore */
      }
    }
    syncTabsFade();
  }

  function paint() {
    const titleSlot = qs(root, '[data-role="title-slot"]');
    const sourcePill = qs(root, '[data-role="source-pill"]');
    const specIdEl = qs(root, '[data-role="spec-id"]');
    const fallbackSlot = qs(root, '[data-role="fallback-slot"]');
    const authSlot = qs(root, '[data-role="auth-slot"]');
    const main = qs(root, '[data-role="main"]');
    const modalSlot = qs(root, '[data-role="modal-slot"]');
    const topWorkspace = qs(root, '[data-testid="top-open-workspace"]');
    const actionsSlot = qs(root, '[data-role="viewer-actions-slot"]');

    if (titleSlot) {
      setHtmlIfChanged(
        titleSlot,
        renderSpecTitleHtml(spec, {
          canRename: viewerCanEdit(),
          editing: renameEditing,
          draft: renameDraft || displayAppName(spec)
        })
      );
    }
    if (sourcePill) {
      if (isSharedReadOnly) {
        sourcePill.hidden = false;
        sourcePill.textContent = 'Shared';
      } else if (isWizardPreview || spec?.preview) {
        sourcePill.hidden = false;
        sourcePill.textContent = 'Preview';
      } else if (sourceLabel === 'api' || isPersistedSpec) {
        sourcePill.hidden = true;
        sourcePill.textContent = '';
      } else {
        sourcePill.hidden = false;
        sourcePill.textContent = 'Demo';
      }
    }
    if (specIdEl) {
      const id = spec?.id || '';
      specIdEl.textContent = id;
      specIdEl.hidden = true;
    }
    if (topWorkspace) topWorkspace.setAttribute('href', workspaceHref());
    if (authSlot) setHtmlIfChanged(authSlot, authControlsHtml());
    if (fallbackSlot) setHtmlIfChanged(fallbackSlot, fallbackBannerHtml());
    const previewSaveSlot = qs(root, '[data-role="preview-save-slot"]');
    if (previewSaveSlot) setHtmlIfChanged(previewSaveSlot, previewSaveHtml());
    if (modalSlot) setHtmlIfChanged(modalSlot, modalHtml());

    const toolsSlot = qs(root, '[data-role="tools-menu-slot"]');
    if (toolsSlot) setHtmlIfChanged(toolsSlot, toolsMenuHtml());
    const exportSlot = qs(root, '[data-role="export-menu-slot"]');
    if (exportSlot) setHtmlIfChanged(exportSlot, exportMenuHtml());
    const moreSlot = qs(root, '[data-role="more-menu-slot"]');
    if (moreSlot) setHtmlIfChanged(moreSlot, moreMenuHtml());
    for (const exportWorkspace of root.querySelectorAll?.('[data-testid="export-open-workspace"]') ||
      []) {
      exportWorkspace.setAttribute('href', workspaceHref());
    }

    const switcher = qs(root, '[data-testid="example-switcher"]');
    if (switcher) {
      const html = exampleSwitcherHtml();
      if (html) {
        const wrap = globalThis.document?.createElement?.('div');
        if (wrap) {
          wrap.innerHTML = html.trim();
          const next = wrap.firstElementChild;
          if (next) switcher.replaceWith(next);
        }
      } else {
        switcher.remove();
      }
    }

    if (actionsSlot) {
      setHtmlIfChanged(
        actionsSlot,
        renderViewerActionsHtml({
          mode: currentViewMode(),
          canEdit: viewerCanEdit(),
          showCreateOwn: showCreateOwnSpec(currentViewMode()),
          showShare: showShareButton(),
          shareBusy,
          addMenuOpen
        })
      );
    }

    qsa(root, '.s2-tab').forEach((tab) => {
      const id = tab.getAttribute('data-tab');
      const on = id === activeTab;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    syncTabsChrome();

    if (detachPan) {
      detachPan();
      detachPan = null;
    }
    if (detachArchFit) {
      detachArchFit();
      detachArchFit = null;
    }

    if (main) {
      setHtml(main, renderActive());
      const canvas = qs(main, '[data-pan-root]');
      if (canvas) detachPan = attachMapPan(canvas);
      const archCanvas = qs(main, '.s2-arch-canvas');
      if (archCanvas) detachArchFit = fitArchitectureCanvas(archCanvas);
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
    attachCodeTipBehavior(root);
    maybeStartTour();
  }

  /**
   * Switch tabs for the tour without journey / Spec V2 view telemetry.
   * @param {string} tabId
   */
  function setTabSilent(tabId) {
    activeTab = resolveTabId(tabId || 'overview');
    if (activeTab === 'wireframes') ensureWireframeSelection();
    paint();
  }

  function buildTour() {
    return createFirstRunTour({
      root: globalThis.document || root,
      storage: typeof localStorage !== 'undefined' ? localStorage : null,
      getTab: () => activeTab,
      setTab: setTabSilent
    });
  }

  function maybeStartTour() {
    if (tourBooted) return;
    if (!spec) return;
    const mode = currentViewMode();
    if (!tour) {
      tour = buildTour();
    }
    tourBooted = true;
    // Auto-start only for first wizard preview in this browser.
    globalThis.setTimeout?.(() => {
      try {
        tour?.start?.({ mode });
      } catch {
        /* never block the page */
      }
    }, 400);
  }

  async function onRenameCommit() {
    if (!viewerCanEdit() || !spec) return;
    const input = qs(root, '[data-testid="rename-input"]');
    const nextName = String(input?.value ?? renameDraft ?? '').trim();
    if (!nextName) {
      showToast('Enter a name for your app');
      return;
    }
    if (canPersistQuickAdd()) {
      generateBusy = true;
      paint();
      const result = await persistQuickAdd({ kind: 'rename', name: nextName });
      generateBusy = false;
      if (result?.specV2) {
        renameEditing = false;
        renameDraft = '';
        paint();
        showToast(`Renamed to ${displayAppName(spec)}`);
        return;
      }
      paint();
      return;
    }
    spec = applyLocalRename(spec, nextName);
    if (spec.meta) {
      spec = {
        ...spec,
        meta: { ...spec.meta, nameSuggested: false }
      };
    }
    api.seedCache(spec);
    persistWizardPreviewSpec(spec);
    renameEditing = false;
    renameDraft = '';
    paint();
    showToast(`Renamed to ${displayAppName(spec)}`);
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
    showToast(
      result.source === 'demo'
        ? 'Launch & Marketing plan ready (demo)'
        : 'Launch & Marketing plan ready'
    );
  }

  function ensureIntegrationsArray() {
    if (!spec) return;
    if (!Array.isArray(spec.integrations)) {
      spec = { ...spec, integrations: [] };
    }
  }

  function localAskFallback(question) {
    return normalizeAskAiAnswer(answerSpecQuestion(spec, question), question);
  }

  async function runAskAi(question) {
    const q = String(question || '').trim();
    if (!q || !spec) return;
    askQuestion = q;
    askBusy = true;
    askAnswer = null;
    askFollowUps = [];
    activeTab = 'ask';
    paint();

    trackJourneyStepAsync('ask_ai_used', {
      meta: {
        preview: isWizardPreview || Boolean(spec.preview),
        surface: 'spec-v2'
      },
      getAuthToken
    });

    try {
      // Saved Specs must hit /api/v2/spec/<specId>/ask-ai — never the demo path.
      const liveId = isPersistedSpec ? resolvedSpecId() : null;
      const specId = liveId || 'demo';
      const result = await api.askAi(specId, {
        question: q,
        specV2: spec
      });
      askAnswer = normalizeAskAiAnswer(result?.answer, q) || localAskFallback(q);
      askFollowUps = Array.isArray(result?.suggestedFollowUps)
        ? result.suggestedFollowUps.map((s) => String(s)).filter(Boolean)
        : [];
    } catch {
      // Ask AI NEVER fails — seamless local grounded responder.
      askAnswer = localAskFallback(q);
      askFollowUps = [
        'Which screen should we build first?',
        'What is the biggest technical risk in this plan?'
      ];
    }

    askBusy = false;
    paint();
  }

  function trackQuickAdd(kind) {
    // Not a journey step — keep legacy funnel reporting.
    trackFunnelEventAsync('quick_add_used', {
      specId: isPersistedSpec ? resolvedSpecId() || undefined : undefined,
      meta: { kind, persisted: canPersistQuickAdd() }
    });
  }

  async function persistQuickAdd(body) {
    const id = resolvedSpecId();
    if (!canPersistQuickAdd() || !id) return null;
    try {
      const result = await api.quickAdd(id, body);
      if (result?.specV2) {
        const nextId =
          result.specV2.id ||
          result.specId ||
          id;
        spec = {
          ...result.specV2,
          id: nextId,
          integrations: Array.isArray(result.specV2.integrations)
            ? result.specV2.integrations
            : spec.integrations || []
        };
        if (result.specV2.checklistState || result.specV2.gtm?.launchChecklist) {
          launchChecks = {
            ...launchChecks,
            ...hydrateLaunchChecksFromSpec(result.specV2)
          };
        }
        api.seedCache(spec);
      }
      return result;
    } catch (err) {
      const detail = err?.message ? String(err.message) : 'try again';
      showToast(`Could not save Quick-Add — ${detail}`);
      return null;
    }
  }

  async function onAddScreen(form) {
    if (!spec || !form) return;
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const purpose = String(data.get('purpose') || '').trim();
    if (!name || !purpose) {
      showToast('Please fill in both fields');
      return;
    }
    ensureIntegrationsArray();
    trackQuickAdd('screen');

    if (canPersistQuickAdd()) {
      generateBusy = true;
      paint();
      const result = await persistQuickAdd({ kind: 'screen', name, purpose });
      generateBusy = false;
      if (result?.specV2) {
        const added =
          result.addedItem ||
          (spec.screens || [])[Math.max(0, (spec.screens || []).length - 1)];
        activeScreenId = added?.id || activeScreenId;
        if (added?.id) selection = { type: 'screen', id: added.id };
        activeTab = 'wireframes';
        modalOpen = false;
        modalMode = 'form';
        paint();
        showToast(`Added ${added?.id || 'screen'}${added?.name ? ` — ${added.name}` : ''}`);
        return;
      }
      // Persist failed — honest toast already shown; do not pretend it saved.
      paint();
      return;
    }

    spec = addScreenToSpec(spec, { name, purpose });
    api.seedCache(spec);
    persistWizardPreviewSpec(spec);
    const added = spec.screens[spec.screens.length - 1];
    activeScreenId = added.id;
    selection = { type: 'screen', id: added.id };
    activeTab = 'wireframes';
    modalOpen = false;
    modalMode = 'form';
    paint();
    showToast(`Added ${added.id} — ${added.name}`);
  }

  async function onAddIntegration(form) {
    if (!spec || !form) return;
    const data = new FormData(form);
    const presetId = String(data.get('presetId') || integrationPresetId || 'stripe');
    const purpose = String(data.get('purpose') || '').trim();
    const customName = String(data.get('customName') || customServiceName || '').trim();
    if (!purpose) {
      showToast('Describe what this integration should do');
      return;
    }
    if (presetId === 'custom' && !customName) {
      showToast('Enter a service name (e.g. Shopify)');
      return;
    }
    ensureIntegrationsArray();
    trackQuickAdd('integration');
    const preset = findIntegrationPreset(presetId);
    const displayName = presetId === 'custom' ? customName : preset.label;

    if (canPersistQuickAdd()) {
      generateBusy = true;
      paint();
      const result = await persistQuickAdd({
        kind: 'integration',
        service: presetId === 'custom' ? customName || 'custom' : presetId,
        purpose,
        customName: presetId === 'custom' ? customName : undefined
      });
      generateBusy = false;
      if (result?.specV2) {
        // Offline rename when backend still stores "Custom Service".
        if (presetId === 'custom' && customName && Array.isArray(spec.integrations)) {
          const last = spec.integrations[spec.integrations.length - 1];
          if (last && /custom service/i.test(String(last.name || ''))) {
            last.name = customName;
          }
        }
        activeTab = 'system';
        modalOpen = false;
        modalMode = 'form';
        customServiceName = '';
        paint();
        showToast(`Added ${displayName}`);
        return;
      }
      paint();
      return;
    }

    spec = addIntegrationToSpec(spec, { presetId, purpose, customName });
    api.seedCache(spec);
    persistWizardPreviewSpec(spec);
    const added = spec.integrations[spec.integrations.length - 1];
    activeTab = 'system';
    modalOpen = false;
    modalMode = 'form';
    customServiceName = '';
    paint();
    showToast(`Added ${added.name}`);
  }

  async function onAddFeature(form) {
    if (!spec || !form) return;
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    const priority = String(data.get('priority') || 'must');
    if (!title) {
      showToast('Describe the feature or goal');
      return;
    }
    ensureIntegrationsArray();
    trackQuickAdd('feature');

    if (canPersistQuickAdd()) {
      generateBusy = true;
      paint();
      const result = await persistQuickAdd({
        kind: 'feature',
        title,
        priority: /nice/i.test(priority) ? 'nice' : 'must'
      });
      generateBusy = false;
      if (result?.specV2) {
        const added =
          result.addedItem ||
          (spec.requirements || [])[Math.max(0, (spec.requirements || []).length - 1)];
        if (added?.id) selection = { type: 'requirement', id: added.id };
        activeTab = 'overview';
        modalOpen = false;
        modalMode = 'form';
        paint();
        showToast(`Added ${added?.id || 'feature'}`);
        return;
      }
      paint();
      return;
    }

    spec = addFeatureToSpec(spec, { title, priority });
    api.seedCache(spec);
    persistWizardPreviewSpec(spec);
    const added = spec.requirements[spec.requirements.length - 1];
    selection = { type: 'requirement', id: added.id };
    activeTab = 'overview';
    modalOpen = false;
    modalMode = 'form';
    paint();
    showToast(`Added ${added.id}`);
  }

  async function onToggleLaunchCheck(key, done) {
    launchChecks = { ...launchChecks, [key]: Boolean(done) };
    paint();
    if (!canPersistQuickAdd()) {
      if (isWizardPreview || boot.wizardPreview) {
        spec = {
          ...spec,
          checklistState: { ...(spec.checklistState || {}), [key]: Boolean(done) },
          gtm: {
            ...(spec.gtm || {}),
            checklistState: { ...(spec.gtm?.checklistState || {}), [key]: Boolean(done) }
          },
          goToMarket: {
            ...(spec.goToMarket || {}),
            checklistState: { ...(spec.goToMarket?.checklistState || {}), [key]: Boolean(done) }
          }
        };
        persistWizardPreviewSpec(spec);
      }
      showToast(done ? 'Marked done' : 'Marked to-do');
      return;
    }
    trackQuickAdd('checklist_toggle');
    await persistQuickAdd({
      kind: 'checklist_toggle',
      itemId: key,
      done: Boolean(done)
    });
  }

  async function onRegenerateWireframe(screenId) {
    if (!spec || wireframeBusy || !viewerCanEdit()) return;
    const id = screenId || redesignScreenId || selectedScreen()?.id;
    if (!id) return;
    redesignConfirmOpen = false;
    redesignScreenId = null;
    wireframeBusy = true;
    paint();
    const result = await api.regenerateWireframe(spec.id, id);
    spec = {
      ...spec,
      screens: (spec.screens || []).map((s) => (s.id === id ? { ...s, wireframe: result.wireframe } : s))
    };
    api.seedCache(spec);
    persistWizardPreviewSpec(spec);
    wireframeBusy = false;
    paint();
    showToast(result.source === 'demo' ? 'Screen redesigned (demo)' : 'Screen redesigned');
  }

  async function runGenerateSpec({ idea, title }, { previewOnly = false } = {}) {
    if (generateBusy || !idea) return;
    generateBusy = true;
    paint();
    const result = previewOnly
      ? await api.generateSpec({ idea, title: title || undefined })
      : await api.generateSpec({ idea, title: title || undefined });
    // When signed out we only reach here via Try Interactive Preview (forceDemo or offline).
    spec = result.spec;
    sourceLabel = result.source;
    api.seedCache(spec);
    generateBusy = false;
    modalOpen = false;
    modalMode = 'form';
    pendingNewSpec = null;
    activeTab = 'overview';
    selection = null;
    paint();
    showToast(
      result.preview || result.source === 'demo'
        ? 'Interactive preview ready — sign in for live AI'
        : 'Spec generated'
    );
  }

  async function onGenerateSpec(form) {
    if (generateBusy) return;
    const data = new FormData(form);
    const idea = String(data.get('idea') || '').trim();
    const title = String(data.get('title') || '').trim();
    pendingNewSpec = { idea, title };
    if (!idea || idea.length < MIN_NEW_SPEC_IDEA_LENGTH) {
      modalOpen = true;
      modalMode = 'form';
      modalValidationError = `Describe your product in at least ${MIN_NEW_SPEC_IDEA_LENGTH} characters so we can generate a useful Spec.`;
      paint();
      return;
    }
    modalValidationError = '';
    if (!authUser) {
      // Never silently clone Pipeflow — show Sign-In + optional Interactive Preview.
      modalMode = 'signin';
      paint();
      return;
    }
    await runGenerateSpec(pendingNewSpec);
  }

  function loadExample(exampleId) {
    const canonical = canonicalizeProjectId(exampleId) || exampleId;
    const example = getSpecV2Example(canonical) || getSpecV2Example(exampleId);
    const adapted = example
      ? adaptSpecV2Example(example)
      : getWorkspaceTemplateAsSpec(canonical) || getWorkspaceTemplateAsSpec(exampleId);
    if (!adapted) {
      showToast('Example not found');
      return;
    }
    spec = { ...adapted, integrations: Array.isArray(adapted.integrations) ? adapted.integrations : [] };
    notFoundFallback = false;
    requestedMissingId = null;
    sourceLabel = 'demo';
    api.seedCache(spec);
    selection = null;
    wireframeState = 'default';
    activeTab = 'overview';
    launchChecks = {};
    askAnswer = null;
    askFollowUps = [];
    askQuestion = '';
    isWizardPreview = false;
    isPersistedSpec = false;
    const url = new URL(globalThis.location?.href || `http://local/pages/spec-v2.html?id=${canonical}`);
    url.searchParams.set('id', canonical);
    url.searchParams.delete('preview');
    if (boot.demo && !url.searchParams.get('e2e') && !url.searchParams.get('demo')) {
      url.searchParams.set('demo', '1');
    }
    try {
      globalThis.history?.replaceState?.({}, '', url);
    } catch {
      /* ignore */
    }
    paint();
    trackFunnelEventAsync('example_switched', {
      specId: canonical,
      meta: { exampleId: canonical }
    });
    trackSafe(() =>
      telemetry.trackSpecV2Opened({
        spec_id: spec.id,
        example_id: canonical,
        source: 'example'
      })
    );
    showToast(`Loaded ${spec.title}`);
  }

  function onAction(action, target, event) {
    switch (action) {
      case 'set-tab': {
        activeTab = resolveTabId(target.getAttribute('data-tab') || 'overview');
        if (activeTab === 'wireframes') {
          ensureWireframeSelection();
        }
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
        activeScreenId = id;
        selection = { type: 'screen', id };
        activeTab = 'wireframes';
        ensureWireframeSelection();
        paint();
        trackSafe(() =>
          telemetry.trackSpecV2ScreenSelected({ spec_id: spec?.id, screen_id: id })
        );
        break;
      }
      case 'select-requirement': {
        const id = target.getAttribute('data-entity-id');
        selection = { type: 'requirement', id };
        if (activeTab === 'wireframes') {
          trackSafe(() =>
            telemetry.trackSpecV2WireframeReqClicked({
              spec_id: spec?.id,
              req_id: id,
              screen_id: selectedScreen()?.id
            })
          );
        } else {
          activeTab = 'overview';
        }
        paint();
        break;
      }
      case 'select-api': {
        const id =
          target.closest('[data-entity-id]')?.getAttribute('data-entity-id') ||
          target.getAttribute('data-entity-id');
        selection = { type: 'api', id };
        activeTab = 'system';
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
        advancedOpen = true;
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
      case 'generate-gtm':
        onGenerateGtm();
        break;
      case 'confirm-redesign-wireframe':
        if (!viewerCanEdit()) break;
        redesignScreenId =
          target.getAttribute('data-screen-id') || activeScreenId || selectedScreen()?.id;
        redesignConfirmOpen = true;
        addMenuOpen = false;
        paint();
        break;
      case 'regenerate-wireframe':
        onRegenerateWireframe(
          target.getAttribute('data-screen-id') ||
            redesignScreenId ||
            activeScreenId ||
            selectedScreen()?.id
        );
        break;
      case 'toggle-add-menu':
        if (!viewerCanEdit()) break;
        addMenuOpen = !addMenuOpen;
        paint();
        break;
      case 'open-tour':
        try {
          if (!tour) tour = buildTour();
          tour.open();
        } catch {
          showToast('Guide unavailable right now');
        }
        break;
      case 'start-rename':
        if (!viewerCanEdit()) break;
        renameEditing = true;
        renameDraft = displayAppName(spec);
        paint();
        qs(root, '[data-testid="rename-input"]')?.focus?.();
        break;
      case 'commit-rename':
        onRenameCommit();
        break;
      case 'cancel-rename':
        renameEditing = false;
        renameDraft = '';
        paint();
        break;
      case 'toggle-code-tip':
        // Handled by attachCodeTipBehavior — do not preventDefault cascade issues.
        return;
      case 'copy-agent-brief':
        copyAgentBrief(
          target.getAttribute('data-task-id') ||
            (selection?.type === 'task' && selection.id) ||
            spec?.tasks?.find((t) => t.status !== 'done')?.id ||
            spec?.tasks?.[0]?.id
        );
        trackJourneyStepAsync('agents_md_copied', {
          meta: { surface: 'spec-export', kind: 'agent-brief' },
          getAuthToken
        });
        break;
      case 'open-client-brief':
        // Brief opens in a new tab with rel=noopener, which does NOT inherit
        // sessionStorage. Stage a short-lived localStorage handoff of the
        // Spec currently on screen (including rename / Quick-Add edits).
        if ((isWizardPreview || boot.wizardPreview) && spec) {
          const localStore =
            options.localStorage ||
            (typeof localStorage !== 'undefined' ? localStorage : null);
          stageWizardPreviewHandoff(localStore, spec);
        }
        // Anchor navigates; Brief page fires brief_opened.
        return;
      case 'share-link':
        addMenuOpen = false;
        onShareLink();
        break;
      case 'open-new-spec':
        if (isSharedReadOnly) break;
        modalOpen = true;
        modalMode = 'form';
        pendingNewSpec = null;
        modalValidationError = '';
        paint();
        break;
      case 'open-add-screen':
        if (!viewerCanEdit()) break;
        addMenuOpen = false;
        modalOpen = true;
        modalMode = 'screen';
        paint();
        break;
      case 'open-add-integration':
        if (!viewerCanEdit()) break;
        addMenuOpen = false;
        modalOpen = true;
        modalMode = 'integration';
        integrationPresetId = 'stripe';
        customServiceName = '';
        paint();
        break;
      case 'open-add-feature':
        if (!viewerCanEdit()) break;
        addMenuOpen = false;
        modalOpen = true;
        modalMode = 'feature';
        paint();
        break;
      case 'open-ask-ai':
        activeTab = 'ask';
        paint();
        break;
      case 'select-integration-preset': {
        integrationPresetId = target.getAttribute('data-preset-id') || 'stripe';
        if (integrationPresetId !== 'custom') customServiceName = '';
        paint();
        break;
      }
      case 'ask-ai-starter': {
        const starterId = target.getAttribute('data-starter-id') || '';
        runAskAi(starterQuestionText(starterId));
        break;
      }
      case 'ask-ai-followup': {
        const followup = target.getAttribute('data-followup') || target.textContent || '';
        runAskAi(followup);
        break;
      }
      case 'create-own-spec':
        // Allow the anchor to navigate to the Idea Wizard.
        return;
      case 'toggle-launch-check': {
        if (isSharedReadOnly) break;
        const key = target.getAttribute('data-check-key');
        if (key) {
          onToggleLaunchCheck(key, Boolean(target.checked));
        }
        break;
      }
      case 'close-modal':
        modalOpen = false;
        modalMode = 'form';
        modalValidationError = '';
        redesignConfirmOpen = false;
        redesignScreenId = null;
        paint();
        break;
      case 'focus-templates': {
        const switcher = qs(root, '[data-testid="example-switcher"]');
        switcher?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        const pickerToggle = qs(root, '[data-testid="example-switcher-picker-toggle"]');
        if (pickerToggle && pickerToggle.getAttribute('aria-expanded') !== 'true') {
          pickerToggle.click();
        }
        showToast('Pick an example app');
        break;
      }
      case 'sign-in':
        startSignIn();
        break;
      case 'retry-save-preview':
        saveSignedInPreview({ force: true });
        break;
      case 'sign-out':
        signOut().then(() => {
          authUser = null;
          paint();
        });
        break;
      case 'try-preview':
        if (pendingNewSpec?.idea) {
          runGenerateSpec(pendingNewSpec, { previewOnly: true });
        }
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
        trackJourneyStepAsync('workspace_opened', {
          dedupeKey: String(resolvedSpecId() || 'workspace'),
          meta: { surface: 'spec-export', href: workspaceHref() },
          getAuthToken
        });
        // Let the anchor navigate.
        return;
      default:
        break;
    }
    event?.preventDefault?.();
  }

  function ensureWireframeSelection() {
    const screen = selectedScreen() || spec?.screens?.[0];
    if (!screen) return;
    activeScreenId = screen.id;
    if (selection?.type === 'requirement') {
      const stillLinked =
        (screen.requirementIds || []).includes(selection.id) ||
        (screen.wireframe?.components || []).some((c) =>
          (c.requirementIds || []).includes(selection.id)
        );
      if (stillLinked) return;
    }
    const picked = pickLinkedGoalForScreen(screen, spec?.requirements || []);
    if (picked?.id) {
      selection = { type: 'requirement', id: picked.id };
    } else if (selection?.type !== 'screen') {
      selection = { type: 'screen', id: screen.id };
    }
  }

  function bindEvents() {
    bindToolbarMenus(root);

    root.addEventListener('click', (event) => {
      if (
        addMenuOpen &&
        !event.target?.closest?.('[data-testid="add-menu"]') &&
        !event.target?.closest?.('[data-testid="add-menu-toggle"]')
      ) {
        addMenuOpen = false;
        paint();
      }

      const target = event.target?.closest?.('[data-action]');
      if (!target || !root.contains(target)) return;
      const action = target.getAttribute('data-action');
      if (action === 'filter-apis' || action === 'filter-requirements') return;
      if (
        action === 'submit-new-spec' ||
        action === 'submit-add-screen' ||
        action === 'submit-add-integration' ||
        action === 'submit-add-feature' ||
        action === 'submit-ask-ai' ||
        action === 'toggle-launch-check'
      ) {
        return;
      }
      if (
        action === 'open-control-plane' ||
        action === 'create-own-spec' ||
        action === 'open-client-brief'
      ) {
        onAction(action, target, event);
        return;
      }
      onAction(action, target, event);
    });

    root.addEventListener(
      'toggle',
      (event) => {
        if (event.target?.matches?.('[data-testid="screen-advanced"]')) {
          advancedOpen = Boolean(event.target.open);
        }
      },
      true
    );

    root.addEventListener('click', (event) => {
      const cta = event.target?.closest?.('[data-pro-cta]');
      if (!cta || !root.contains(cta)) return;
      trackProCtaJourney({
        surface: cta.getAttribute('data-pro-surface') || 'spec-export',
        href: cta.getAttribute('href') || '/pages/pricing.html',
        getAuthToken
      });
    });

    root.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target?.matches?.('[data-testid="rename-input"]')) {
        event.preventDefault();
        onRenameCommit();
        return;
      }
      if (event.key === 'Escape' && renameEditing) {
        renameEditing = false;
        renameDraft = '';
        paint();
        return;
      }
      // Add menu keyboard: ArrowDown opens / focuses first item when toggle focused.
      if (
        (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') &&
        event.target?.matches?.('[data-testid="add-menu-toggle"]')
      ) {
        if (!addMenuOpen) {
          event.preventDefault();
          addMenuOpen = true;
          paint();
          qs(root, '[data-testid="add-menu-screen"]')?.focus?.();
          return;
        }
      }
      if (addMenuOpen && event.key === 'Escape') {
        addMenuOpen = false;
        paint();
        qs(root, '[data-testid="add-menu-toggle"]')?.focus?.();
        return;
      }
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
      if (action === 'toggle-launch-check') {
        onAction(action, target, event);
      }
    });

    root.addEventListener('submit', (event) => {
      const form = event.target?.closest?.('[data-action]');
      if (!form || !root.contains(form)) return;
      const action = form.getAttribute('data-action');
      if (action === 'submit-new-spec') {
        event.preventDefault();
        onGenerateSpec(form);
        return;
      }
      if (action === 'submit-add-screen') {
        event.preventDefault();
        onAddScreen(form);
        return;
      }
      if (action === 'submit-add-integration') {
        event.preventDefault();
        onAddIntegration(form);
        return;
      }
      if (action === 'submit-add-feature') {
        event.preventDefault();
        onAddFeature(form);
        return;
      }
      if (action === 'submit-ask-ai') {
        event.preventDefault();
        const data = new FormData(form);
        runAskAi(String(data.get('question') || ''));
      }
    });

    if (typeof globalThis.document !== 'undefined') {
      globalThis.document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (!modalOpen) return;
        modalOpen = false;
        modalMode = 'form';
        paint();
      });
    }
  }

  function loadWizardPreviewFromStorage() {
    try {
      const raw =
        typeof sessionStorage !== 'undefined'
          ? sessionStorage.getItem(WIZARD_PREVIEW_STORAGE_KEY)
          : null;
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        ...parsed,
        preview: true,
        persisted: false,
        meta: {
          ...(parsed.meta || {}),
          previewNotice: parsed.meta?.previewNotice || WIZARD_SAVE_BANNER,
          wizardPreview: true
        }
      };
    } catch {
      return null;
    }
  }

  /**
   * Keep Workspace `?preview=wizard` in sync with Spec Viewer Quick-Add mutations.
   * Writes the exact `specifys_wizard_preview_spec` key Workspace reads.
   * @param {object|null|undefined} nextSpec
   */
  function persistWizardPreviewSpec(nextSpec) {
    if (!isWizardPreview && !boot.wizardPreview) return;
    const storage =
      options.sessionStorage ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    writeWizardPreviewSpec(storage, nextSpec);
  }

  function normalizeLoadedSpec(doc, fallbackId = null) {
    if (!doc || typeof doc !== 'object') return doc;
    let next = { ...doc };
    if (!Array.isArray(next.integrations)) next.integrations = [];
    if (!next.goToMarket && next.gtm) {
      next.goToMarket = adaptGoToMarket(next.gtm) || next.goToMarket;
    }
    const id = String(next.id || fallbackId || boot.specId || '').trim();
    if (id) next.id = id;
    return next;
  }

  async function bootApp() {
    try {
      renderShell();
      bindEvents();

      const needsAuthGate = Boolean(
        boot.shareToken || (!boot.demo && !boot.wizardPreview && (options.params?.get?.('id') || options.params?.id))
      );

      const userKey = (user) => (user ? user.uid || user.email || 'signed-in' : null);
      let authInitialized = false;
      const attachAuthListener = () =>
        onAuthChange(async (user) => {
          const prevUser = authUser;
          const changed = userKey(user) !== userKey(authUser);
          authUser = user || null;
          // Firebase fires the initial state too — skip save-on-load; only act on later changes.
          if (!authInitialized) {
            authInitialized = true;
            if (changed && spec) paint();
            if (user && spec && isWizardPreview) await saveSignedInPreview();
            return;
          }
          if (!changed || !spec) return;
          paint();
          // Header "Sign in to save" returned here after auth — save the preview the visitor saw.
          if (!prevUser && user && (isWizardPreview || boot.wizardPreview || spec?.preview)) {
            await saveSignedInPreview();
          }
        })
          .then((unsub) => {
            detachAuth = unsub;
          })
          .catch(() => {});

      // Live ?id= waits for auth readiness so the first GET includes
      // Authorization: Bearer <idToken>. Demo / E2E / share boot never block on the Firebase CDN.
      if (needsAuthGate && !boot.shareToken) {
        try {
          await ensureAuthSession();
          authUser = (await waitForAuthReady(4000)) || getCurrentUser();
        } catch {
          authUser = null;
        }
        attachAuthListener();
      } else {
        ensureAuthSession()
          .then(attachAuthListener)
          .catch(() => {});
      }

      if (boot.shareToken) {
        isSharedReadOnly = true;
        shareTokenLoaded = boot.shareToken;
        isPersistedSpec = false;
        isWizardPreview = false;
        notFoundFallback = false;
        requestedMissingId = null;
        try {
          const shared = await api.getSharedSpec(boot.shareToken);
          const doc = shared?.specV2 || shared?.spec || shared;
          spec = normalizeLoadedSpec({
            ...doc,
            title: shared?.title || doc?.title,
            readOnly: true
          });
          sourceLabel = 'api';
          api.seedCache(spec);
        } catch {
          const result = await api.getSpec('saas-crm');
          spec = normalizeLoadedSpec(result.spec);
          sourceLabel = 'demo';
          notFoundFallback = true;
          requestedMissingId = `share:${boot.shareToken}`;
          isSharedReadOnly = true;
        }
      } else if (boot.wizardPreview) {
        const preview = loadWizardPreviewFromStorage();
        if (preview) {
          spec = normalizeLoadedSpec(preview);
          sourceLabel = resolveGtmSourceLabel(spec, 'generated');
          isWizardPreview = true;
          isPersistedSpec = false;
          notFoundFallback = false;
          requestedMissingId = null;
          api.seedCache(spec);
          if (authUser) await saveSignedInPreview();
        } else {
          const result = await api.getSpec('saas-crm');
          spec = normalizeLoadedSpec(result.spec);
          sourceLabel = resolveGtmSourceLabel(result.spec, 'generated');
          isWizardPreview = true;
          isPersistedSpec = false;
          notFoundFallback = true;
          requestedMissingId = 'wizard-preview';
        }
      } else {
        const result = await api.getSpec(boot.specId);
        const stampedId =
          result.specId ||
          result.spec?.id ||
          (!boot.demo ? boot.specId : null);
        spec = normalizeLoadedSpec(result.spec, stampedId);
        sourceLabel = result.source;
        isPersistedSpec = result.source === 'api' && !boot.demo && !isDemoMode(options.params);
        // Belt-and-suspenders: live API loads always keep the route id on the doc.
        if (isPersistedSpec && !spec?.id && boot.specId) {
          spec = { ...spec, id: boot.specId };
        }
        isWizardPreview = Boolean(spec?.preview || spec?.meta?.wizardPreview);
        isSharedReadOnly = false;
        notFoundFallback = Boolean(result.notFoundFallback || result.spec?.notFoundFallback);
        // Authenticated 401/404 on a real id still surfaces the sign-in banner.
        if (
          !isPersistedSpec &&
          !boot.demo &&
          result.usedFallback &&
          (result.errorStatus === 401 || result.errorStatus === 403 || result.errorStatus === 404)
        ) {
          notFoundFallback = true;
          requestedMissingId = boot.specId;
        } else {
          requestedMissingId = notFoundFallback ? boot.specId : null;
        }
      }

      // Restore checklist ticks from Firestore-backed checklistState after F5 / share load.
      launchChecks = hydrateLaunchChecksFromSpec(spec);
      askAnswer = null;
      askFollowUps = [];
      askQuestion = '';
      // legacy=1 no longer surfaces upgrade UI (founder directive).
      paint();
      trackSafe(() =>
        telemetry.trackSpecV2Opened({
          spec_id: spec?.id,
          source: sourceLabel,
          demo: boot.demo || isWizardPreview,
          shared: isSharedReadOnly
        })
      );

      const viewMode = resolveSpecViewMode({
        isWizardPreview,
        isSharedReadOnly,
        isPersistedSpec,
        boot,
        sourceLabel
      });
      const viewKey = String(
        resolvedSpecId() || boot.exampleId || boot.shareToken || boot.specId || viewMode
      );
      trackJourneyStepAsync('spec_viewed', {
        dedupeKey: `${viewMode}:${viewKey}`,
        meta: { mode: viewMode, surface: 'spec-v2' },
        getAuthToken
      });

      // Quiet feedback trigger stays until this spec receives feedback. Shown telemetry stays once per spec.
      if (viewMode === 'preview' || viewMode === 'saved') {
        const slot =
          root.querySelector('[data-role="feedback-slot"]') ||
          root.querySelector('[data-testid="spec-feedback-slot"]') ||
          root;
        mountSpecFeedbackPrompt({
          container: slot,
          specKey: viewKey,
          specMode: viewMode,
          getAuthToken
        });
      }

      return { spec, source: sourceLabel };
    } catch (err) {
      showSpecV2BootError(root, err);
      throw err;
    }
  }

  return {
    boot: bootApp,
    paint,
    getState: () => ({
      spec,
      activeTab,
      selection,
      activeScreenId,
      wireframeState,
      sourceLabel,
      apiQuery,
      apiMethod,
      reqQuery,
      reqStatus,
      modalOpen,
      modalMode,
      authUser,
      isPersistedSpec,
      isSharedReadOnly,
      isWizardPreview,
      resolvedSpecId: resolvedSpecId(),
      canPersistQuickAdd: canPersistQuickAdd()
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
 * Visible fallback when boot throws — never leave the page stuck on "Loading Spec 2.0…".
 * @param {HTMLElement} root
 * @param {unknown} err
 */
function showSpecV2BootError(root, err) {
  if (!root) return;
  const message = escapeHtml(err?.message || err || 'Unknown error');
  setHtml(
    root,
    `<div class="s2-boot-error" role="alert" data-testid="spec-v2-boot-error">
      <p class="s2-boot-error__title"><strong>Spec 2.0 failed to load</strong></p>
      <p class="s2-boot-error__detail">${message}</p>
      <p><button type="button" class="s2-btn s2-btn-primary" data-testid="spec-v2-boot-retry" onclick="location.reload()">Retry</button></p>
    </div>`
  );
}

/**
 * Run `fn` once the document is past `loading` (interactive or complete).
 * Safe when the ES module evaluates after DOMContentLoaded already fired.
 * @param {() => void|Promise<void>} fn
 */
export function whenDocumentReady(fn) {
  const doc = globalThis.document;
  if (!doc) {
    Promise.resolve().then(() => fn());
    return;
  }
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', () => {
      Promise.resolve().then(() => fn());
    }, { once: true });
    return;
  }
  Promise.resolve().then(() => fn());
}

/**
 * Auto-mount when the page includes #spec-v2-root.
 * Always returns a Promise so callers can `await` / `.catch()` the boot.
 * @returns {Promise<object|null>}
 */
export async function autoMountSpecV2() {
  const root = globalThis.document?.getElementById?.('spec-v2-root');
  if (!root) return null;

  try {
    const params = new URLSearchParams(globalThis.location?.search || '');
    const wizardPreview = String(params.get('preview') || '').toLowerCase() === 'wizard';
    const shareToken = String(params.get('share') || '').trim();
    const app = createSpecV2App(root, {
      params,
      // Wizard preview / share / saved ?id= hit the live API. Catalog demos stay offline.
      forceDemo: shareToken || wizardPreview ? false : isDemoMode(params) || !params.get('id')
    });
    await app.boot();
    return app;
  } catch (err) {
    showSpecV2BootError(root, err);
    throw err;
  }
}

export { createDemoSpecV2 };
