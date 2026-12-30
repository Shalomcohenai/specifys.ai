/**
 * Workspace v2 + Mission Control UI bootstrap (greenfield).
 */

import { NAV_VIEWS, REQ_STATUSES, IDE_TABS, IDE_TAB_LABELS, navIconHtml } from './constants.js?v=20261228c';
import { createApiClient } from './api-client.js?v=20261228c';
import {
  buildTraceabilityMatrix,
  detectSpecDrift,
  acknowledgeDrift,
  getPendingProposals,
  approveProposal,
  rejectProposal,
  selectNextTaskForAgent,
  buildAgentPrompt,
  normalizeReqStatus
} from './mission-control.js?v=20261228c';
import { buildIdeInstallBundle, buildCodexAgentsMd } from './connect-ide.js?v=20261228c';
import { exportAgentPack, buildTaskPrompt } from './agent-pack.js?v=20261228c';
import {
  addRequirement,
  updateRequirement,
  addTask,
  updateTask,
  toggleTaskDone,
  filterTasks,
  restoreVersion,
  applySuggestedActionLocally
} from './state.js?v=20261228c';
import {
  trackWorkspaceV2Opened,
  trackIdeConnectOpened,
  trackCursorDeeplinkClicked,
  trackClaudeMcpCommandCopied,
  trackCodexConfigCopied,
  trackIdeTokenCreated,
  trackRequirementProposalReviewed,
  trackSpecDriftDetected,
  trackNextAgentTaskLaunched
} from './telemetry/control-plane-telemetry.js?v=20261228c';
import { listControlPlaneTemplates } from './telemetry/templates-loader.js?v=20261230f';
import { adaptTemplateToWorkspace } from './template-adapter.js?v=20261230f';
import { createDemoWorkspace } from './demo-data.js?v=20261228c';
import { buildSpecV2Url } from '../spec-v2/ui/nav-links.js?v=20261228c';
import { trackJourneyStepAsync } from '../shared/journey/journey-telemetry.js?v=20261230a';
import {
  DEFAULT_WORKSPACE_SPEC_ID,
  UNIFIED_TEMPLATE_META,
  canonicalizeProjectId,
  isKnownSpecExample,
  isUnifiedTemplateId,
  isWorkspaceTemplateId,
  templateIdForSpec
} from '../spec-v2/ui/handoff-map.js?v=20261228c';
import {
  ensureAuthSession,
  getAuthToken,
  getCurrentUser,
  onAuthChange,
  renderAuthControlsHtml,
  signOut,
  startSignIn,
  waitForAuthReady
} from '../spec-v2/ui/auth-session.js?v=20261228c';
import { brandLockupHtml } from '../brand/brand-lockup.js?v=20261228c';
import {
  toolbarMenuHtml,
  templatePickerHtml,
  TOOLBAR_ICONS,
  bindToolbarMenus
} from '../brand/toolbar-menu.js?v=20261228c';
import { loadWizardPreviewWorkspace } from './wizard-preview-workspace.js?v=20261230b';

function $(sel, root = document) {
  return root.querySelector(sel);
}

function $all(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to execCommand */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function specIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('id') || params.get('specId') || DEFAULT_WORKSPACE_SPEC_ID;
}

function viewFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('view') || 'mission-control';
}

function templateIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('template') || null;
}

function trackSafe(fn) {
  try {
    const result = fn();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* never block UX */
  }
}

/**
 * @param {HTMLElement} root
 * @param {object} [options]
 */
export async function bootWorkspaceApp(root, options = {}) {
  if (!root) throw new Error('Workspace root element required');

  const urlParams = new URLSearchParams(window.location.search);
  const wizardPreview =
    options.wizardPreview === true ||
    String(urlParams.get('preview') || '').toLowerCase() === 'wizard';
  const bootSpecId = wizardPreview
    ? 'wizard-preview'
    : options.specId || specIdFromUrl();
  const forceDemo =
    wizardPreview ||
    options.forceDemo === true ||
    urlParams.get('demo') === '1' ||
    urlParams.get('e2e') === '1' ||
    isKnownSpecExample(bootSpecId) ||
    !urlParams.get('id');

  const api = createApiClient({
    forceDemo: forceDemo || wizardPreview,
    getAuthToken: options.getAuthToken || options.getToken || getAuthToken,
    getToken: options.getAuthToken || options.getToken || getAuthToken,
    baseUrl: options.baseUrl
  });

  const controlPlaneTemplates = listControlPlaneTemplates();
  const templates = UNIFIED_TEMPLATE_META.map((meta) => {
    const fromCp = controlPlaneTemplates.find((t) => t.id === meta.id);
    return {
      id: meta.id,
      title: fromCp?.title || meta.title,
      name: fromCp?.name || meta.title,
      kind: meta.kind
    };
  });

  const requestedId = options.requestedId || bootSpecId;
  const knownBoot = isUnifiedTemplateId(bootSpecId) || isKnownSpecExample(bootSpecId);
  const notFoundFallback =
    Boolean(options.notFoundFallback) ||
    (Boolean(urlParams.get('id')) && !knownBoot && forceDemo && !wizardPreview);

  const ctx = {
    api,
    specId: bootSpecId,
    view: options.view || viewFromUrl(),
    templateId: options.templateId || templateIdFromUrl() || templateIdForSpec(bootSpecId),
    workspace: null,
    /** Parent Spec title when workspace/state omits one (live saved Specs). */
    specTitle: options.specTitle || null,
    source: wizardPreview ? 'preview' : 'demo',
    ideToken: null,
    ideTab: 'cursor',
    taskFilter: { status: 'all', query: '' },
    toastTimer: null,
    compileBusy: false,
    driftBusy: false,
    authUser: getCurrentUser(),
    compileModal: null,
    notFoundFallback,
    requestedId,
    shareFeedback: '',
    wizardPreview
  };

  function toast(message, tone = 'info') {
    const el = $('#ws-toast', root);
    if (!el) return;
    el.hidden = false;
    el.dataset.tone = tone;
    el.textContent = message;
    clearTimeout(ctx.toastTimer);
    ctx.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  async function persist() {
    const result = await api.putWorkspace(ctx.specId, ctx.workspace);
    ctx.workspace = result.workspace;
    ctx.source = result.source;
    if (result.fallback) {
      /* stay quiet unless user action needs notice */
    }
  }

  function setView(viewId) {
    ctx.view = NAV_VIEWS.some((v) => v.id === viewId) ? viewId : 'mission-control';
    const url = new URL(window.location.href);
    if (ctx.wizardPreview) {
      url.searchParams.delete('id');
      url.searchParams.set('preview', 'wizard');
    } else {
      url.searchParams.set('id', ctx.specId);
    }
    url.searchParams.set('view', ctx.view);
    window.history.replaceState({}, '', url);
    render();
  }

  function openDrawer(name) {
    const drawer = $(`[data-drawer="${name}"]`, root);
    const backdrop = $('[data-drawer-backdrop]', root);
    if (drawer) {
      drawer.hidden = false;
      drawer.setAttribute('aria-hidden', 'false');
    }
    if (backdrop) backdrop.hidden = false;
  }

  function closeDrawers() {
    $all('[data-drawer]', root).forEach((d) => {
      d.hidden = true;
      d.setAttribute('aria-hidden', 'true');
    });
    const backdrop = $('[data-drawer-backdrop]', root);
    if (backdrop) backdrop.hidden = true;
  }

  function openModal(name) {
    const modal = $(`[data-modal="${name}"]`, root);
    if (modal) {
      modal.hidden = false;
      modal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeModals() {
    $all('[data-modal]', root).forEach((m) => {
      m.hidden = true;
      m.setAttribute('aria-hidden', 'true');
    });
    ctx.compileModal = null;
  }

  function specV2Href() {
    return buildSpecV2Url(ctx.specId, window.location.search);
  }

  function templateSwitcherHtml() {
    if (ctx.wizardPreview) return '';
    if (!forceDemo || !templates.length) return '';
    const activeId =
      canonicalizeProjectId(ctx.workspace?.templateId || ctx.templateId || ctx.specId) ||
      ctx.specId;
    const active = templates.find((t) => t.id === activeId) || templates[0];
    const items = templates.map((t) => ({
      id: t.id,
      title: t.title || t.name || t.id,
      active: activeId === t.id,
      attrs: {
        'data-load-template': t.id,
        'data-testid': `template-${t.id}`
      }
    }));
    return `
      <div class="ws-template-switcher" data-testid="template-switcher" role="group" aria-label="Workspace templates">
        ${templatePickerHtml({
          id: 'ws-templates',
          label: 'Template',
          activeLabel: active?.title || active?.name || active?.id || 'Select…',
          testId: 'template-switcher-picker',
          btnClass: 'ws-btn ws-btn--ghost',
          items
        })}
      </div>`;
  }

  function nextTaskId() {
    return selectNextTaskForAgent(ctx.workspace)?.id || ctx.workspace?.tasks?.[0]?.id || '';
  }

  function toolsMenuHtml() {
    const taskId = nextTaskId();
    return toolbarMenuHtml({
      id: 'tools-menu',
      label: 'Tools',
      testId: 'tools-menu-toggle',
      btnClass: 'ws-btn ws-btn--ghost',
      items: [
        {
          title: 'Compile Agent Prompt',
          subtitle: 'Generate a ready-to-run prompt for Cursor or Claude',
          icon: TOOLBAR_ICONS.compile,
          testId: 'tools-compile-agent-prompt',
          attrs: {
            'data-compile-prompt': taskId,
            'data-ide': 'cursor'
          }
        },
        {
          title: 'Drift Scan',
          subtitle: 'Compare code against spec and flag mismatches',
          icon: TOOLBAR_ICONS.scan,
          testId: 'tools-run-drift-scan',
          attrs: { 'data-drift-scan': true }
        },
        {
          title: 'Traceability Matrix',
          subtitle: 'Check which requirements have screens and tasks',
          icon: TOOLBAR_ICONS.matrix,
          testId: 'tools-traceability',
          attrs: { 'data-action': 'focus-traceability' }
        },
        {
          title: 'Change Proposals',
          subtitle: 'Review and approve suggested spec updates',
          icon: TOOLBAR_ICONS.inbox,
          testId: 'tools-proposals',
          attrs: { 'data-action': 'focus-proposals' }
        },
        {
          title: 'Spec 2.0 View',
          subtitle: 'Open the visual Spec 2.0 for this project',
          icon: TOOLBAR_ICONS.view,
          tag: 'a',
          href: specV2Href(),
          testId: 'spec-v2-view-link',
          attrs: {}
        }
      ]
    });
  }

  function exportMenuItems() {
    return [
      {
        title: 'Export AGENTS.md Pack',
        subtitle: 'Download repo guardrails for AI coding agents',
        icon: TOOLBAR_ICONS.export,
        testId: 'export-pack-btn',
        attrs: { 'data-action': 'export-pack' }
      },
      {
        title: 'Share Link',
        subtitle: 'Copy a link so teammates can open this workspace',
        icon: TOOLBAR_ICONS.share,
        testId: 'share-btn',
        attrs: { 'data-action': 'share' }
      },
      {
        title: 'Copy Agent Prompt',
        subtitle: 'Copy the next-task prompt to your clipboard',
        icon: TOOLBAR_ICONS.copy,
        testId: 'export-copy-agent-prompt',
        attrs: { 'data-copy-next-prompt': true }
      },
      {
        title: 'Copy Remote MCP Config',
        subtitle: 'Connect Cursor, Claude Code, or Codex directly',
        icon: TOOLBAR_ICONS.mcp,
        testId: 'export-copy-mcp',
        attrs: { 'data-action': 'connect-ide' }
      }
    ];
  }

  function exportMenuHtml() {
    return toolbarMenuHtml({
      id: 'export-menu',
      label: 'Export / Sync',
      testId: 'export-menu-toggle',
      btnClass: 'ws-btn ws-btn--ghost',
      items: exportMenuItems()
    });
  }

  /** Combined Tools + Export on narrow viewports so the header stays tidy. */
  function moreMenuHtml() {
    const taskId = nextTaskId();
    const items = [
      {
        title: 'Compile Agent Prompt',
        subtitle: 'Generate a ready-to-run prompt for Cursor or Claude',
        icon: TOOLBAR_ICONS.compile,
        testId: 'more-tools-compile-agent-prompt',
        attrs: { 'data-compile-prompt': taskId, 'data-ide': 'cursor' }
      },
      {
        title: 'Drift Scan',
        subtitle: 'Compare code against spec and flag mismatches',
        icon: TOOLBAR_ICONS.scan,
        testId: 'more-tools-run-drift-scan',
        attrs: { 'data-drift-scan': true }
      },
      {
        title: 'Traceability Matrix',
        subtitle: 'Check which requirements have screens and tasks',
        icon: TOOLBAR_ICONS.matrix,
        testId: 'more-tools-traceability',
        attrs: { 'data-action': 'focus-traceability' }
      },
      {
        title: 'Change Proposals',
        subtitle: 'Review and approve suggested spec updates',
        icon: TOOLBAR_ICONS.inbox,
        testId: 'more-tools-proposals',
        attrs: { 'data-action': 'focus-proposals' }
      },
      {
        title: 'Spec 2.0 View',
        subtitle: 'Open the visual Spec 2.0 for this project',
        icon: TOOLBAR_ICONS.view,
        tag: 'a',
        href: specV2Href(),
        testId: 'more-spec-v2-view-link',
        attrs: {}
      },
      ...exportMenuItems().map((item) => ({
        ...item,
        testId: item.testId ? `more-${item.testId}` : undefined,
        attrs: { ...(item.attrs || {}) }
      }))
    ];
    if (ctx.authUser) {
      items.push({
        title: 'Sign Out',
        subtitle: 'Leave this signed-in session',
        icon: TOOLBAR_ICONS.view,
        testId: 'more-auth-sign-out',
        attrs: { 'data-action': 'sign-out' }
      });
    }
    return toolbarMenuHtml({
      id: 'more-menu',
      label: 'Menu',
      testId: 'more-menu-toggle',
      btnClass: 'ws-btn ws-btn--ghost',
      items
    });
  }

  function previewBannerHtml() {
    if (!ctx.wizardPreview) return '';
    return `
      <div class="ws-preview-banner" data-testid="workspace-preview-banner" role="status">
        <div>
          <strong>Preview mode — Sign in free to save this Workspace permanently and enable cloud sync</strong>
          <p class="ws-muted" style="margin:0.25rem 0 0;">Your generated Spec stays local until you sign in.</p>
        </div>
        <div class="ws-fallback-banner__actions">
          <a class="ws-btn ws-btn--primary" href="/pages/auth.html" data-testid="workspace-preview-sign-in">Sign In</a>
        </div>
      </div>`;
  }

  function fallbackBannerHtml() {
    if (ctx.wizardPreview) return '';
    if (!ctx.notFoundFallback) return '';
    return `
      <div class="ws-fallback-banner" data-testid="spec-not-found-banner" role="status">
        <div>
          <strong>Spec not found or requires sign-in — showing demo instead</strong>
          <p class="ws-muted" style="margin:0.25rem 0 0;">Requested id <code>${escapeHtml(ctx.requestedId || '')}</code> could not be loaded.</p>
        </div>
        <div class="ws-fallback-banner__actions">
          <button type="button" class="ws-btn ws-btn--primary" data-action="sign-in" data-testid="banner-sign-in">Sign In</button>
          <button type="button" class="ws-btn" data-focus-templates data-testid="banner-templates">Templates</button>
        </div>
      </div>`;
  }

  /** Prefer the saved Spec title over a generic "Workspace" label. */
  function workspaceHeaderTitle() {
    const title =
      ctx.workspace?.title ||
      ctx.workspace?.name ||
      ctx.workspace?.project?.title ||
      ctx.workspace?.overview?.appName ||
      ctx.specTitle ||
      '';
    const trimmed = String(title || '').trim();
    if (trimmed && trimmed.toLowerCase() !== 'workspace') return trimmed;
    return trimmed || 'Workspace';
  }

  function shellHtml() {
    const nav = NAV_VIEWS.map(
      (v) => `
      <button type="button" class="ws-nav__item${ctx.view === v.id ? ' is-active' : ''}" data-nav="${v.id}" data-testid="nav-${v.id}" aria-current="${ctx.view === v.id ? 'page' : 'false'}">
        ${navIconHtml(v.icon)}
        <span class="ws-nav__label">${escapeHtml(v.label)}</span>
      </button>`
    ).join('');

    return `
      <div class="ws-shell">
        <header class="ws-topbar">
          <div class="ws-brand">
            ${brandLockupHtml({ className: 'ws-brand-lockup', testId: 'workspace-brand' })}
            <span class="ws-brand__sep" aria-hidden="true">/</span>
            <div class="ws-brand-context">
              <span class="ws-brand__product">Workspace</span>
              <span class="ws-context-dot" aria-hidden="true">·</span>
              <h1 class="ws-brand__title" data-testid="workspace-title">${escapeHtml(workspaceHeaderTitle())}</h1>
            </div>
            ${
              ctx.wizardPreview
                ? `<span class="ws-demo-badge" data-testid="workspace-source">Preview</span>`
                : forceDemo || String(ctx.source || '').toLowerCase().includes('demo')
                  ? `<span class="ws-demo-badge" data-testid="workspace-source">Demo</span>`
                  : `<span class="ws-demo-badge" data-testid="workspace-source" hidden>${escapeHtml(ctx.source || '')}</span>`
            }
          </div>
          <div class="ws-actions">
            <div class="ws-auth-slot" data-role="auth-slot">${renderAuthControlsHtml(ctx.authUser)}</div>
            <div class="ws-menus-desktop" data-role="menus-desktop">
              <div data-role="tools-menu-slot">${toolsMenuHtml()}</div>
              <div data-role="export-menu-slot">${exportMenuHtml()}</div>
            </div>
            <div class="ws-menus-mobile" data-role="menus-mobile">
              <div data-role="more-menu-slot">${moreMenuHtml()}</div>
            </div>
            <button type="button" class="ws-btn ws-btn--primary" data-action="connect-ide" data-testid="connect-ide-btn" title="Opens setup to connect Cursor, Claude Code, or Codex">Connect Your AI Coder</button>
          </div>
        </header>
        ${previewBannerHtml()}
        ${fallbackBannerHtml()}
        ${templateSwitcherHtml()}
        <div class="ws-body">
          <nav class="ws-nav" aria-label="Workspace views">${nav}</nav>
          <main class="ws-main" id="ws-main" data-testid="workspace-main"></main>
        </div>
      </div>
      <div class="ws-drawer-backdrop" data-drawer-backdrop hidden></div>
      <aside class="ws-drawer" data-drawer="connect-ide" data-testid="connect-ide-drawer" hidden aria-hidden="true"></aside>
      <div class="ws-modal" data-modal="export-pack" data-testid="export-pack-modal" hidden aria-hidden="true"></div>
      <div class="ws-modal" data-modal="share" data-testid="share-modal" hidden aria-hidden="true"></div>
      <div class="ws-modal" data-modal="compile-prompt" data-testid="compile-prompt-modal" hidden aria-hidden="true"></div>
      <div class="ws-toast" id="ws-toast" hidden role="status"></div>
    `;
  }

  function renderMissionControl() {
    const matrix = buildTraceabilityMatrix(ctx.workspace);
    const drifts = detectSpecDrift(ctx.workspace);
    const proposals = getPendingProposals(ctx.workspace);
    const nextTask = selectNextTaskForAgent(ctx.workspace);

    const rows = matrix.rows
      .map((row) => {
        const steps = row.lifecycle
          .map(
            (s, i) =>
              `<span class="ws-lifecycle__step${i <= row.statusIndex ? ' is-on' : ''}">${escapeHtml(s)}</span>`
          )
          .join('<span class="ws-lifecycle__arrow" aria-hidden="true">→</span>');
        return `
          <tr data-req-row="${escapeHtml(row.id)}">
            <td><button type="button" class="ws-linkish" data-jump-req="${escapeHtml(row.id)}">${escapeHtml(row.id)}</button></td>
            <td>${escapeHtml(row.title)}</td>
            <td><div class="ws-lifecycle">${steps}</div></td>
            <td>${row.linkedTaskCount}</td>
            <td>${row.coveragePercent}%</td>
          </tr>`;
      })
      .join('');

    const driftHtml = drifts.length
      ? drifts
          .map(
            (d) => `
        <article class="ws-alert" data-drift-id="${escapeHtml(d.id)}">
          <header>
            <strong>${escapeHtml(d.title)}</strong>
            <span class="ws-pill ws-pill--${escapeHtml(d.severity)}">${escapeHtml(d.source)}</span>
          </header>
          <p>${escapeHtml(d.reason)}</p>
          <div class="ws-alert__actions">
            <button type="button" class="ws-btn ws-btn--sm" data-jump-req="${escapeHtml(d.requirementId || '')}">Jump</button>
            <button type="button" class="ws-btn ws-btn--sm" data-ack-drift="${escapeHtml(d.id)}">Acknowledge</button>
          </div>
        </article>`
          )
          .join('')
      : `<p class="ws-empty">No open spec-drift alerts.</p>`;

    const proposalHtml = proposals.length
      ? proposals
          .map((p) => {
            const impact = p.impactAnalysis || {};
            const risk = impact.risk || 'medium';
            const affectedReqs = (impact.affectedRequirements || [p.requirementId]).filter(Boolean);
            const affectedTasks = impact.affectedTasks || [];
            const affectedFiles = impact.affectedFiles || [];
            const affectedScreens = impact.affectedScreens || [];
            const body =
              impact.summary && String(impact.summary).trim().toLowerCase() !== String(p.title || '').trim().toLowerCase()
                ? impact.summary
                : p.summary && String(p.summary).trim().toLowerCase() !== String(p.title || '').trim().toLowerCase()
                  ? p.summary
                  : '';
            return `
        <article class="ws-proposal" data-proposal-id="${escapeHtml(p.id)}" data-testid="proposal-${escapeHtml(p.id)}">
          <header>
            <strong>${escapeHtml(p.title || p.id)}</strong>
            <span class="ws-pill">${escapeHtml(p.source || 'ide')}</span>
            <span class="ws-pill ws-pill--${escapeHtml(risk)}" data-testid="proposal-risk">${escapeHtml(risk)} risk</span>
          </header>
          ${body ? `<p>${escapeHtml(body)}</p>` : ''}
          <div class="ws-impact" data-testid="proposal-impact">
            <p class="ws-kicker">Impact analysis</p>
            <ul class="ws-impact-list">
              <li><strong>Requirements:</strong> ${escapeHtml(affectedReqs.join(', ') || '—')}</li>
              <li><strong>Tasks:</strong> ${escapeHtml(affectedTasks.join(', ') || '—')}</li>
              <li><strong>Files:</strong> ${escapeHtml(affectedFiles.join(', ') || '—')}</li>
              <li><strong>Screens:</strong> ${escapeHtml(affectedScreens.join(', ') || '—')}</li>
              <li><strong>Risk:</strong> ${escapeHtml(impact.riskSummary || `${risk} risk`)}</li>
            </ul>
          </div>
          <p class="ws-muted" data-testid="proposal-recommended-action">${escapeHtml(impact.recommendedAction || 'Review, then Approve or Reject.')}</p>
          <div class="ws-alert__actions">
            <button type="button" class="ws-btn ws-btn--sm ws-btn--primary" data-approve-proposal="${escapeHtml(p.id)}" data-testid="approve-proposal">Approve</button>
            <button type="button" class="ws-btn ws-btn--sm" data-reject-proposal="${escapeHtml(p.id)}" data-testid="reject-proposal">Reject</button>
          </div>
        </article>`;
          })
          .join('')
      : `<p class="ws-empty">No pending IDE proposals.</p>`;

    const ideSelector = ['cursor', 'claude', 'codex']
      .map(
        (ide) =>
          `<option value="${ide}">${escapeHtml(IDE_TAB_LABELS[ide] || ide)}</option>`
      )
      .join('');

    const nextHtml = nextTask
      ? `
      <div class="ws-next-task" data-testid="next-task">
        <div>
          <p class="ws-kicker">Next Build Task</p>
          <h3>${escapeHtml(nextTask.id)} — ${escapeHtml(nextTask.title)}</h3>
          <p>${escapeHtml(nextTask.description || '')}</p>
        </div>
        <div class="ws-next-task__actions">
          <button type="button" class="ws-btn ws-btn--primary" data-copy-next-prompt data-testid="copy-agent-prompt" title="Copies a ready-to-paste prompt for your AI coding tool">Copy Next-Task Prompt</button>
          <label class="ws-ide-select">
            <span class="ws-muted">AI tool</span>
            <select data-compile-ide data-testid="compile-ide-select" aria-label="Compile target AI coding tool">${ideSelector}</select>
          </label>
          <button type="button" class="ws-btn" data-compile-prompt="${escapeHtml(nextTask.id)}" data-testid="compile-agent-prompt" ${ctx.compileBusy ? 'disabled' : ''} title="Builds a tailored prompt for the selected AI coding tool">
            ${ctx.compileBusy ? 'Preparing…' : 'Prepare Prompt'}
          </button>
        </div>
      </div>`
      : `<p class="ws-empty" data-testid="next-task-empty">No unblocked tasks available.</p>`;

    const agentsMd = (() => {
      try {
        return exportAgentPack(ctx.workspace).files['AGENTS.md'] || buildCodexAgentsMd(ctx.workspace);
      } catch {
        return buildCodexAgentsMd(ctx.workspace);
      }
    })();
    const pasteGuide = [
      'How to paste into your AI coding tool',
      '',
      '1. Open Cursor, Claude Code, or Codex.',
      '2. Paste the AGENTS.md project instructions into the project root (or chat context).',
      '3. Ask the tool to build the next task against this plan — not from memory.',
      '',
      'Tip: Use “Connect Your AI Coder” in the top bar for one-click Cursor install and MCP setup.'
    ].join('\n');

    const twoClickHtml = `
      <section class="ws-two-click" data-testid="two-click-ide-sync" aria-labelledby="two-click-title">
        <header class="ws-two-click__header">
          <div>
            <p class="ws-kicker">IDE Sync</p>
            <h2 id="two-click-title">Connect to Cursor / Claude Code / Codex in 2 Clicks</h2>
            <p class="ws-muted">Plain steps so your AI coder builds against this exact plan — no setup jargon required.</p>
          </div>
          <button type="button" class="ws-btn ws-btn--ghost" data-action="connect-ide" title="Opens detailed setup for Cursor, Claude Code, and Codex">Full setup</button>
        </header>
        <ol class="ws-two-click__steps">
          <li class="ws-two-click__step" data-testid="two-click-step-1">
            <div class="ws-two-click__step-num" aria-hidden="true">1</div>
            <div class="ws-two-click__step-body">
              <h3>Copy your project instructions (<code>AGENTS.md</code>)</h3>
              <p>This file tells your AI coding tool what to build, what to avoid, and which requirements matter.</p>
              <button type="button" class="ws-btn ws-btn--primary" data-copy-agents-md data-testid="copy-agents-md-btn" title="Copies AGENTS.md to your clipboard">Copy AGENTS.md</button>
            </div>
          </li>
          <li class="ws-two-click__step" data-testid="two-click-step-2">
            <div class="ws-two-click__step-num" aria-hidden="true">2</div>
            <div class="ws-two-click__step-body">
              <h3>Paste into your AI coding tool</h3>
              <p>Paste so Cursor, Claude Code, or Codex builds against your exact plan — not a guess.</p>
              <button type="button" class="ws-btn" data-copy-paste-guide data-testid="copy-paste-guide-btn" title="Copies short paste instructions to your clipboard">Copy paste instructions</button>
            </div>
          </li>
        </ol>
        <textarea class="ws-visually-hidden" data-agents-md-source readonly aria-hidden="true">${escapeHtml(agentsMd)}</textarea>
        <textarea class="ws-visually-hidden" data-paste-guide-source readonly aria-hidden="true">${escapeHtml(pasteGuide)}</textarea>
      </section>`;

    return `
      <section class="ws-panel" data-testid="mission-control">
        <header class="ws-panel__header">
          <div>
            <h2>Overview</h2>
            <p class="ws-muted">See goals, build progress, and keep your AI coder in sync with the plan.</p>
          </div>
          <div class="ws-panel__header-actions">
            <button type="button" class="ws-btn" data-drift-scan data-testid="run-drift-scan" ${ctx.driftBusy ? 'disabled' : ''} title="Checks whether the plan and build still match">
              ${ctx.driftBusy ? 'Checking…' : 'Check Plan Drift'}
            </button>
            <div class="ws-stat" data-testid="coverage-stat">
              <span class="ws-stat__value">${matrix.coveragePercent}%</span>
              <span class="ws-stat__label">Coverage</span>
            </div>
          </div>
        </header>

        ${twoClickHtml}

        ${nextHtml}

        <div class="ws-grid-2">
          <section>
            <h3>Traceability Matrix</h3>
            <div class="ws-table-wrap">
              <table class="ws-table" data-testid="traceability-matrix">
                <thead>
                  <tr>
                    <th>REQ</th><th>Title</th><th>Lifecycle</th><th>Tasks</th><th>Coverage</th>
                  </tr>
                </thead>
                <tbody>${rows || '<tr><td colspan="5">No requirements</td></tr>'}</tbody>
              </table>
            </div>
          </section>
          <section>
            <h3>Spec-Drift Alerts</h3>
            <div class="ws-stack" data-testid="drift-alerts">${driftHtml}</div>
            <h3 class="ws-mt">Pending IDE Proposals</h3>
            <div class="ws-stack" data-testid="proposals-inbox">${proposalHtml}</div>
          </section>
        </div>
      </section>`;
  }

  function renderRequirements() {
    const reqs = ctx.workspace.requirements || [];
    const cards = reqs
      .map((r) => {
        const statusOpts = REQ_STATUSES.map(
          (s) =>
            `<option value="${s}"${normalizeReqStatus(r.status) === s ? ' selected' : ''}>${s}</option>`
        ).join('');
        return `
        <article class="ws-card" data-req-id="${escapeHtml(r.id)}" data-testid="req-card-${escapeHtml(r.id)}">
          <header class="ws-card__header">
            <strong>${escapeHtml(r.id)}</strong>
            <select data-req-status="${escapeHtml(r.id)}" aria-label="Status for ${escapeHtml(r.id)}">${statusOpts}</select>
          </header>
          <label class="ws-field">
            <span>Title</span>
            <input type="text" value="${escapeHtml(r.title)}" data-req-title="${escapeHtml(r.id)}" />
          </label>
          <label class="ws-field">
            <span>Description</span>
            <textarea rows="3" data-req-desc="${escapeHtml(r.id)}">${escapeHtml(r.description || '')}</textarea>
          </label>
          <div class="ws-card__actions">
            <button type="button" class="ws-btn ws-btn--sm" data-save-req="${escapeHtml(r.id)}">Save</button>
            <button type="button" class="ws-btn ws-btn--sm" data-refine-req="${escapeHtml(r.id)}">AI Refine</button>
            <button type="button" class="ws-btn ws-btn--sm" data-impact-req="${escapeHtml(r.id)}">Impact Preview</button>
          </div>
          <pre class="ws-inline-result" data-req-result="${escapeHtml(r.id)}" hidden></pre>
        </article>`;
      })
      .join('');

    return `
      <section class="ws-panel" data-testid="requirements-view">
        <header class="ws-panel__header">
          <div>
            <h2>Requirements &amp; Goals</h2>
            <p class="ws-muted">What the product must do — edit goals, then let your AI coder build against them.</p>
          </div>
          <button type="button" class="ws-btn ws-btn--primary" data-add-req data-testid="add-requirement" title="Adds a new goal to this plan">Add Goal</button>
        </header>
        <div class="ws-stack">${cards || '<p class="ws-empty">No requirements yet.</p>'}</div>
      </section>`;
  }

  function renderArchitecture() {
    const arch = ctx.workspace.architecture || {};
    const components = (arch.components || [])
      .map((c) => {
        const name = c.name || c.label || c.title || 'Component';
        const role = c.role || c.description || '';
        return `<li><strong>${escapeHtml(name)}</strong>${role ? ` — ${escapeHtml(role)}` : ''}</li>`;
      })
      .join('');
    const screens = (ctx.workspace.screens || [])
      .map((s) => {
        const req =
          (Array.isArray(s.requirementIds) && s.requirementIds[0]) ||
          s.linkedRequirement ||
          '';
        return `<li data-testid="workspace-screen-${escapeHtml(s.id)}"><strong>${escapeHtml(s.id)}</strong> · ${escapeHtml(s.name || '')}${
          req ? ` <span class="ws-muted">(${escapeHtml(req)})</span>` : ''
        }</li>`;
      })
      .join('');
    const integrations = (ctx.workspace.integrations || [])
      .map(
        (i) =>
          `<li data-testid="workspace-integration-${escapeHtml(i.id || i.name)}"><strong>${escapeHtml(
            i.name || i.service || 'Service'
          )}</strong>${i.purpose ? ` — ${escapeHtml(i.purpose)}` : ''}</li>`
      )
      .join('');
    return `
      <section class="ws-panel" data-testid="architecture-view">
        <header class="ws-panel__header">
          <div>
            <h2>App Structure</h2>
            <p class="ws-muted">A plain map of how the pieces fit together — for you and your AI coder.</p>
          </div>
        </header>
        <label class="ws-field">
          <span>Summary</span>
          <textarea rows="4" data-arch-summary>${escapeHtml(arch.summary || '')}</textarea>
        </label>
        <label class="ws-field">
          <span>Mermaid</span>
          <textarea rows="6" data-arch-mermaid class="ws-mono">${escapeHtml(arch.mermaid || '')}</textarea>
        </label>
        <h3>Components</h3>
        <ul class="ws-list">${components || '<li class="ws-muted">No components listed.</li>'}</ul>
        ${
          screens
            ? `<h3>Screens</h3><ul class="ws-list" data-testid="workspace-screens-list">${screens}</ul>`
            : ''
        }
        ${
          integrations
            ? `<h3>Integrations</h3><ul class="ws-list" data-testid="workspace-integrations-list">${integrations}</ul>`
            : ''
        }
        <button type="button" class="ws-btn ws-btn--primary" data-save-arch>Save Architecture</button>
      </section>`;
  }

  function renderDevTasks() {
    const tasks = filterTasks(ctx.workspace.tasks || [], ctx.taskFilter);
    const rows = tasks
      .map((t) => {
        const reqs = (t.requirementIds || []).join(', ') || t.requirementId || '—';
        return `
        <tr data-task-id="${escapeHtml(t.id)}">
          <td>
            <label class="ws-check">
              <input type="checkbox" data-toggle-task="${escapeHtml(t.id)}" ${t.status === 'done' ? 'checked' : ''} />
              <span>${escapeHtml(t.id)}</span>
            </label>
          </td>
          <td>${escapeHtml(t.title)}</td>
          <td>${escapeHtml(t.status)}</td>
          <td>${escapeHtml(reqs)}</td>
          <td class="ws-task-actions">
            <button type="button" class="ws-btn ws-btn--sm" data-copy-task-prompt="${escapeHtml(t.id)}">Copy Task Prompt</button>
            <button type="button" class="ws-btn ws-btn--sm" data-compile-prompt="${escapeHtml(t.id)}" data-ide="cursor">Compile Prompt</button>
          </td>
        </tr>`;
      })
      .join('');

    return `
      <section class="ws-panel" data-testid="dev-tasks-view">
        <header class="ws-panel__header">
          <div>
            <h2>Build Tasks</h2>
            <p class="ws-muted">Check off work items and copy ready-to-paste prompts for your AI coder.</p>
          </div>
          <button type="button" class="ws-btn ws-btn--primary" data-add-task data-testid="add-task" title="Adds a new build task">Add Task</button>
        </header>
        <div class="ws-toolbar">
          <select data-task-status-filter aria-label="Filter by status">
            <option value="all"${ctx.taskFilter.status === 'all' ? ' selected' : ''}>All</option>
            <option value="todo"${ctx.taskFilter.status === 'todo' ? ' selected' : ''}>To Do</option>
            <option value="in_progress"${ctx.taskFilter.status === 'in_progress' ? ' selected' : ''}>In Progress</option>
            <option value="blocked"${ctx.taskFilter.status === 'blocked' ? ' selected' : ''}>Blocked</option>
            <option value="done"${ctx.taskFilter.status === 'done' ? ' selected' : ''}>Done</option>
          </select>
          <input type="search" placeholder="Search tasks" value="${escapeHtml(ctx.taskFilter.query || '')}" data-task-query />
        </div>
        <div class="ws-table-wrap">
          <table class="ws-table" data-testid="tasks-table">
            <thead><tr><th>ID</th><th>Title</th><th>Status</th><th>REQs</th><th></th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5">No tasks match.</td></tr>'}</tbody>
          </table>
        </div>
      </section>`;
  }

  function renderAiChat() {
    const chat = ctx.workspace.chat || { messages: [], suggestedActions: [] };
    const messages = (chat.messages || [])
      .map(
        (m) => `
      <div class="ws-chat-msg ws-chat-msg--${escapeHtml(m.role || 'assistant')}">
        <strong>${escapeHtml(m.role || 'assistant')}</strong>
        <p>${escapeHtml(m.content || '')}</p>
      </div>`
      )
      .join('');
    const actions = (chat.suggestedActions || [])
      .map(
        (a) => `
      <button type="button" class="ws-btn ws-btn--sm" data-apply-action="${escapeHtml(a.id)}" data-testid="apply-action">
        Apply: ${escapeHtml(a.title || a.type)}
      </button>`
      )
      .join('');

    return `
      <section class="ws-panel" data-testid="ai-chat-view">
        <header class="ws-panel__header">
          <div>
            <h2>Ask Specifys</h2>
            <p class="ws-muted">Suggested actions apply directly to the living workspace.</p>
          </div>
        </header>
        <div class="ws-chat" data-testid="chat-log">${messages || '<p class="ws-empty">Start a conversation about this spec.</p>'}</div>
        <div class="ws-chat-actions" data-testid="suggested-actions">${actions}</div>
        <form class="ws-chat-form" data-chat-form>
          <textarea name="message" rows="3" placeholder="Ask about requirements, architecture, or next tasks…" required></textarea>
          <button type="submit" class="ws-btn ws-btn--primary" data-testid="send-chat">Send</button>
        </form>
      </section>`;
  }

  function renderVersions() {
    const versions = ctx.workspace.versions || [];
    const items = versions
      .map(
        (v) => `
      <article class="ws-version" data-version-id="${escapeHtml(v.id)}">
        <div>
          <strong>${escapeHtml(v.label || v.id)}</strong>
          <p class="ws-muted">${escapeHtml(v.timestamp)} · ${escapeHtml(v.actor || 'workspace')} · ${escapeHtml(v.reason || '')}</p>
        </div>
        <button type="button" class="ws-btn ws-btn--sm" data-restore-version="${escapeHtml(v.id)}" data-testid="restore-version">Restore</button>
      </article>`
      )
      .join('');

    return `
      <section class="ws-panel" data-testid="versions-view">
        <header class="ws-panel__header">
          <div>
            <h2>Updates &amp; Sync</h2>
            <p class="ws-muted">Saved snapshots of this plan — restore any version in one click.</p>
          </div>
        </header>
        <div class="ws-stack" data-testid="versions-list">${items || '<p class="ws-empty">No snapshots yet.</p>'}</div>
      </section>`;
  }

  function renderMain() {
    switch (ctx.view) {
      case 'requirements':
        return renderRequirements();
      case 'architecture':
        return renderArchitecture();
      case 'dev-tasks':
        return renderDevTasks();
      case 'ai-chat':
        return renderAiChat();
      case 'versions':
        return renderVersions();
      case 'mission-control':
      default:
        return renderMissionControl();
    }
  }

  async function renderConnectIdeDrawer() {
    const drawer = $('[data-drawer="connect-ide"]', root);
    if (!drawer || drawer.hidden) return;

    const tokensResult = await api.listTokens();
    const tokens = tokensResult.tokens || [];
    if (!ctx.ideToken && tokens[0]?.token) ctx.ideToken = tokens[0].token;
    const tokenValue = ctx.ideToken || '<TOKEN>';
    const bundle = buildIdeInstallBundle(ctx.workspace, tokenValue, { apiBase: api.baseUrl });

    const tabs = IDE_TABS.map(
      (t) =>
        `<button type="button" class="ws-tab${ctx.ideTab === t ? ' is-active' : ''}" data-ide-tab="${t}">${escapeHtml(IDE_TAB_LABELS[t] || t)}</button>`
    ).join('');

    let panel = '';
    if (ctx.ideTab === 'cursor') {
      panel = `
        <div class="ws-ide-install" data-testid="cursor-install-block">
          <p class="ws-muted ws-ide-caption">1-click Cursor MCP install + project rules.</p>
          <a class="ws-btn ws-btn--primary ws-ide-install-btn" data-testid="cursor-deeplink" href="${escapeHtml(bundle.cursor.deeplink)}">Install in Cursor</a>
        </div>
        <label class="ws-field"><span class="ws-filename">${escapeHtml(bundle.cursor.rulesPath)}</span>
          <textarea class="ws-mono" rows="12" readonly data-copy-source>${escapeHtml(bundle.cursor.rulesMdc)}</textarea>
        </label>
        <div class="ws-alert__actions">
          <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy</button>
          <button type="button" class="ws-btn ws-btn--sm" data-download-file="${escapeHtml(bundle.cursor.rulesPath)}">Download</button>
        </div>`;
    } else if (ctx.ideTab === 'claude') {
      panel = `
        <p class="ws-muted">Copy this Claude Code MCP command.</p>
        <pre class="ws-code" data-testid="claude-command" data-copy-source>${escapeHtml(bundle.claude.command)}</pre>
        <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy command</button>`;
    } else if (ctx.ideTab === 'codex') {
      panel = `
        <label class="ws-field"><span class="ws-filename">config.toml</span>
          <textarea class="ws-mono" rows="6" readonly data-copy-source data-testid="codex-toml">${escapeHtml(bundle.codex.configToml)}</textarea>
        </label>
        <div class="ws-alert__actions">
          <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy</button>
          <button type="button" class="ws-btn ws-btn--sm" data-download-file="config.toml">Download</button>
        </div>
        <label class="ws-field"><span class="ws-filename">AGENTS.md</span>
          <textarea class="ws-mono" rows="8" readonly data-copy-source-2>${escapeHtml(bundle.codex.agentsMd)}</textarea>
        </label>`;
    } else if (ctx.ideTab === 'github-action') {
      panel = `
        <p class="ws-muted">Add this workflow to sync Specifys context in CI.</p>
        <label class="ws-field"><span class="ws-filename">${escapeHtml(bundle['github-action'].path)}</span>
          <textarea class="ws-mono" rows="14" readonly data-copy-source data-testid="github-action-yaml">${escapeHtml(bundle['github-action'].yaml)}</textarea>
        </label>
        <div class="ws-alert__actions">
          <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy</button>
          <button type="button" class="ws-btn ws-btn--sm" data-download-file="${escapeHtml(bundle['github-action'].path)}">Download</button>
        </div>`;
    } else if (ctx.ideTab === 'vscode') {
      panel = `
        <label class="ws-field"><span class="ws-filename">.mcp.json</span>
          <textarea class="ws-mono" rows="10" readonly data-copy-source data-testid="vscode-mcp">${escapeHtml(bundle.vscode.mcpJson)}</textarea>
        </label>
        <div class="ws-alert__actions">
          <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy</button>
          <button type="button" class="ws-btn ws-btn--sm" data-download-file=".mcp.json">Download</button>
        </div>`;
    } else {
      panel = `
        <label class="ws-field"><span class="ws-filename">mcp_config.json</span>
          <textarea class="ws-mono" rows="10" readonly data-copy-source data-testid="windsurf-mcp">${escapeHtml(bundle.windsurf.mcpConfig)}</textarea>
        </label>
        <div class="ws-alert__actions">
          <button type="button" class="ws-btn ws-btn--sm" data-copy-from>Copy</button>
          <button type="button" class="ws-btn ws-btn--sm" data-download-file="mcp_config.json">Download</button>
        </div>`;
    }

    const tokenList = tokens
      .map(
        (t) => `
      <li class="ws-token">
        <span>${escapeHtml(t.name || t.id)} ${t.demo ? '(demo)' : ''}</span>
        <button type="button" class="ws-btn ws-btn--sm" data-use-token="${escapeHtml(t.token || '')}">Use</button>
        <button type="button" class="ws-btn ws-btn--sm" data-delete-token="${escapeHtml(t.id)}">Delete</button>
      </li>`
      )
      .join('');

    drawer.innerHTML = `
      <header class="ws-drawer__header">
        <h2>Connect Your AI Coder</h2>
        <button type="button" class="ws-icon-btn" data-close-drawer aria-label="Close">×</button>
      </header>
      <div class="ws-drawer__body">
        <section class="ws-token-panel" data-testid="token-panel">
          <h3>Access token</h3>
          <p class="ws-muted">Create a private key so Cursor, Claude Code, or Codex can read this plan. Demo keys work offline.</p>
          <button type="button" class="ws-btn ws-btn--primary" data-create-token data-testid="create-token">Generate token</button>
          <ul class="ws-token-list">${tokenList || '<li class="ws-muted">No tokens yet.</li>'}</ul>
          <p class="ws-mono ws-token-value" data-testid="active-token">${escapeHtml(tokenValue)}</p>
        </section>
        <div class="ws-tabs">${tabs}</div>
        <div class="ws-tab-panel" data-testid="ide-tab-panel">${panel}</div>
      </div>`;
  }

  function renderCompileModal() {
    const modal = $('[data-modal="compile-prompt"]', root);
    if (!modal || modal.hidden || !ctx.compileModal) return;
    const { taskId, ide, result } = ctx.compileModal;
    const targets = ['cursor', 'claude', 'codex'];
    const tabs = targets
      .map(
        (t) =>
          `<button type="button" class="ws-tab${ide === t ? ' is-active' : ''}" data-compile-target="${t}" data-testid="compile-target-${t}">${escapeHtml(IDE_TAB_LABELS[t] || t)}</button>`
      )
      .join('');
    const tokens = result?.meta?.estimatedTokens || Math.max(1, Math.round(String(result?.executionBrief || '').length / 4));
    const rules =
      ide === 'cursor' && result?.rulesFile
        ? `<label class="ws-field"><span class="ws-filename">${escapeHtml(result.rulesFile.path || '.cursor/rules/specifys.mdc')}</span>
            <textarea class="ws-mono" rows="10" readonly data-testid="compile-rules-preview">${escapeHtml(result.rulesFile.content || '')}</textarea>
          </label>`
        : ide === 'cursor'
          ? `<p class="ws-muted">Cursor rules preview unavailable for this compile.</p>`
          : '';

    modal.innerHTML = `
      <div class="ws-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="compile-prompt-title">
        <header class="ws-modal__header">
          <div>
            <h2 id="compile-prompt-title">Compile Agent Prompt</h2>
            <p class="ws-muted">Task ${escapeHtml(taskId)} · <span data-testid="compile-token-badge">${tokens} tokens</span></p>
          </div>
          <button type="button" class="ws-icon-btn" data-close-modal aria-label="Close">×</button>
        </header>
        <div class="ws-tabs" data-testid="compile-ide-tabs">${tabs}</div>
        <label class="ws-field"><span>Compiled prompt</span>
          <textarea class="ws-mono ws-modal__preview" rows="14" readonly data-testid="compile-prompt-preview">${escapeHtml(result?.executionBrief || '')}</textarea>
        </label>
        ${rules}
        <footer class="ws-modal__footer">
          <button type="button" class="ws-btn" data-copy-compile data-testid="copy-compile-prompt">Copy</button>
          <button type="button" class="ws-btn" data-download-compile data-testid="download-compile-prompt">Download</button>
          <button type="button" class="ws-btn ws-btn--primary" data-close-modal>Done</button>
        </footer>
      </div>`;
  }

  function renderExportModal() {
    const modal = $('[data-modal="export-pack"]', root);
    if (!modal || modal.hidden) return;
    const pack = exportAgentPack(ctx.workspace);
    const files = Object.entries(pack.files);
    const first = files[0];
    const tabs = files
      .map(
        ([name], i) =>
          `<button type="button" class="ws-tab ws-tab--filename${i === 0 ? ' is-active' : ''}" data-pack-file="${escapeHtml(name)}">${escapeHtml(name)}</button>`
      )
      .join('');

    modal.innerHTML = `
      <div class="ws-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="export-pack-title">
        <header class="ws-modal__header">
          <div>
            <h2 id="export-pack-title">Export Agent Pack</h2>
            <p class="ws-muted" data-testid="agents-token-meta">AGENTS.md ${pack.agentsTokens}/${pack.budget} tokens</p>
          </div>
          <button type="button" class="ws-icon-btn" data-close-modal aria-label="Close">×</button>
        </header>
        <div class="ws-tabs">${tabs}</div>
        <textarea class="ws-mono ws-modal__preview" rows="16" readonly data-pack-preview data-testid="pack-preview">${escapeHtml(first?.[1] || '')}</textarea>
        <footer class="ws-modal__footer">
          <button type="button" class="ws-btn" data-copy-pack>Copy file</button>
          <button type="button" class="ws-btn" data-download-pack>Download file</button>
          <button type="button" class="ws-btn ws-btn--primary" data-download-all-pack>Download all</button>
        </footer>
      </div>`;
    modal._pack = pack;
    modal._activeFile = first?.[0];
  }

  function renderShareModal() {
    const modal = $('[data-modal="share"]', root);
    if (!modal || modal.hidden) return;
    const share = ctx.workspace.share || {};
    const feedback = ctx.shareFeedback
      ? `<p class="ws-share-feedback" data-testid="share-signin-prompt" role="status">${escapeHtml(ctx.shareFeedback)}</p>`
      : '';
    modal.innerHTML = `
      <div class="ws-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <header class="ws-modal__header">
          <h2 id="share-title">Share</h2>
          <button type="button" class="ws-icon-btn" data-close-modal aria-label="Close">×</button>
        </header>
        <div class="ws-modal__body">
          <p class="ws-muted">Create an opt-in read-only link so teammates can view this spec without editing it.</p>
          ${feedback}
          <div class="ws-share-row">
            <input type="text" readonly data-testid="share-url" value="${escapeHtml(share.url || '')}" placeholder="No active share link" />
            <button type="button" class="ws-btn" data-copy-share ${share.url ? '' : 'disabled'}>Copy</button>
          </div>
        </div>
        <footer class="ws-modal__footer">
          <button type="button" class="ws-btn ws-btn--primary" data-enable-share data-testid="enable-share">Enable share</button>
          <button type="button" class="ws-btn" data-revoke-share data-testid="revoke-share" ${share.enabled ? '' : 'disabled'}>Revoke</button>
        </footer>
      </div>`;
  }

  function render() {
    root.innerHTML = shellHtml();
    const main = $('#ws-main', root);
    if (main) main.innerHTML = renderMain();
    bindShellEvents();
  }

  async function loadTemplate(templateId) {
    try {
      const canonical = canonicalizeProjectId(templateId) || templateId;
      let workspace;
      if (isWorkspaceTemplateId(canonical)) {
        workspace = adaptTemplateToWorkspace(canonical, {
          specId: `template-${canonical}`,
          title: undefined
        });
      } else {
        workspace = createDemoWorkspace(canonical);
      }
      ctx.specId = workspace.id;
      ctx.templateId = workspace.templateId || canonical;
      ctx.workspace = workspace;
      ctx.source = 'demo';
      ctx.notFoundFallback = false;
      await persist();
      const url = new URL(window.location.href);
      url.searchParams.set('id', ctx.specId);
      url.searchParams.set('demo', '1');
      if (isWorkspaceTemplateId(canonical)) {
        url.searchParams.set('template', canonical);
      } else {
        url.searchParams.delete('template');
      }
      window.history.replaceState({}, '', url);
      render();
      toast(`Loaded ${workspace.title || canonical}`, 'success');
    } catch (err) {
      toast(err?.message || 'Could not load template', 'error');
    }
  }

  async function runDriftScan() {
    if (ctx.driftBusy) return;
    ctx.driftBusy = true;
    render();
    const result = await api.driftScan(ctx.specId, { workspace: ctx.workspace });
    const incoming = Array.isArray(result.alerts) ? result.alerts : [];
    const existing = Array.isArray(ctx.workspace.driftAlerts) ? ctx.workspace.driftAlerts : [];
    const byId = new Map(existing.map((a) => [a.id, a]));
    for (const alert of incoming) byId.set(alert.id, alert);
    ctx.workspace = {
      ...ctx.workspace,
      driftAlerts: Array.from(byId.values())
    };
    await persist();
    ctx.driftBusy = false;
    const top = incoming[0];
    trackSafe(() =>
      trackSpecDriftDetected({
        project_id: ctx.specId,
        drift_severity: top?.severity || 'medium',
        source: result.source
      })
    );
    render();
    toast(
      result.fallback
        ? `AI drift scan fallback · ${incoming.length} alert(s)`
        : `AI drift scan complete · ${incoming.length} alert(s)`,
      'success'
    );
  }

  async function runCompilePrompt(taskId, ide = 'cursor', opts = {}) {
    const shouldOpen = opts.shouldOpen !== false;
    if (!taskId || ctx.compileBusy) return;
    ctx.compileBusy = true;
    render();
    const result = await api.compilePrompt(ctx.specId, taskId, {
      ide,
      workspace: ctx.workspace
    });
    ctx.compileModal = { taskId, ide, result };
    trackSafe(() =>
      trackNextAgentTaskLaunched({
        project_id: ctx.specId,
        task_id: taskId,
        ide,
        source: result.source
      })
    );
    ctx.compileBusy = false;
    render();
    if (shouldOpen) {
      openModal('compile-prompt');
      renderCompileModal();
    }
    toast(
      result.fallback
        ? `Compiled ${IDE_TAB_LABELS[ide] || ide} prompt (demo)`
        : `Compiled ${IDE_TAB_LABELS[ide] || ide} prompt`,
      'success'
    );
  }

  function bindShellEvents() {
    bindToolbarMenus(root);

    root.onclick = async (event) => {
      const t = event.target.closest('[data-nav], [data-action], [data-close-drawer], [data-close-modal], [data-drawer-backdrop], [data-jump-req], [data-ack-drift], [data-approve-proposal], [data-reject-proposal], [data-copy-next-prompt], [data-copy-agents-md], [data-copy-paste-guide], [data-add-req], [data-save-req], [data-refine-req], [data-impact-req], [data-save-arch], [data-add-task], [data-toggle-task], [data-copy-task-prompt], [data-apply-action], [data-restore-version], [data-ide-tab], [data-create-token], [data-use-token], [data-delete-token], [data-copy-from], [data-download-file], [data-pack-file], [data-copy-pack], [data-download-pack], [data-download-all-pack], [data-enable-share], [data-revoke-share], [data-copy-share], [data-load-template], [data-drift-scan], [data-compile-prompt], [data-compile-target], [data-copy-compile], [data-download-compile], [data-testid="cursor-deeplink"]');
      if (!t) return;

      if (t.matches('[data-nav]')) {
        setView(t.getAttribute('data-nav'));
        return;
      }
      if (t.matches('[data-load-template]')) {
        await loadTemplate(t.getAttribute('data-load-template'));
        return;
      }
      if (t.matches('[data-drift-scan]')) {
        await runDriftScan();
        return;
      }
      if (t.matches('[data-compile-prompt]')) {
        const ideSelect = root.querySelector('[data-compile-ide]');
        const ide =
          t.getAttribute('data-ide') ||
          ideSelect?.value ||
          ctx.compileModal?.ide ||
          'cursor';
        await runCompilePrompt(t.getAttribute('data-compile-prompt'), ide);
        return;
      }
      if (t.matches('[data-compile-target]')) {
        const ide = t.getAttribute('data-compile-target') || 'cursor';
        const taskId = ctx.compileModal?.taskId;
        if (taskId) await runCompilePrompt(taskId, ide);
        return;
      }
      if (t.matches('[data-copy-compile]')) {
        const preview = root.querySelector('[data-testid="compile-prompt-preview"]');
        await copyText(preview?.value || '');
        toast('Compiled prompt copied', 'success');
        return;
      }
      if (t.matches('[data-download-compile]')) {
        const preview = root.querySelector('[data-testid="compile-prompt-preview"]');
        const ide = ctx.compileModal?.ide || 'cursor';
        downloadText(`agent-prompt-${ide}.md`, preview?.value || '');
        return;
      }
      if (t.matches('[data-action="sign-in"]')) {
        startSignIn();
        return;
      }
      if (t.matches('[data-action="sign-out"]')) {
        await signOut();
        ctx.authUser = null;
        render();
        return;
      }
      if (t.matches('[data-action="connect-ide"]')) {
        openDrawer('connect-ide');
        await renderConnectIdeDrawer();
        trackSafe(() =>
          trackIdeConnectOpened({ project_id: ctx.specId, source: ctx.source })
        );
        return;
      }
      if (t.matches('[data-action="export-pack"]')) {
        openModal('export-pack');
        renderExportModal();
        return;
      }
      if (t.matches('[data-action="share"]')) {
        openModal('share');
        renderShareModal();
        return;
      }
      if (t.matches('[data-close-drawer], [data-drawer-backdrop]')) {
        closeDrawers();
        return;
      }
      if (t.matches('[data-close-modal]')) {
        closeModals();
        return;
      }
      if (t.matches('[data-jump-req]')) {
        const id = t.getAttribute('data-jump-req');
        setView('requirements');
        requestAnimationFrame(() => {
          const card = root.querySelector(`[data-req-id="${id}"]`);
          card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return;
      }
      if (t.matches('[data-ack-drift]')) {
        ctx.workspace = acknowledgeDrift(ctx.workspace, t.getAttribute('data-ack-drift'));
        await persist();
        render();
        toast('Drift acknowledged');
        return;
      }
      if (t.matches('[data-approve-proposal]')) {
        const proposalId = t.getAttribute('data-approve-proposal');
        const result = approveProposal(ctx.workspace, proposalId);
        ctx.workspace = result.workspace;
        await persist();
        trackSafe(() =>
          trackRequirementProposalReviewed('approved', {
            project_id: ctx.specId,
            req_id: result.proposal?.requirementId
          })
        );
        render();
        toast('Proposal approved · version snapshot saved', 'success');
        return;
      }
      if (t.matches('[data-reject-proposal]')) {
        const proposalId = t.getAttribute('data-reject-proposal');
        const proposal = (ctx.workspace.proposals || []).find((p) => p.id === proposalId);
        ctx.workspace = rejectProposal(ctx.workspace, proposalId);
        await persist();
        trackSafe(() =>
          trackRequirementProposalReviewed('rejected', {
            project_id: ctx.specId,
            req_id: proposal?.requirementId
          })
        );
        render();
        toast('Proposal rejected');
        return;
      }
      if (t.matches('[data-copy-next-prompt]')) {
        const next = selectNextTaskForAgent(ctx.workspace);
        await copyText(buildAgentPrompt(next, ctx.workspace));
        trackSafe(() =>
          trackNextAgentTaskLaunched({
            project_id: ctx.specId,
            task_id: next?.id,
            source: 'copy_prompt'
          })
        );
        toast('Agent prompt copied', 'success');
        return;
      }
      if (t.matches('[data-copy-agents-md]')) {
        const source = root.querySelector('[data-agents-md-source]');
        const text = source?.value || buildCodexAgentsMd(ctx.workspace);
        const ok = await copyText(text);
        if (ok) {
          trackJourneyStepAsync('agents_md_copied', {
            meta: { surface: 'workspace-ide-sync' }
          });
        }
        toast(ok ? 'AGENTS.md copied — paste it into your AI coding tool' : 'Could not copy — select the text manually', ok ? 'success' : 'error');
        return;
      }
      if (t.matches('[data-copy-paste-guide]')) {
        const source = root.querySelector('[data-paste-guide-source]');
        const ok = await copyText(source?.value || '');
        toast(ok ? 'Paste instructions copied' : 'Could not copy — try again', ok ? 'success' : 'error');
        return;
      }
      if (t.matches('[data-add-req]')) {
        ctx.workspace = addRequirement(ctx.workspace, { title: 'New requirement' });
        await persist();
        setView('requirements');
        toast('Requirement added');
        return;
      }
      if (t.matches('[data-save-req]')) {
        const id = t.getAttribute('data-save-req');
        const title = root.querySelector(`[data-req-title="${id}"]`)?.value;
        const description = root.querySelector(`[data-req-desc="${id}"]`)?.value;
        const status = root.querySelector(`[data-req-status="${id}"]`)?.value;
        ctx.workspace = updateRequirement(ctx.workspace, id, { title, description, status });
        await persist();
        render();
        toast('Requirement saved', 'success');
        return;
      }
      if (t.matches('[data-refine-req]')) {
        const id = t.getAttribute('data-refine-req');
        const req = (ctx.workspace.requirements || []).find((r) => r.id === id);
        const refined = await api.refineSection(ctx.specId, {
          targetType: 'requirement',
          targetId: id,
          instruction: 'Tighten acceptance criteria and clarify outcomes.',
          current: req,
          applyMode: 'preview'
        });
        const out = root.querySelector(`[data-req-result="${id}"]`);
        if (out) {
          out.hidden = false;
          out.textContent = JSON.stringify(refined.result?.refined || refined.result, null, 2);
        }
        toast(refined.fallback ? 'Refine fallback preview' : 'Refine preview ready');
        return;
      }
      if (t.matches('[data-impact-req]')) {
        const id = t.getAttribute('data-impact-req');
        const req = (ctx.workspace.requirements || []).find((r) => r.id === id);
        const preview = await api.impactPreview(ctx.specId, {
          targetType: 'requirement',
          targetId: id,
          proposedChange: { title: req?.title, description: req?.description }
        });
        const out = root.querySelector(`[data-req-result="${id}"]`);
        if (out) {
          out.hidden = false;
          out.textContent = JSON.stringify(preview.preview, null, 2);
        }
        toast(preview.fallback ? 'Impact fallback preview' : 'Impact preview ready');
        return;
      }
      if (t.matches('[data-save-arch]')) {
        const summary = root.querySelector('[data-arch-summary]')?.value || '';
        const mermaid = root.querySelector('[data-arch-mermaid]')?.value || '';
        ctx.workspace = {
          ...ctx.workspace,
          architecture: { ...(ctx.workspace.architecture || {}), summary, mermaid }
        };
        await persist();
        toast('Architecture saved', 'success');
        return;
      }
      if (t.matches('[data-add-task]')) {
        ctx.workspace = addTask(ctx.workspace, { title: 'New task', status: 'todo' });
        await persist();
        render();
        toast('Task added');
        return;
      }
      if (t.matches('[data-toggle-task]')) {
        const id = t.getAttribute('data-toggle-task');
        ctx.workspace = toggleTaskDone(ctx.workspace, id);
        await persist();
        render();
        return;
      }
      if (t.matches('[data-copy-task-prompt]')) {
        const id = t.getAttribute('data-copy-task-prompt');
        await copyText(buildTaskPrompt(ctx.workspace, id));
        toast('Task prompt copied', 'success');
        return;
      }
      if (t.matches('[data-apply-action]')) {
        const id = t.getAttribute('data-apply-action');
        const action = (ctx.workspace.chat?.suggestedActions || []).find((a) => a.id === id);
        const remote = await api.applyChatAction(ctx.specId, action);
        ctx.workspace = applySuggestedActionLocally(ctx.workspace, action);
        if (ctx.workspace.chat) {
          ctx.workspace.chat.suggestedActions = (ctx.workspace.chat.suggestedActions || []).filter(
            (a) => a.id !== id
          );
        }
        await persist();
        render();
        toast(remote.fallback ? 'Applied locally (demo)' : 'Applied to spec', 'success');
        return;
      }
      if (t.matches('[data-restore-version]')) {
        const id = t.getAttribute('data-restore-version');
        ctx.workspace = restoreVersion(ctx.workspace, id);
        await persist();
        render();
        toast('Version restored', 'success');
        return;
      }
      if (t.matches('[data-ide-tab]')) {
        ctx.ideTab = t.getAttribute('data-ide-tab');
        await renderConnectIdeDrawer();
        return;
      }
      if (t.matches('[data-create-token]')) {
        const created = await api.createToken({ name: 'Workspace MCP token' });
        ctx.ideToken = created.token?.token || created.token;
        trackSafe(() =>
          trackIdeTokenCreated({
            project_id: ctx.specId,
            source: created.source || (created.fallback ? 'demo' : 'api'),
            status: 'created'
          })
        );
        await renderConnectIdeDrawer();
        toast(created.fallback ? 'Demo token generated' : 'Token generated', 'success');
        return;
      }
      if (t.matches('[data-testid="cursor-deeplink"]')) {
        trackSafe(() =>
          trackCursorDeeplinkClicked({ project_id: ctx.specId, ide: 'cursor' })
        );
        return;
      }
      if (t.matches('[data-use-token]')) {
        ctx.ideToken = t.getAttribute('data-use-token');
        await renderConnectIdeDrawer();
        return;
      }
      if (t.matches('[data-delete-token]')) {
        await api.deleteToken(t.getAttribute('data-delete-token'));
        await renderConnectIdeDrawer();
        toast('Token deleted');
        return;
      }
      if (t.matches('[data-copy-from]')) {
        const source = t.closest('.ws-tab-panel, .ws-drawer__body')?.querySelector('[data-copy-source]');
        if (source) {
          await copyText(source.value || source.textContent || '');
          if (ctx.ideTab === 'claude') {
            trackSafe(() =>
              trackClaudeMcpCommandCopied({ project_id: ctx.specId, ide: 'claude' })
            );
          } else if (ctx.ideTab === 'codex') {
            trackSafe(() =>
              trackCodexConfigCopied({ project_id: ctx.specId, ide: 'codex' })
            );
          }
          toast('Copied', 'success');
        }
        return;
      }
      if (t.matches('[data-download-file]')) {
        const filename = t.getAttribute('data-download-file');
        const source = t.closest('.ws-tab-panel, .ws-drawer__body')?.querySelector('[data-copy-source]');
        downloadText(filename.split('/').pop(), source?.value || source?.textContent || '');
        return;
      }
      if (t.matches('[data-pack-file]')) {
        const modal = $('[data-modal="export-pack"]', root);
        const name = t.getAttribute('data-pack-file');
        modal._activeFile = name;
        $all('[data-pack-file]', modal).forEach((btn) =>
          btn.classList.toggle('is-active', btn.getAttribute('data-pack-file') === name)
        );
        const preview = $('[data-pack-preview]', modal);
        if (preview && modal._pack) preview.value = modal._pack.files[name] || '';
        return;
      }
      if (t.matches('[data-copy-pack]')) {
        const modal = $('[data-modal="export-pack"]', root);
        const preview = $('[data-pack-preview]', modal);
        await copyText(preview?.value || '');
        toast('Copied', 'success');
        return;
      }
      if (t.matches('[data-download-pack]')) {
        const modal = $('[data-modal="export-pack"]', root);
        const preview = $('[data-pack-preview]', modal);
        downloadText((modal._activeFile || 'file.md').split('/').pop(), preview?.value || '');
        return;
      }
      if (t.matches('[data-download-all-pack]')) {
        const modal = $('[data-modal="export-pack"]', root);
        const pack = modal._pack;
        if (!pack) return;
        for (const [name, content] of Object.entries(pack.files)) {
          downloadText(name.split('/').pop(), content);
        }
        toast('Downloaded pack files', 'success');
        return;
      }
      if (t.matches('[data-enable-share]')) {
        if (!ctx.authUser) {
          ctx.shareFeedback = 'Sign in to enable sharing. Demo mode cannot publish a live share link.';
          renderShareModal();
          return;
        }
        ctx.shareFeedback = '';
        const result = await api.enableShare(ctx.specId);
        const share = result.share?.share || result.share;
        ctx.workspace = {
          ...ctx.workspace,
          share: {
            enabled: true,
            token: share?.token || null,
            url: share?.url || null
          }
        };
        await persist();
        renderShareModal();
        toast(result.fallback ? 'Demo share link ready' : 'Share enabled', 'success');
        return;
      }
      if (t.matches('[data-focus-templates]')) {
        const switcher = root.querySelector('[data-testid="template-switcher"]');
        switcher?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        const pickerToggle = root.querySelector('[data-testid="template-switcher-picker-toggle"]');
        if (pickerToggle && pickerToggle.getAttribute('aria-expanded') !== 'true') {
          pickerToggle.click();
        }
        toast('Pick a template');
        return;
      }
      if (t.matches('[data-action="focus-traceability"]')) {
        setView('mission-control');
        requestAnimationFrame(() => {
          root.querySelector('[data-testid="traceability-matrix"]')?.scrollIntoView?.({
            behavior: 'smooth',
            block: 'start'
          });
        });
        return;
      }
      if (t.matches('[data-action="focus-proposals"]')) {
        setView('mission-control');
        requestAnimationFrame(() => {
          root.querySelector('[data-testid="proposals-inbox"]')?.scrollIntoView?.({
            behavior: 'smooth',
            block: 'start'
          });
        });
        return;
      }
      if (t.matches('[data-revoke-share]')) {
        await api.revokeShare(ctx.specId);
        ctx.workspace = { ...ctx.workspace, share: { enabled: false, token: null, url: null } };
        await persist();
        renderShareModal();
        toast('Share revoked');
        return;
      }
      if (t.matches('[data-copy-share]')) {
        const input = root.querySelector('[data-testid="share-url"]');
        await copyText(input?.value || '');
        toast('Share URL copied', 'success');
      }
    };

    root.onchange = (event) => {
      const t = event.target;
      if (t.matches('[data-task-status-filter]')) {
        ctx.taskFilter = { ...ctx.taskFilter, status: t.value };
        render();
      }
    };

    root.oninput = (event) => {
      const t = event.target;
      if (t.matches('[data-task-query]')) {
        ctx.taskFilter = { ...ctx.taskFilter, query: t.value };
      }
    };

    const chatForm = root.querySelector('[data-chat-form]');
    if (chatForm) {
      chatForm.onsubmit = async (event) => {
        event.preventDefault();
        const message = new FormData(chatForm).get('message');
        const text = String(message || '').trim();
        if (!text) return;
        const history = [...(ctx.workspace.chat?.messages || []), { role: 'user', content: text }];
        const result = await api.sendChatMessage({
          specId: ctx.specId,
          message: text,
          threadId: ctx.workspace.chat?.threadId
        });
        const data = result.result || {};
        ctx.workspace = {
          ...ctx.workspace,
          chat: {
            threadId: data.threadId || ctx.workspace.chat?.threadId || null,
            messages: [
              ...history,
              { role: 'assistant', content: data.response || '' }
            ],
            suggestedActions: data.suggestedActions || []
          }
        };
        await persist();
        render();
      };
    }
  }

  const attachAuthListener = () =>
    onAuthChange((user) => {
      ctx.authUser = user;
      const slot = root.querySelector('[data-role="auth-slot"]');
      if (slot) slot.innerHTML = renderAuthControlsHtml(user);
      const moreSlot = root.querySelector('[data-role="more-menu-slot"]');
      if (moreSlot) moreSlot.innerHTML = moreMenuHtml();
      bindToolbarMenus(root);
    }).catch(() => {});

  if (!forceDemo) {
    // Wait for Firebase Auth restore so the first workspace GET carries Bearer token.
    try {
      await ensureAuthSession();
      ctx.authUser = (await waitForAuthReady(4000)) || getCurrentUser();
    } catch {
      ctx.authUser = null;
    }
    attachAuthListener();
  } else {
    ensureAuthSession()
      .then(attachAuthListener)
      .catch(() => {});
  }

  if (wizardPreview) {
    const loadedPreview = loadWizardPreviewWorkspace(
      options.storage || globalThis.sessionStorage || null
    );
    if (loadedPreview?.workspace) {
      ctx.workspace = loadedPreview.workspace;
      ctx.specTitle = loadedPreview.workspace.title || null;
      ctx.specId = 'wizard-preview';
      ctx.templateId = null;
      ctx.source = 'preview';
      ctx.notFoundFallback = false;
      // Never call GET /api/v2/workspace/wizard-preview — stay offline.
    } else {
      // Empty/missing preview — soft fallback without the LaunchPad demo claim.
      ctx.workspace = {
        ...createDemoWorkspace(DEFAULT_WORKSPACE_SPEC_ID),
        title: 'Untitled Preview Spec',
        mode: 'preview',
        id: 'wizard-preview'
      };
      ctx.specId = 'wizard-preview';
      ctx.source = 'preview';
      ctx.notFoundFallback = false;
      toast('Preview Spec not found — regenerate from the Idea Wizard', 'error');
    }
  } else if (forceDemo) {
    try {
      // Always resolve by exact project id so Spec↔Workspace handoff preserves identity.
      ctx.workspace = createDemoWorkspace(ctx.specId);
      if (ctx.notFoundFallback) {
        // Keep demo content but do not advertise the bogus id as the project badge.
        ctx.specId = ctx.workspace.id;
      }
      ctx.templateId = ctx.workspace.templateId || ctx.templateId;
      ctx.source = 'demo';
      await persist();
    } catch {
      const loaded = await api.getWorkspace(ctx.specId);
      ctx.workspace = loaded.workspace;
      ctx.source = loaded.source;
    }
  } else {
    try {
      const loaded = await api.getWorkspace(ctx.specId);
      ctx.workspace = loaded.workspace;
      ctx.source = loaded.source;
      const apiTitle =
        loaded.workspace?.title ||
        loaded.title ||
        loaded.workspace?.name ||
        null;
      if (apiTitle) {
        ctx.specTitle = apiTitle;
        if (!ctx.workspace.title) {
          ctx.workspace = { ...ctx.workspace, title: apiTitle };
        }
      }
      if (loaded.source === 'api') {
        ctx.notFoundFallback = false;
      } else if (loaded.fallback && loaded.source === 'demo') {
        // Live fetch failed — show the sign-in / not-found banner with demo content.
        ctx.notFoundFallback = true;
        ctx.requestedId = requestedId;
        ctx.specId = ctx.workspace.id || DEFAULT_WORKSPACE_SPEC_ID;
        ctx.templateId = ctx.workspace.templateId || ctx.templateId;
      }
    } catch {
      ctx.notFoundFallback = true;
      ctx.workspace = createDemoWorkspace(DEFAULT_WORKSPACE_SPEC_ID);
      ctx.specId = ctx.workspace.id;
      ctx.templateId = ctx.workspace.templateId;
      ctx.source = 'demo';
    }
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeDrawers();
    closeModals();
  });

  render();
  trackSafe(() =>
    trackWorkspaceV2Opened({
      project_id: ctx.specId,
      template_id: ctx.templateId || ctx.workspace?.templateId || undefined,
      source: ctx.source
    })
  );
  trackJourneyStepAsync('workspace_opened', {
    dedupeKey: String(ctx.specId || 'workspace'),
    meta: {
      surface: 'workspace',
      href: typeof window !== 'undefined' ? window.location.pathname : '/pages/workspace.html'
    },
    getAuthToken: options.getAuthToken || options.getToken || getAuthToken
  });

  return {
    getWorkspace: () => ctx.workspace,
    getView: () => ctx.view,
    setView,
    api,
    render
  };
}

if (typeof window !== 'undefined') {
  window.SpecifysWorkspaceV2 = { bootWorkspaceApp };
}
