/**
 * Homepage interactive 4-stage Spec 2.0 + Workspace walkthrough.
 */

import { DEMO_PROJECT, STAGES } from './demo-data.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function statusClass(tone) {
  if (tone === 'ok') return 'hv-status--ok';
  if (tone === 'warn') return 'hv-status--warn';
  if (tone === 'danger') return 'hv-status--danger';
  return 'hv-status--info';
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'absolute';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

function renderBriefStage(state) {
  const screens = DEMO_PROJECT.screens
    .map((screen) => {
      const active = screen.id === state.selectedScreenId ? ' is-active' : '';
      return `<button type="button" class="hv-screen-btn${active}" data-select-screen="${escapeHtml(screen.id)}">
        <span class="hv-screen-btn__id">${escapeHtml(screen.id)}</span>
        <span class="hv-screen-btn__name">${escapeHtml(screen.name)}</span>
        <span class="hv-screen-btn__route">${escapeHtml(screen.route)}</span>
      </button>`;
    })
    .join('');

  const selected =
    DEMO_PROJECT.screens.find((s) => s.id === state.selectedScreenId) || DEMO_PROJECT.screens[0];

  return `
    <div class="hv-panel hv-panel--white">
      <h3>${escapeHtml(DEMO_PROJECT.title)} — product brief</h3>
      <p class="hv-muted">${escapeHtml(DEMO_PROJECT.tagline)}</p>
      <ul class="hv-brief-list">
        <li><strong>Problem</strong><span>${escapeHtml(DEMO_PROJECT.brief.problem)}</span></li>
        <li><strong>Users</strong><span>${escapeHtml(DEMO_PROJECT.brief.targetUsers)}</span></li>
        <li><strong>Value</strong><span>${escapeHtml(DEMO_PROJECT.brief.valueProposition)}</span></li>
      </ul>
      <div class="hv-demo-footer">
        <a class="hv-btn hv-btn--primary" href="/pages/spec-v2.html?id=${escapeHtml(DEMO_PROJECT.id)}&demo=1">Open full Spec 2.0 example</a>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Screen map</h3>
      <p class="hv-muted">Click a screen to preview its purpose. Linked screens: SCR-001 → SCR-005.</p>
      <div class="hv-screen-map">${screens}</div>
      <div class="hv-ac-panel">
        <h4>${escapeHtml(selected.id)} · ${escapeHtml(selected.name)}</h4>
        <p class="hv-muted">${escapeHtml(selected.purpose)}</p>
      </div>
    </div>
  `;
}

function renderWireframeStage(state) {
  const screen =
    DEMO_PROJECT.screens.find((s) => s.id === state.selectedScreenId) || DEMO_PROJECT.screens[1];
  const reqId = state.selectedReqId || screen.components[0]?.reqIds?.[0] || 'REQ-001';
  const req = DEMO_PROJECT.requirements[reqId];

  const blocks = screen.components
    .map((component) => {
      const chips = component.reqIds
        .map((id) => {
          const active = id === reqId ? ' is-active' : '';
          return `<button type="button" class="hv-req-chip${active}" data-select-req="${escapeHtml(id)}">${escapeHtml(id)}</button>`;
        })
        .join('');
      return `<div class="hv-wire-block">
        <span class="hv-wire-block__label">${escapeHtml(component.label)}</span>
        <span>${chips}</span>
      </div>`;
    })
    .join('');

  const acceptance = (req?.acceptance || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');

  const screenSwitcher = DEMO_PROJECT.screens
    .map((item) => {
      const active = item.id === screen.id ? ' is-active' : '';
      return `<button type="button" class="hv-ide-tab${active}" data-select-screen="${escapeHtml(item.id)}">${escapeHtml(item.id)}</button>`;
    })
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>REQ-linked wireframe</h3>
      <p class="hv-muted">Each UI block carries clickable REQ-### chips mapped to acceptance criteria.</p>
      <div class="hv-ide-tabs" role="tablist" aria-label="Wireframe screens">${screenSwitcher}</div>
      <div class="hv-wireframe" aria-label="Wireframe preview">
        <div class="hv-wireframe__chrome">
          <div>
            <div class="hv-wireframe__title">${escapeHtml(screen.name)}</div>
            <div class="hv-muted" style="font-family:var(--hv-mono);font-size:0.75rem;">${escapeHtml(screen.route)} · ${escapeHtml(screen.layout)}</div>
          </div>
          <span class="hv-status hv-status--info">${escapeHtml(screen.id)}</span>
        </div>
        <div class="hv-wireframe__layout">${blocks}</div>
      </div>
    </div>
    <div class="hv-panel">
      <h3>${escapeHtml(reqId)} · ${escapeHtml(req?.title || 'Requirement')}</h3>
      <p class="hv-muted">Acceptance criteria linked from the selected chip.</p>
      <div class="hv-ac-panel">
        <ul>${acceptance}</ul>
      </div>
      <div class="hv-demo-footer">
        <a class="hv-btn hv-btn--secondary" href="/pages/spec-v2.html?id=${escapeHtml(DEMO_PROJECT.id)}&demo=1">Inspect in Spec 2.0</a>
      </div>
    </div>
  `;
}

function renderWorkspaceStage() {
  const rows = DEMO_PROJECT.matrix
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.req)}</code></td>
        <td><code>${escapeHtml(row.screen)}</code></td>
        <td><code>${escapeHtml(row.task)}</code></td>
        <td><span class="hv-status ${statusClass(row.tone)}">${escapeHtml(row.state)}</span></td>
      </tr>`
    )
    .join('');

  return `
    <div class="hv-panel hv-panel--white">
      <h3>Traceability matrix</h3>
      <p class="hv-muted">Living Workspace v2 keeps REQ ↔ Screen ↔ Task aligned as agents implement.</p>
      <table class="hv-matrix">
        <thead>
          <tr><th>REQ</th><th>Screen</th><th>Task</th><th>State</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="hv-panel">
      <h3>Mission Control</h3>
      <div class="hv-control-cards">
        <div class="hv-control-card">
          <strong>AI Drift Scan · ${escapeHtml(DEMO_PROJECT.drift.id)}</strong>
          <p>${escapeHtml(DEMO_PROJECT.drift.summary)}</p>
        </div>
        <div class="hv-control-card">
          <strong>Change Proposal · ${escapeHtml(DEMO_PROJECT.proposal.id)}</strong>
          <p>${escapeHtml(DEMO_PROJECT.proposal.title)}. ${escapeHtml(DEMO_PROJECT.proposal.impact)}</p>
        </div>
        <div class="hv-control-card">
          <strong>Agent Prompt Compiler</strong>
          <p>Compile the next task for Cursor, Claude Code, or Codex from approved REQ-### context.</p>
        </div>
      </div>
      <div class="hv-demo-footer">
        <a class="hv-btn hv-btn--primary" href="/pages/workspace.html?demo=1&template=saas-mvp">Open Workspace Control Plane</a>
      </div>
    </div>
  `;
}

function syncPreview(ide) {
  const artifacts = DEMO_PROJECT.ideArtifacts;
  if (ide === 'cursor') {
    return {
      code: artifacts.cursorRules,
      primaryKey: 'cursorRules',
      primaryLabel: 'Copy .cursor/rules/specifys.mdc'
    };
  }
  if (ide === 'claude') {
    return {
      code: artifacts.claudeCmd,
      primaryKey: 'claudeCmd',
      primaryLabel: 'Copy claude mcp add'
    };
  }
  return {
    code: artifacts.agentsMd,
    primaryKey: 'agentsMd',
    primaryLabel: 'Copy AGENTS.md'
  };
}

function renderSyncStage(state) {
  const ide = state.selectedIde || 'agents';
  const preview = syncPreview(ide);

  return `
    <div class="hv-panel hv-panel--white">
      <h3>1-Click IDE MCP Sync</h3>
      <p class="hv-muted">Export living context into Cursor, Claude Code, and Codex — then keep it bidirectional via Remote MCP.</p>
      <div class="hv-ide-tabs" role="tablist" aria-label="IDE sync targets">
        <button type="button" class="hv-ide-tab${ide === 'agents' ? ' is-active' : ''}" data-select-ide="agents">AGENTS.md</button>
        <button type="button" class="hv-ide-tab${ide === 'cursor' ? ' is-active' : ''}" data-select-ide="cursor">Cursor rules</button>
        <button type="button" class="hv-ide-tab${ide === 'claude' ? ' is-active' : ''}" data-select-ide="claude">Claude MCP</button>
      </div>
      <pre class="hv-code" id="hv-sync-code">${escapeHtml(preview.code)}</pre>
      <div class="hv-copy-row">
        <button type="button" class="hv-copy-btn" data-copy-key="${escapeHtml(preview.primaryKey)}" data-copy-label="${escapeHtml(preview.primaryLabel)}">${escapeHtml(preview.primaryLabel)}</button>
        <button type="button" class="hv-copy-btn" data-copy-key="agentsMd" data-copy-label="Copy AGENTS.md">Copy AGENTS.md</button>
        <button type="button" class="hv-copy-btn" data-copy-key="claudeCmd" data-copy-label="Copy MCP command">Copy MCP command</button>
      </div>
    </div>
    <div class="hv-panel">
      <h3>Jump into the live Control Plane</h3>
      <p class="hv-muted">The Workspace demo shows Mission Control, IDE connect, and agent pack export with the same emerald Control Plane identity.</p>
      <div class="hv-demo-footer">
        <a class="hv-btn hv-btn--primary" href="/pages/workspace.html?demo=1">Explore Workspace demo</a>
        <a class="hv-btn hv-btn--secondary" href="/pages/integrations/cursor-mcp.html">Cursor MCP setup</a>
        <a class="hv-btn hv-btn--ghost" href="/pages/integrations/claude-code-mcp.html">Claude Code setup</a>
      </div>
    </div>
  `;
}

function renderStage(root, state) {
  const stageEl = root.querySelector('[data-demo-stage]');
  if (!stageEl) return;

  let html = '';
  if (state.stage === 'brief') html = renderBriefStage(state);
  else if (state.stage === 'wireframes') html = renderWireframeStage(state);
  else if (state.stage === 'workspace') html = renderWorkspaceStage();
  else html = renderSyncStage(state);

  stageEl.innerHTML = html;
  stageEl.className = 'hv-demo-stage is-active';
  stageEl.dataset.activeStage = state.stage;

  root.querySelectorAll('[data-demo-tab]').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.demoTab === state.stage);
    tab.setAttribute('aria-selected', tab.dataset.demoTab === state.stage ? 'true' : 'false');
  });
}

/**
 * @param {HTMLElement} root
 */
export function mountInteractiveDemo(root) {
  if (!root) return;

  const state = {
    stage: 'brief',
    selectedScreenId: 'SCR-002',
    selectedReqId: 'REQ-003',
    selectedIde: 'agents'
  };

  root.innerHTML = `
    <div class="hv-section-head">
      <h2>Interactive product walkthrough</h2>
      <p>Click through Spec 2.0 → REQ-linked wireframes → Workspace Control Plane → IDE MCP sync without leaving the homepage.</p>
    </div>
    <div class="hv-demo-shell" data-demo-shell>
      <div class="hv-demo-tabs" role="tablist" aria-label="Homepage product demo stages">
        ${STAGES.map(
          (stage, index) => `<button type="button" class="hv-demo-tab${index === 0 ? ' is-active' : ''}" role="tab" data-demo-tab="${escapeHtml(stage.id)}" aria-selected="${index === 0 ? 'true' : 'false'}">
            <span class="hv-demo-tab__stage">Stage ${index + 1}</span>
            <span class="hv-demo-tab__title">${escapeHtml(stage.label)}</span>
          </button>`
        ).join('')}
      </div>
      <div class="hv-demo-stage is-active" data-demo-stage role="tabpanel"></div>
    </div>
  `;

  renderStage(root, state);

  root.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target.closest('button, a') : null;
    if (!target) return;

    const tab = target.closest('[data-demo-tab]');
    if (tab?.dataset.demoTab) {
      state.stage = tab.dataset.demoTab;
      renderStage(root, state);
      return;
    }

    const screenBtn = target.closest('[data-select-screen]');
    if (screenBtn?.dataset.selectScreen) {
      state.selectedScreenId = screenBtn.dataset.selectScreen;
      const screen = DEMO_PROJECT.screens.find((s) => s.id === state.selectedScreenId);
      state.selectedReqId = screen?.components?.[0]?.reqIds?.[0] || state.selectedReqId;
      renderStage(root, state);
      return;
    }

    const reqBtn = target.closest('[data-select-req]');
    if (reqBtn?.dataset.selectReq) {
      state.selectedReqId = reqBtn.dataset.selectReq;
      renderStage(root, state);
      return;
    }

    const ideBtn = target.closest('[data-select-ide]');
    if (ideBtn?.dataset.selectIde) {
      state.selectedIde = ideBtn.dataset.selectIde;
      renderStage(root, state);
      return;
    }

    const copyBtn = target.closest('[data-copy-key]');
    if (copyBtn?.dataset.copyKey) {
      const payload = DEMO_PROJECT.ideArtifacts[copyBtn.dataset.copyKey];
      if (!payload) return;
      const ok = await copyText(payload);
      if (ok) {
        const original = copyBtn.dataset.copyLabel || copyBtn.textContent;
        copyBtn.classList.add('is-copied');
        copyBtn.textContent = 'Copied';
        setTimeout(() => {
          copyBtn.classList.remove('is-copied');
          copyBtn.textContent = original;
        }, 1400);
      }
    }
  });
}
