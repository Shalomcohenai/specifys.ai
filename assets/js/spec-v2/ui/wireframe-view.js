import { el, escapeHtml } from './dom.js';

export const WIREFRAME_STATES = ['default', 'loading', 'empty', 'error'];

/**
 * @param {object} screen
 * @param {'default'|'loading'|'empty'|'error'} [state]
 */
export function resolveWireframeState(screen, state = 'default') {
  const states = screen?.wireframe?.states || {};
  const key = WIREFRAME_STATES.includes(state) ? state : 'default';
  return {
    key,
    payload: states[key] || states.default || { banner: null, rows: 0, cta: null }
  };
}

/**
 * @param {string} type
 */
function visualClassForType(type) {
  const t = String(type || '').toLowerCase();
  if (/app-?bar|topbar|header/.test(t)) return 's2-wf-visual--appbar';
  if (/side|nav/.test(t)) return 's2-wf-visual--sidebar';
  if (/metric|stat|kpi/.test(t)) return 's2-wf-visual--metrics';
  if (/table|grid|list/.test(t)) return 's2-wf-visual--table';
  if (/form|input|email|text-input|field/.test(t)) return 's2-wf-visual--form';
  if (/button|cta|primary/.test(t)) return 's2-wf-visual--cta';
  if (/card/.test(t)) return 's2-wf-visual--card';
  return 's2-wf-visual--block';
}

/**
 * Structural preview blocks so wireframes look like real UI chrome.
 * @param {object} component
 */
function renderVisualMock(component) {
  const kind = visualClassForType(component.type);
  if (kind === 's2-wf-visual--appbar') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-dot' }, ''),
      el('span', { class: 's2-wf-dot' }, ''),
      el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, ''),
      el('span', { class: 's2-wf-pill-mock' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--sidebar') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-bar' }, ''),
      el('span', { class: 's2-wf-bar' }, ''),
      el('span', { class: 's2-wf-bar s2-wf-bar--short' }, ''),
      el('span', { class: 's2-wf-bar' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--metrics') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-metric' }, ''),
      el('span', { class: 's2-wf-metric' }, ''),
      el('span', { class: 's2-wf-metric' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--table') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, ''),
      el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, ''),
      el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--form') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-field' }, ''),
      el('span', { class: 's2-wf-field' }, ''),
      el('span', { class: 's2-wf-field s2-wf-field--half' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--cta') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-cta-block' }, '')
    ]);
  }
  if (kind === 's2-wf-visual--card') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-bar s2-wf-bar--short' }, ''),
      el('span', { class: 's2-wf-bar' }, ''),
      el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, '')
    ]);
  }
  return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
    el('span', { class: 's2-wf-bar' }, ''),
    el('span', { class: 's2-wf-bar s2-wf-bar--wide' }, '')
  ]);
}

/**
 * @param {object} component
 */
function renderComponent(component) {
  const chips = (component.requirementIds || [])
    .map((id) =>
      el(
        'button',
        {
          type: 'button',
          class: 's2-req-chip',
          'data-entity-type': 'requirement',
          'data-entity-id': id,
          'data-action': 'select-requirement'
        },
        escapeHtml(id)
      )
    )
    .join('');

  return el(
    'div',
    {
      class: `s2-wf-component s2-wf-type-${escapeHtml(String(component.type || 'card').replace(/\s+/g, '-'))}`,
      'data-component-id': component.id
    },
    [
      el('div', { class: 's2-wf-component-head' }, [
        el('span', { class: 's2-wf-type' }, escapeHtml(component.type || 'block')),
        el('span', { class: 's2-wf-label' }, escapeHtml(component.label || ''))
      ]),
      renderVisualMock(component),
      el('div', { class: 's2-wf-chips' }, chips || el('span', { class: 's2-muted' }, 'No REQ links'))
    ]
  );
}

/**
 * @param {object[]} screens
 * @param {string|null|undefined} activeId
 */
function renderScreenSwitcher(screens, activeId) {
  if (!Array.isArray(screens) || screens.length < 2) return '';
  const buttons = screens
    .map((s) =>
      el(
        'button',
        {
          type: 'button',
          class: `s2-screen-switch${s.id === activeId ? ' is-active' : ''}`,
          'data-action': 'select-screen',
          'data-entity-id': s.id,
          'data-testid': `wireframe-screen-${escapeHtml(s.id)}`,
          'aria-pressed': s.id === activeId ? 'true' : 'false'
        },
        escapeHtml(s.id)
      )
    )
    .join('');
  return el(
    'div',
    {
      class: 's2-screen-switcher',
      role: 'group',
      'aria-label': 'Wireframe screens',
      'data-testid': 'wireframe-screen-switcher'
    },
    buttons
  );
}

/**
 * @param {object|null} screen
 * @param {'default'|'loading'|'empty'|'error'} [state]
 * @param {object|null} [inspectorRequirement]
 * @param {{ regenerating?: boolean, screens?: object[] }} [opts]
 */
export function renderWireframeHtml(screen, state = 'default', inspectorRequirement = null, opts = {}) {
  if (!screen) {
    return el('section', { class: 's2-wireframes' }, [
      el('p', { class: 's2-empty' }, 'Select a screen from the Screen Map to inspect its wireframe.')
    ]);
  }

  const { key, payload } = resolveWireframeState(screen, state);
  const stateSwitcher = WIREFRAME_STATES.map((s) =>
    el(
      'button',
      {
        type: 'button',
        class: `s2-state-btn${s === key ? ' is-active' : ''}`,
        'data-action': 'wireframe-state',
        'data-state': s,
        'aria-pressed': s === key ? 'true' : 'false'
      },
      escapeHtml(s)
    )
  ).join('');

  const banner = payload.banner
    ? el('div', { class: `s2-wf-banner s2-wf-banner-${key}` }, escapeHtml(payload.banner))
    : '';

  const cta = payload.cta ? el('div', { class: 's2-wf-cta-preview' }, escapeHtml(payload.cta)) : '';

  const components = (screen.wireframe?.components || []).map(renderComponent).join('');
  const switcher = renderScreenSwitcher(opts.screens || [], screen.id);

  const inspector = inspectorRequirement
    ? el('aside', { class: 's2-wf-inspector', 'aria-live': 'polite' }, [
        el('p', { class: 's2-kicker' }, 'Requirement'),
        el('h3', {}, escapeHtml(`${inspectorRequirement.id} · ${inspectorRequirement.title}`)),
        el('p', { class: 's2-wf-inspector-desc' }, escapeHtml(inspectorRequirement.description || '')),
        el('p', { class: 's2-kicker' }, 'Acceptance criteria'),
        el(
          'ul',
          { class: 's2-ac-list' },
          (inspectorRequirement.acceptanceCriteria || []).map((c) => el('li', {}, escapeHtml(c)))
        )
      ])
    : el('aside', { class: 's2-wf-inspector s2-wf-inspector-empty' }, [
        el('p', { class: 's2-muted' }, 'Click a REQ chip on any component to inspect acceptance criteria.')
      ]);

  return el('section', { class: 's2-wireframes', 'data-screen-id': screen.id }, [
    el('header', { class: 's2-wf-header' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Wireframes'),
        el('h2', { class: 's2-section-title' }, escapeHtml(`${screen.id} · ${screen.name}`)),
        el('p', { class: 's2-section-sub' }, escapeHtml(screen.description || ''))
      ]),
      el('div', { class: 's2-wf-header-actions' }, [
        switcher,
        el('div', { class: 's2-state-switcher', role: 'group', 'aria-label': 'Wireframe state' }, stateSwitcher),
        el(
          'button',
          {
            type: 'button',
            class: 's2-btn s2-btn-ghost',
            'data-action': 'regenerate-wireframe',
            'data-screen-id': screen.id,
            'data-testid': 'regenerate-wireframe',
            disabled: opts.regenerating ? true : undefined
          },
          opts.regenerating ? 'Regenerating…' : 'Regenerate Wireframe'
        )
      ])
    ]),
    el('div', { class: 's2-wf-layout' }, [
      el('div', { class: `s2-wf-canvas layout-${escapeHtml(screen.wireframe?.layout || 'stack')}` }, [
        banner,
        components,
        cta
      ]),
      inspector
    ])
  ]);
}
