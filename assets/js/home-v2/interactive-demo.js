/**
 * Homepage interactive live demo — 6 real templates × rich lifecycle stage panels.
 */

import {
  DEMO_STAGES,
  HOME_TEMPLATES,
  IDE_AGENTS,
  TEMPLATE_PREVIEWS,
  openProductHref,
  productHref
} from './homeDemoData.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getTemplate(id) {
  return HOME_TEMPLATES.find((t) => t.id === id) || HOME_TEMPLATES[4];
}

function getPreview(id) {
  return TEMPLATE_PREVIEWS[id] || TEMPLATE_PREVIEWS['mobile-app'];
}

function priorityClass(priority) {
  if (priority === 'P0') return 'hv-prio hv-prio--p0';
  if (priority === 'P1') return 'hv-prio hv-prio--p1';
  return 'hv-prio';
}

function statusClass(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'done') return 'hv-status hv-status--ok';
  if (key === 'drift') return 'hv-status hv-status--danger';
  return 'hv-status hv-status--info';
}

function wireframeMarkup(layout) {
  if (layout === 'board') {
    return `<div class="hv-wire hv-wire--board" aria-hidden="true">
      <span class="hv-wire__bar"></span>
      <div class="hv-wire__cols"><i></i><i></i><i></i></div>
    </div>`;
  }
  if (layout === 'chart') {
    return `<div class="hv-wire hv-wire--chart" aria-hidden="true">
      <span class="hv-wire__bar"></span>
      <div class="hv-wire__bars"><i></i><i></i><i></i><i></i></div>
    </div>`;
  }
  if (layout === 'queue') {
    return `<div class="hv-wire hv-wire--queue" aria-hidden="true">
      <span class="hv-wire__bar"></span>
      <span class="hv-wire__row"></span>
      <span class="hv-wire__row hv-wire__row--accent"></span>
      <span class="hv-wire__row"></span>
    </div>`;
  }
  if (layout === 'detail') {
    return `<div class="hv-wire hv-wire--detail" aria-hidden="true">
      <span class="hv-wire__bar"></span>
      <span class="hv-wire__block"></span>
      <span class="hv-wire__row"></span>
      <span class="hv-wire__row hv-wire__row--short"></span>
    </div>`;
  }
  if (layout === 'form') {
    return `<div class="hv-wire hv-wire--form" aria-hidden="true">
      <span class="hv-wire__bar"></span>
      <span class="hv-wire__field"></span>
      <span class="hv-wire__field"></span>
      <span class="hv-wire__cta"></span>
    </div>`;
  }
  return `<div class="hv-wire hv-wire--list" aria-hidden="true">
    <span class="hv-wire__bar"></span>
    <span class="hv-wire__row"></span>
    <span class="hv-wire__row"></span>
    <span class="hv-wire__row"></span>
    <span class="hv-wire__fab"></span>
  </div>`;
}

function renderBrief(template, preview) {
  const brief = preview.brief;
  const reqs = (brief.requirements || [])
    .map(
      (req) => `<li class="hv-req-row">
        <code class="hv-id-pill">${escapeHtml(req.id)}</code>
        <div class="hv-req-row__body">
          <strong>${escapeHtml(req.title)}</strong>
          <div class="hv-req-row__meta">
            <span class="${priorityClass(req.priority)}">${escapeHtml(req.priority)}</span>
            <span>${escapeHtml(String(req.screens))} screen${req.screens === 1 ? '' : 's'}</span>
            <span>${escapeHtml(String(req.tasks))} task${req.tasks === 1 ? '' : 's'}</span>
          </div>
        </div>
      </li>`
    )
    .join('');

  const acceptance = (brief.acceptance || [])
    .map((item) => `<li><span class="hv-compare__check" aria-hidden="true">✓</span><span>${escapeHtml(item)}</span></li>`)
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>${escapeHtml(template.shortTitle)} — Spec 2.0 brief</h3>
      <p class="hv-muted">${escapeHtml(brief.summary)}</p>
      <ul class="hv-req-list">${reqs}</ul>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'spec'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Brief details</h3>
      <dl class="hv-brief-meta">
        <div><dt>Target users</dt><dd>${escapeHtml(brief.targetUsers)}</dd></div>
        <div><dt>Core outcome</dt><dd>${escapeHtml(brief.coreOutcome)}</dd></div>
        <div><dt>Stack</dt><dd><code>${escapeHtml(brief.stack)}</code></dd></div>
      </dl>
      <h4 class="hv-panel__sub">Acceptance criteria</h4>
      <ul class="hv-accept-list">${acceptance}</ul>
      <p class="hv-demo-badge">DEMO DATA</p>
    </div>
  `;
}

function renderScreens(template, preview, activeScreenId) {
  const screens = preview.screens || [];
  const activeId = activeScreenId || screens[1]?.id || screens[0]?.id;
  const active = screens.find((s) => s.id === activeId) || screens[0];

  const cards = screens
    .map((screen) => {
      const isActive = screen.id === active?.id ? ' is-active' : '';
      const reqBadges = (screen.reqs || [])
        .map((id) => `<code class="hv-id-pill">${escapeHtml(id)}</code>`)
        .join('');
      return `<button type="button" class="hv-screen-card${isActive}" data-select-screen="${escapeHtml(screen.id)}">
        <div class="hv-screen-card__head">
          <span class="hv-screen-btn__id">${escapeHtml(screen.id)}</span>
          <span class="hv-screen-btn__name">${escapeHtml(screen.title)}</span>
        </div>
        ${wireframeMarkup(screen.layout)}
        <div class="hv-screen-card__reqs">${reqBadges}</div>
      </button>`;
    })
    .join('');

  const activeReqs = (active?.reqs || [])
    .map((id) => `<code class="hv-id-pill">${escapeHtml(id)}</code>`)
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Screen map</h3>
      <p class="hv-muted">Three ${escapeHtml(template.shortTitle)} screens with REQ-linked wireframes. Click a card to focus it.</p>
      <div class="hv-screen-grid hv-screen-map">${cards}</div>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'spec'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Active screen</h3>
      <p class="hv-muted"><strong>${escapeHtml(active?.id || '')}</strong> · ${escapeHtml(active?.title || '')}</p>
      ${wireframeMarkup(active?.layout || 'list')}
      <div class="hv-screen-card__reqs" style="margin-top:0.75rem;">${activeReqs}</div>
      <p class="hv-muted" style="margin-top:0.75rem;margin-bottom:0;">Each wireframe carries clickable REQ chips in Spec 2.0.</p>
    </div>
  `;
}

function renderTraceability(template, preview) {
  const rows = (preview.traceability || [])
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.req)}</code></td>
        <td><code>${escapeHtml(row.screen)}</code></td>
        <td><code>${escapeHtml(row.task)}</code></td>
        <td><span class="${statusClass(row.status)}">${escapeHtml(row.status)}</span></td>
      </tr>`
    )
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Traceability Matrix</h3>
      <p class="hv-muted">${escapeHtml(template.shortTitle)} · Requirement → Screen → Task → Status · DEMO DATA</p>
      <table class="hv-matrix">
        <thead>
          <tr><th>Requirement</th><th>Screen</th><th>Task</th><th>Status</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'workspace'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Coverage</h3>
      <div class="hv-cp__card-head">
        <span>Traceability · Coverage ${escapeHtml(String(preview.coverage))}%</span>
        <span class="hv-cp__progress"><span class="hv-cp__progress-fill" data-coverage="${escapeHtml(String(preview.coverage))}"></span></span>
      </div>
      <ul class="hv-chips">
        <li>Done</li>
        <li>In progress</li>
        <li>Drift</li>
      </ul>
      <p class="hv-muted" style="margin-bottom:0;">Tasks + Coverage stay visible so you can see what's built vs. missing.</p>
    </div>
  `;
}

function renderDrift(template, preview, driftState) {
  const drift = preview.drift;
  const state = driftState || 'pending';
  let outcome = '';
  if (state === 'approved') {
    outcome = `<p class="hv-drift-outcome hv-drift-outcome--ok" data-drift-outcome>Approved — Spec &amp; AGENTS.md updated</p>`;
  } else if (state === 'dismissed') {
    outcome = `<p class="hv-drift-outcome" data-drift-outcome>Dismissed</p>`;
  }

  const actions =
    state === 'pending'
      ? `<div class="hv-cp__proposal-actions">
          <button type="button" class="hv-btn hv-btn--primary hv-btn--sm" data-drift-action="approve">Approve</button>
          <button type="button" class="hv-btn hv-btn--ghost hv-btn--sm" data-drift-action="dismiss">Dismiss</button>
        </div>`
      : `<div class="hv-cp__proposal-actions">
          <button type="button" class="hv-btn hv-btn--secondary hv-btn--sm" data-drift-action="reset">Reset preview</button>
        </div>`;

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Drift &amp; Change Proposals</h3>
      <p class="hv-muted"><span class="hv-cp__drift-chip">Drift detected</span> on <code>${escapeHtml(drift.screen)}</code> · <code>${escapeHtml(drift.req)}</code></p>
      <p class="hv-muted">${escapeHtml(drift.summary)}</p>
      <div class="hv-diff" aria-label="Code versus spec diff">
        <div class="hv-diff__col">
          <span class="hv-diff__label">Code</span>
          <pre class="hv-code hv-code--compact">${escapeHtml(drift.codeSnippet)}</pre>
        </div>
        <div class="hv-diff__col">
          <span class="hv-diff__label">Spec</span>
          <pre class="hv-code hv-code--compact">${escapeHtml(drift.specSnippet)}</pre>
        </div>
      </div>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'workspace'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Change Proposal</h3>
      <div class="hv-cp__proposal" data-drift-proposal>
        <strong>Change Proposal</strong>
        <p>${escapeHtml(drift.proposal.title)}</p>
        <div class="hv-cp__impact">${(drift.proposal.impact || [])
          .map((item) => `<span>${escapeHtml(item)}</span>`)
          .join('')}</div>
        ${outcome}
        ${actions}
      </div>
    </div>
  `;
}

function renderIde(template, preview, agent) {
  const ide = preview.ide;
  const selected = agent || IDE_AGENTS[0];
  const agentTabs = IDE_AGENTS.map(
    (name) =>
      `<button type="button" class="hv-ide-agent${name === selected ? ' is-active' : ''}" data-ide-agent="${escapeHtml(name)}">${escapeHtml(name)}</button>`
  ).join('');

  const snippet =
    selected === 'Claude Code'
      ? ide.taskPrompt
      : selected === 'Codex'
        ? ide.agentsMd
        : ide.mcpJson;

  const snippetLabel =
    selected === 'Claude Code'
      ? 'Compiled prompt · TASK-003'
      : selected === 'Codex'
        ? 'AGENTS.md'
        : 'mcp.json · Remote MCP';

  return `
    <div class="hv-panel hv-panel--white">
      <h3>IDE sync</h3>
      <p class="hv-muted">Remote MCP + AGENTS.md keep ${escapeHtml(selected)} aligned with ${escapeHtml(template.shortTitle)}.</p>
      <div class="hv-ide-agents" role="group" aria-label="Agent selector">${agentTabs}</div>
      <div class="hv-code-toolbar">
        <span>${escapeHtml(snippetLabel)}</span>
        <button type="button" class="hv-btn hv-btn--ghost hv-btn--sm" data-copy-ide>Copy</button>
      </div>
      <pre class="hv-code" data-ide-snippet>${escapeHtml(snippet)}</pre>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'workspace'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Also synced</h3>
      <pre class="hv-code hv-code--compact">${escapeHtml(ide.agentsMd)}</pre>
      <p class="hv-muted" style="margin-top:0.85rem;margin-bottom:0;">Built on open standards: MCP and AGENTS.md.</p>
    </div>
  `;
}

function renderStage(root, state) {
  const stageEl = root.querySelector('[data-demo-stage]');
  if (!stageEl) return;

  const template = getTemplate(state.templateId);
  const preview = getPreview(state.templateId);
  let html = '';
  if (state.stage === 'brief') html = renderBrief(template, preview);
  else if (state.stage === 'screens') html = renderScreens(template, preview, state.screenId);
  else if (state.stage === 'traceability') html = renderTraceability(template, preview);
  else if (state.stage === 'drift') html = renderDrift(template, preview, state.driftState);
  else html = renderIde(template, preview, state.ideAgent);

  stageEl.innerHTML = html;
  stageEl.dataset.activeStage = state.stage;
  stageEl.querySelectorAll('[data-coverage]').forEach((el) => {
    const value = Number(el.getAttribute('data-coverage') || 0);
    el.style.width = `${Math.max(0, Math.min(100, value))}%`;
  });

  root.querySelectorAll('[data-demo-tab]').forEach((tab) => {
    const active = tab.dataset.demoTab === state.stage;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const select = root.querySelector('[data-demo-template-select]');
  if (select && select.value !== state.templateId) {
    select.value = state.templateId;
  }

  const openLink = root.querySelector('[data-demo-open-live]');
  if (openLink) {
    openLink.setAttribute('href', openProductHref(template, state.stage));
  }
}

/**
 * @param {HTMLElement} root
 */
export function mountInteractiveDemo(root) {
  if (!root) return;

  const state = {
    stage: 'brief',
    templateId: 'mobile-app',
    screenId: null,
    driftState: 'pending',
    ideAgent: IDE_AGENTS[0]
  };

  const head = root.querySelector('.hv-section-head');
  const headHtml = head
    ? head.outerHTML
    : `<div class="hv-section-head">
        <p class="hv-eyebrow"><span class="hv-eyebrow__chip">LIVE PRODUCT</span></p>
        <h2>Click through a real app in development.</h2>
        <p class="hv-lead">Six demo apps, fully interactive. No signup to look around.</p>
      </div>`;

  root.innerHTML = `
    ${headHtml}
    <div class="hv-demo-shell" data-demo-shell>
      <div class="hv-demo-templates">
        <label class="hv-demo-select-label" for="home-demo-app-select">Demo app:</label>
        <select
          id="home-demo-app-select"
          class="hv-demo-select"
          data-demo-template-select
          data-testid="home-demo-app-select"
          aria-label="Demo app"
        >
          ${HOME_TEMPLATES.map(
            (t) => `<option
              value="${escapeHtml(t.id)}"
              data-demo-template="${escapeHtml(t.id)}"
              data-testid="home-template-${escapeHtml(t.id)}"
              ${t.id === state.templateId ? 'selected' : ''}
            >${escapeHtml(t.shortTitle)}</option>`
          ).join('')}
        </select>
      </div>
      <div class="hv-demo-tabs" role="tablist" aria-label="Homepage product demo stages">
        ${DEMO_STAGES.map(
          (stage, index) => `<button type="button" class="hv-demo-tab${index === 0 ? ' is-active' : ''}" role="tab" data-demo-tab="${escapeHtml(stage.id)}" aria-selected="${index === 0 ? 'true' : 'false'}">${escapeHtml(stage.label)}</button>`
        ).join('')}
      </div>
      <div class="hv-demo-stage is-active" data-demo-stage role="tabpanel"></div>
    </div>
  `;

  renderStage(root, state);

  const templateSelect = root.querySelector('[data-demo-template-select]');
  templateSelect?.addEventListener('change', () => {
    state.templateId = templateSelect.value;
    state.driftState = 'pending';
    state.screenId = null;
    renderStage(root, state);
  });

  root.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target) return;

    const tab = target.closest('[data-demo-tab]');
    if (tab?.dataset.demoTab) {
      state.stage = tab.dataset.demoTab;
      state.driftState = 'pending';
      state.screenId = null;
      renderStage(root, state);
      return;
    }

    const screenBtn = target.closest('[data-select-screen]');
    if (screenBtn?.dataset.selectScreen) {
      state.screenId = screenBtn.dataset.selectScreen;
      renderStage(root, state);
      return;
    }

    const driftAction = target.closest('[data-drift-action]');
    if (driftAction?.dataset.driftAction) {
      const action = driftAction.dataset.driftAction;
      if (action === 'approve') state.driftState = 'approved';
      else if (action === 'dismiss') state.driftState = 'dismissed';
      else state.driftState = 'pending';
      renderStage(root, state);
      return;
    }

    const ideAgent = target.closest('[data-ide-agent]');
    if (ideAgent?.dataset.ideAgent) {
      state.ideAgent = ideAgent.dataset.ideAgent;
      renderStage(root, state);
      return;
    }

    const copyBtn = target.closest('[data-copy-ide]');
    if (copyBtn) {
      const snippet = root.querySelector('[data-ide-snippet]');
      const text = snippet?.textContent || '';
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        }
        copyBtn.textContent = 'Copied';
        window.setTimeout(() => {
          copyBtn.textContent = 'Copy';
        }, 1200);
      } catch {
        copyBtn.textContent = 'Copy failed';
        window.setTimeout(() => {
          copyBtn.textContent = 'Copy';
        }, 1200);
      }
    }
  });
}
