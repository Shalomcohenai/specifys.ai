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
      class: `s2-wf-component s2-wf-type-${escapeHtml(component.type || 'card')}`,
      'data-component-id': component.id
    },
    [
      el('div', { class: 's2-wf-component-head' }, [
        el('span', { class: 's2-wf-type' }, escapeHtml(component.type || 'block')),
        el('span', { class: 's2-wf-label' }, escapeHtml(component.label || ''))
      ]),
      el('div', { class: 's2-wf-chips' }, chips || el('span', { class: 's2-muted' }, 'No REQ links'))
    ]
  );
}

/**
 * @param {object|null} screen
 * @param {'default'|'loading'|'empty'|'error'} [state]
 * @param {object|null} [inspectorRequirement]
 * @param {{ regenerating?: boolean }} [opts]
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

  const skeletonRows =
    payload.rows > 0
      ? el(
          'div',
          { class: 's2-wf-rows', 'aria-hidden': 'true' },
          Array.from({ length: Math.min(payload.rows, 8) }, () => el('div', { class: 's2-wf-row' }, ''))
        )
      : '';

  const banner = payload.banner
    ? el('div', { class: `s2-wf-banner s2-wf-banner-${key}` }, escapeHtml(payload.banner))
    : '';

  const cta = payload.cta ? el('div', { class: 's2-wf-cta-preview' }, escapeHtml(payload.cta)) : '';

  const components = (screen.wireframe?.components || []).map(renderComponent).join('');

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
        skeletonRows,
        cta
      ]),
      inspector
    ])
  ]);
}
