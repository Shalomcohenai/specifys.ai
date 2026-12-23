/**
 * Homepage interactive live demo — 6 real templates × lifecycle stage panels.
 */

import {
  DEMO_STAGES,
  HOME_TEMPLATES,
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

function renderBrief(template, preview) {
  return `
    <div class="hv-panel hv-panel--white">
      <h3>${escapeHtml(template.shortTitle)} — Spec 2.0 brief</h3>
      <p class="hv-muted">${escapeHtml(preview.brief)}</p>
      <p class="hv-muted">Focus: <strong>${escapeHtml(preview.focus)}</strong></p>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'spec'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>What you get</h3>
      <p class="hv-muted">${escapeHtml(template.blurb)}</p>
      <ul class="hv-chips">
        <li>Product brief</li>
        <li>Users &amp; outcomes</li>
        <li>Acceptance criteria</li>
        <li>DEMO DATA</li>
      </ul>
    </div>
  `;
}

function renderScreens(template, preview) {
  const screens = (preview.screens || [])
    .map((label, index) => {
      const active = index === 1 ? ' is-active' : '';
      const [id, ...rest] = String(label).split(' ');
      const name = rest.join(' ') || label;
      return `<button type="button" class="hv-screen-btn${active}" data-select-screen="${escapeHtml(id)}">
        <span class="hv-screen-btn__id">${escapeHtml(id)}</span>
        <span class="hv-screen-btn__name">${escapeHtml(name)}</span>
      </button>`;
    })
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Screen map</h3>
      <p class="hv-muted">SCR-### screens linked to requirements for ${escapeHtml(template.shortTitle)}.</p>
      <div class="hv-screen-map">${screens}</div>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'spec'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>REQ-linked wireframes</h3>
      <p class="hv-muted">Each screen carries clickable REQ chips and acceptance criteria in Spec 2.0.</p>
      <div class="hv-cp__miniwire" style="width:100%;height:120px;margin:0;" aria-hidden="true">
        <span class="hv-cp__miniwire-bar"></span>
        <span class="hv-cp__miniwire-row"></span>
        <span class="hv-cp__miniwire-row"></span>
        <span class="hv-cp__miniwire-row"></span>
        <span class="hv-cp__miniwire-fab"></span>
      </div>
    </div>
  `;
}

function renderTraceability(template, preview) {
  const thread = String(preview.thread || 'REQ-003 → SCR-002 → TASK-003').split('→').map((s) => s.trim());
  const rows = thread
    .map((cell, i) => {
      const next = thread[i + 1] || '—';
      return `<tr>
        <td><code>${escapeHtml(cell)}</code></td>
        <td><code>${escapeHtml(next)}</code></td>
        <td><span class="hv-status hv-status--${i === thread.length - 1 ? 'info' : 'ok'}">${i === thread.length - 1 ? 'in_dev' : 'linked'}</span></td>
      </tr>`;
    })
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Traceability Matrix</h3>
      <p class="hv-muted">Coverage KPI <strong>${escapeHtml(String(preview.coverage))}%</strong> · labeled DEMO DATA</p>
      <table class="hv-matrix">
        <thead>
          <tr><th>From</th><th>To</th><th>State</th></tr>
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
      <p class="hv-muted">Tasks + Coverage stay visible so you can see what's built vs. missing.</p>
    </div>
  `;
}

function renderDrift(template, preview) {
  return `
    <div class="hv-panel hv-panel--white">
      <h3>Drift &amp; Change Proposals</h3>
      <p class="hv-muted"><span class="hv-cp__drift-chip">Drift detected</span></p>
      <p class="hv-muted">${escapeHtml(preview.drift)}</p>
      <div class="hv-cp__proposal">
        <strong>Change Proposal</strong>
        <p>Review impact on screens and tasks before you approve.</p>
        <div class="hv-cp__impact"><span>1 screen</span><span>2 tasks</span></div>
      </div>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'workspace'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Impact preview</h3>
      <p class="hv-muted">Approve updates the living plan. Agents then build from the current approved spec.</p>
      <ul class="hv-chips">
        <li>AI Drift Scan</li>
        <li>Change Proposals</li>
        <li>Impact preview</li>
      </ul>
    </div>
  `;
}

function renderIde(template) {
  return `
    <div class="hv-panel hv-panel--white">
      <h3>IDE sync</h3>
      <p class="hv-muted">Remote MCP + AGENTS.md keep Cursor, Claude Code, and Codex aligned with ${escapeHtml(template.shortTitle)}.</p>
      <pre class="hv-code"># agent session starts
&gt; Read spec via Remote MCP
&gt; AGENTS.md  ✓ current (approved)
&gt; Implement against linked SCR / TASK
&gt; Drift scan → change proposal</pre>
      <div class="hv-demo-open">
        <a href="${escapeHtml(productHref(template, 'workspace'))}">Open this in the live product →</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Sync targets</h3>
      <div class="hv-trust" style="margin:0;">
        <span class="hv-trust__chip"><span class="hv-trust__glyph" aria-hidden="true"></span>Cursor</span>
        <span class="hv-trust__chip"><span class="hv-trust__glyph" aria-hidden="true"></span>Claude Code</span>
        <span class="hv-trust__chip"><span class="hv-trust__glyph" aria-hidden="true"></span>Codex</span>
      </div>
      <p class="hv-muted" style="margin-top:0.85rem;">Built on open standards: MCP and AGENTS.md.</p>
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
  else if (state.stage === 'screens') html = renderScreens(template, preview);
  else if (state.stage === 'traceability') html = renderTraceability(template, preview);
  else if (state.stage === 'drift') html = renderDrift(template, preview);
  else html = renderIde(template);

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

  root.querySelectorAll('[data-demo-template]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.demoTemplate === state.templateId);
  });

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
    templateId: 'mobile-app'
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
      <div class="hv-demo-templates" role="group" aria-label="Demo templates">
        ${HOME_TEMPLATES.map(
          (t) => `<button type="button" class="hv-demo-template${t.id === state.templateId ? ' is-active' : ''}" data-demo-template="${escapeHtml(t.id)}" data-testid="home-template-${escapeHtml(t.id)}">${escapeHtml(t.shortTitle)}</button>`
        ).join('')}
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

  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target) return;

    const tab = target.closest('[data-demo-tab]');
    if (tab?.dataset.demoTab) {
      state.stage = tab.dataset.demoTab;
      renderStage(root, state);
      return;
    }

    const templateBtn = target.closest('[data-demo-template]');
    if (templateBtn?.dataset.demoTemplate) {
      state.templateId = templateBtn.dataset.demoTemplate;
      renderStage(root, state);
    }
  });
}
