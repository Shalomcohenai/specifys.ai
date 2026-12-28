/**
 * Guided Quick-Add actions for non-technical builders:
 * + Add Screen, + Add Integration, + Add Feature.
 */

import { el, escapeHtml } from './dom.js?v=20261228a';
import { INTEGRATION_PRESETS, findIntegrationPreset } from './integration-presets.js?v=20261228a';

/**
 * @param {'screen'|'integration'|'feature'|null} kind
 * @param {{busy?: boolean, selectedPreset?: string}} [opts]
 */
export function renderQuickAddModalHtml(kind, opts = {}) {
  if (!kind) return '';

  if (kind === 'screen') {
    return modalShell({
      testId: 'add-screen-modal',
      titleId: 's2-add-screen-title',
      title: 'Add a screen',
      body: `
        <form class="s2-modal__body" data-action="submit-add-screen" data-testid="add-screen-form" novalidate>
          <label class="s2-field">
            <span>Screen name</span>
            <input type="text" name="name" required placeholder="e.g. Checkout Page or User Profile" data-testid="add-screen-name" />
          </label>
          <label class="s2-field">
            <span>What should users do on this screen?</span>
            <textarea name="purpose" rows="3" required placeholder="e.g. Review their cart and pay securely" data-testid="add-screen-purpose"></textarea>
          </label>
          <footer class="s2-modal__footer">
            <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
            <button type="submit" class="s2-btn s2-btn-primary" data-testid="add-screen-submit" ${opts.busy ? 'disabled' : ''}>
              ${opts.busy ? 'Adding…' : 'Add to Spec'}
            </button>
          </footer>
        </form>`
    });
  }

  if (kind === 'integration') {
    const selectedId = opts.selectedPreset || 'stripe';
    const chips = INTEGRATION_PRESETS.map((p) => {
      const active = selectedId === p.id ? ' is-active' : '';
      return `<button type="button" class="s2-preset-chip${active}" data-action="select-integration-preset" data-preset-id="${escapeHtml(p.id)}" data-testid="integration-preset-${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`;
    }).join('');
    const preset = findIntegrationPreset(selectedId);
    const isCustom = preset.id === 'custom';
    const customName = String(opts.customServiceName || '').trim();
    const customNameField = isCustom
      ? `<label class="s2-field" data-testid="custom-service-name-field">
            <span>Service name</span>
            <input type="text" name="customName" required placeholder="e.g. Shopify, Twilio SMS, HubSpot" value="${escapeHtml(customName)}" data-testid="add-integration-custom-name" />
          </label>`
      : '';
    return modalShell({
      testId: 'add-integration-modal',
      titleId: 's2-add-integration-title',
      title: 'Add an integration',
      body: `
        <form class="s2-modal__body" data-action="submit-add-integration" data-testid="add-integration-form" novalidate>
          <div class="s2-field">
            <span>Popular services</span>
            <div class="s2-preset-grid" data-testid="integration-presets">${chips}</div>
            <input type="hidden" name="presetId" value="${escapeHtml(preset.id)}" data-testid="add-integration-preset" />
          </div>
          ${customNameField}
          <label class="s2-field">
            <span>What should this integration do?</span>
            <textarea name="purpose" rows="3" required placeholder="${escapeHtml(preset.defaultPurpose)}" data-testid="add-integration-purpose">${escapeHtml(preset.defaultPurpose)}</textarea>
          </label>
          <footer class="s2-modal__footer">
            <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
            <button type="submit" class="s2-btn s2-btn-primary" data-testid="add-integration-submit" ${opts.busy ? 'disabled' : ''}>
              ${opts.busy ? 'Adding…' : 'Add Integration'}
            </button>
          </footer>
        </form>`
    });
  }

  // feature
  return modalShell({
    testId: 'add-feature-modal',
    titleId: 's2-add-feature-title',
    title: 'Add a feature or goal',
    body: `
      <form class="s2-modal__body" data-action="submit-add-feature" data-testid="add-feature-form" novalidate>
        <label class="s2-field">
          <span>What feature or goal do you want to add?</span>
          <textarea name="title" rows="3" required placeholder="e.g. Let users export a weekly progress report" data-testid="add-feature-title"></textarea>
        </label>
        <label class="s2-field">
          <span>Priority</span>
          <select name="priority" data-testid="add-feature-priority">
            <option value="must">Must have</option>
            <option value="nice">Nice to have</option>
          </select>
        </label>
        <footer class="s2-modal__footer">
          <button type="button" class="s2-btn s2-btn-ghost" data-action="close-modal">Cancel</button>
          <button type="submit" class="s2-btn s2-btn-primary" data-testid="add-feature-submit" ${opts.busy ? 'disabled' : ''}>
            ${opts.busy ? 'Adding…' : 'Add to Spec'}
          </button>
        </footer>
      </form>`
  });
}

function modalShell({ testId, titleId, title, body }) {
  return `
    <div class="s2-modal" data-testid="${escapeHtml(testId)}" role="dialog" aria-modal="true" aria-labelledby="${escapeHtml(titleId)}">
      <div class="s2-modal__dialog">
        <header class="s2-modal__header">
          <h2 id="${escapeHtml(titleId)}">${escapeHtml(title)}</h2>
          <button type="button" class="s2-icon-btn" data-action="close-modal" aria-label="Close">×</button>
        </header>
        ${body}
      </div>
    </div>`;
}

/**
 * Compact quick-add action bar.
 * @param {{activeTab?: string}} [opts]
 */
export function renderQuickAddBarHtml(opts = {}) {
  const tab = opts.activeTab || 'overview';
  const contextual =
    tab === 'wireframes' || tab === 'screens'
      ? { action: 'open-add-screen', label: '+ Add Screen', testId: 'quick-add-screen' }
      : tab === 'system' || tab === 'architecture' || tab === 'api'
        ? { action: 'open-add-integration', label: '+ Add Integration', testId: 'quick-add-integration' }
        : tab === 'overview' || tab === 'requirements'
          ? { action: 'open-add-feature', label: '+ Add Feature', testId: 'quick-add-feature' }
          : null;

  const always = [
    { action: 'open-add-screen', label: '+ Add Screen', testId: 'bar-add-screen' },
    { action: 'open-add-integration', label: '+ Add Integration', testId: 'bar-add-integration' },
    { action: 'open-add-feature', label: '+ Add Feature', testId: 'bar-add-feature' },
    { action: 'open-ask-ai', label: 'Ask AI', testId: 'bar-ask-ai', ghost: true }
  ];

  const buttons = always
    .map((b) => {
      const cls = b.ghost ? 's2-btn s2-btn-ghost s2-quick-add__btn' : 's2-btn s2-btn-ghost s2-quick-add__btn';
      const emphasize =
        contextual && contextual.action === b.action ? ' s2-quick-add__btn--primary' : '';
      return `<button type="button" class="${cls}${emphasize}" data-action="${b.action}" data-testid="${b.testId}">${escapeHtml(b.label)}</button>`;
    })
    .join('');

  return `
    <div class="s2-quick-add" data-testid="quick-add-bar" role="toolbar" aria-label="Quick add actions">
      <span class="s2-quick-add__label">Quick add</span>
      ${buttons}
    </div>`;
}

/**
 * Contextual CTA inside a tab body.
 * @param {'screen'|'integration'|'feature'} kind
 */
export function renderContextualAddCta(kind) {
  if (kind === 'screen') {
    return el('div', { class: 's2-contextual-add' }, [
      el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-primary',
          'data-action': 'open-add-screen',
          'data-testid': 'ctx-add-screen'
        },
        '+ Add Screen'
      ),
      el('p', { class: 's2-muted' }, 'Describe a new app screen in plain English — it appears live in this Spec.')
    ]);
  }
  if (kind === 'integration') {
    return el('div', { class: 's2-contextual-add' }, [
      el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-primary',
          'data-action': 'open-add-integration',
          'data-testid': 'ctx-add-integration'
        },
        '+ Add Integration'
      ),
      el(
        'p',
        { class: 's2-muted' },
        'Connect Stripe, Google Sign-In, email, AI, and more — no technical jargon required.'
      )
    ]);
  }
  return el('div', { class: 's2-contextual-add' }, [
    el(
      'button',
      {
        type: 'button',
        class: 's2-btn s2-btn-primary',
        'data-action': 'open-add-feature',
        'data-testid': 'ctx-add-feature'
      },
      '+ Add Feature'
    ),
    el('p', { class: 's2-muted' }, 'Add a goal or feature so your Overview stays complete.')
  ]);
}

/**
 * Next SCR-xxx id.
 * @param {Array<{id?: string}>} screens
 */
export function nextScreenId(screens = []) {
  const nums = screens
    .map((s) => {
      const m = String(s.id || '').match(/SCR-(\d+)/i);
      return m ? Number(m[1]) : 0;
    })
    .filter((n) => n > 0);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `SCR-${String(next).padStart(3, '0')}`;
}

/**
 * Next REQ-xxx id.
 * @param {Array<{id?: string}>} requirements
 */
export function nextRequirementId(requirements = []) {
  const nums = requirements
    .map((r) => {
      const m = String(r.id || '').match(/REQ-(\d+)/i);
      return m ? Number(m[1]) : 0;
    })
    .filter((n) => n > 0);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `REQ-${String(next).padStart(3, '0')}`;
}

/**
 * Next INT-xxx id.
 * @param {Array<{id?: string}>} integrations
 */
export function nextIntegrationId(integrations = []) {
  const nums = integrations
    .map((i) => {
      const m = String(i.id || '').match(/INT-(\d+)/i);
      return m ? Number(m[1]) : 0;
    })
    .filter((n) => n > 0);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `INT-${String(next).padStart(3, '0')}`;
}

/**
 * @param {object} spec
 * @param {{name: string, purpose: string}} input
 */
export function addScreenToSpec(spec, input) {
  const name = String(input.name || '').trim();
  const purpose = String(input.purpose || '').trim();
  if (!name || !purpose) throw new Error('Screen name and purpose required');
  const id = nextScreenId(spec.screens || []);
  const reqId = nextRequirementId(spec.requirements || []);
  const index = (spec.screens || []).length;
  const col = index % 3;
  const row = Math.floor(index / 3);
  const requirement = {
    id: reqId,
    title: `Support screen: ${name}`.slice(0, 72),
    description: purpose,
    priority: 'must',
    status: 'draft',
    state: 'draft',
    acceptanceCriteria: [`Users can complete the primary action on ${name}`],
    screenIds: [id],
    apiIds: [],
    taskIds: []
  };
  const reqIds = [reqId];
  const screen = {
    id,
    name,
    purpose,
    description: purpose,
    requirementIds: reqIds,
    linkedRequirement: reqId,
    apiIds: [],
    taskIds: [],
    position: { x: 80 + col * 280, y: 80 + row * 160 },
    wireframe: {
      layout: 'stack',
      components: [
        { id: `${id}-appbar`, type: 'appbar', label: name, requirementIds: reqIds },
        { id: `${id}-body`, type: 'card', label: purpose.slice(0, 48), requirementIds: reqIds },
        { id: `${id}-cta`, type: 'cta', label: 'Primary action', requirementIds: reqIds }
      ],
      states: {
        default: { banner: null, rows: 2, cta: 'Continue' },
        loading: { banner: 'Loading…', rows: 0, cta: null },
        empty: { banner: `Nothing on ${name} yet.`, rows: 0, cta: 'Get started' },
        error: { banner: `Could not load ${name}.`, rows: 0, cta: 'Retry' }
      }
    }
  };
  return {
    ...spec,
    requirements: [...(spec.requirements || []), requirement],
    screens: [...(spec.screens || []), screen]
  };
}

/**
 * @param {object} spec
 * @param {{presetId: string, purpose: string, customName?: string}} input
 */
export function addIntegrationToSpec(spec, input) {
  const preset = findIntegrationPreset(input.presetId);
  const purpose = String(input.purpose || preset.defaultPurpose).trim();
  if (!purpose) throw new Error('Integration purpose required');
  const customName = String(input.customName || '').trim();
  const serviceName =
    preset.id === 'custom'
      ? customName || preset.label
      : preset.label;
  if (preset.id === 'custom' && !customName) {
    throw new Error('Custom service name required');
  }
  const integrations = Array.isArray(spec.integrations) ? [...spec.integrations] : [];
  const id = nextIntegrationId(integrations);
  const integration = {
    id,
    presetId: preset.id,
    name: serviceName,
    purpose
  };
  const nodeSlug = serviceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || preset.id;
  const nodeId = `node-${nodeSlug}-${id.toLowerCase()}`;
  const priorComponents = Array.isArray(spec.architecture?.components)
    ? spec.architecture.components.slice()
    : [];
  const architecture = {
    ...(spec.architecture || {}),
    nodes: [
      ...((spec.architecture && spec.architecture.nodes) || []),
      {
        id: nodeId,
        label: serviceName,
        layer: 'external',
        tech: '3rd-party',
        description: purpose
      }
    ],
    // Keep components in sync with nodes so Workspace adapters that prefer
    // architecture.components still surface Quick-Add integrations.
    components: [
      ...priorComponents,
      {
        id: nodeId,
        name: serviceName,
        label: serviceName,
        role: purpose,
        description: purpose,
        type: 'external',
        layer: 'external'
      }
    ],
    edges: [...((spec.architecture && spec.architecture.edges) || [])]
  };
  // Link from API/backend node when present
  const apiNode = architecture.nodes.find((n) => /api|backend|server/i.test(`${n.id} ${n.label} ${n.layer}`));
  if (apiNode) {
    architecture.edges = [
      ...architecture.edges,
      {
        from: apiNode.id,
        to: nodeId,
        protocol: 'HTTPS',
        label: purpose.slice(0, 42)
      }
    ];
  }
  return {
    ...spec,
    integrations: [...integrations, integration],
    architecture
  };
}

/**
 * @param {object} spec
 * @param {{title: string, priority: string}} input
 */
export function addFeatureToSpec(spec, input) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('Feature title required');
  const priority = /nice/i.test(String(input.priority || '')) ? 'nice' : 'must';
  const id = nextRequirementId(spec.requirements || []);
  const requirement = {
    id,
    title: title.length > 72 ? `${title.slice(0, 69)}…` : title,
    description: title,
    priority,
    status: 'draft',
    state: 'draft',
    acceptanceCriteria: [`User can complete: ${title}`],
    screenIds: [],
    apiIds: [],
    taskIds: []
  };
  const brief = { ...(spec.brief || {}) };
  const goals = Array.isArray(brief.coreGoals) ? [...brief.coreGoals] : [];
  if (priority === 'must') goals.push(title);
  brief.coreGoals = goals;
  return {
    ...spec,
    brief,
    requirements: [...(spec.requirements || []), requirement]
  };
}

/**
 * Render integrations section for the system tab.
 * @param {Array<object>} integrations
 */
export function renderIntegrationsHtml(integrations = []) {
  const cards = (integrations || [])
    .map((item) =>
      el('article', { class: 's2-integration-card', 'data-testid': `integration-${item.id}` }, [
        el('p', { class: 's2-kicker' }, 'Connected service'),
        el('h3', { class: 's2-integration-card__title' }, escapeHtml(item.name || 'Service')),
        el('p', { class: 's2-integration-card__purpose' }, escapeHtml(item.purpose || ''))
      ])
    )
    .join('');

  return el('section', { class: 's2-integrations', 'data-testid': 'integrations-section' }, [
    el('header', { class: 's2-section-header s2-section-header-row' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Third-party services'),
        el('h2', { class: 's2-section-title' }, 'Integrations'),
        el(
          'p',
          { class: 's2-section-sub' },
          'Services your app talks to — payments, sign-in, email, AI, and more.'
        )
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-primary',
          'data-action': 'open-add-integration',
          'data-testid': 'ctx-add-integration'
        },
        '+ Add Integration'
      )
    ]),
    cards
      ? el('div', { class: 's2-integration-grid' }, cards)
      : el('p', { class: 's2-muted', 'data-testid': 'integrations-empty' }, [
          'No integrations yet. Add Stripe, Google Sign-In, email, or a custom service.'
        ])
  ]);
}
