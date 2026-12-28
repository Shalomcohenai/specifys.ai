import { el, escapeHtml } from './dom.js?v=20261228c';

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
 * Domain-aware placeholder rows for table wireframes.
 * CRM-only keeps "Acme deal" / "Beta lead"; every other domain gets its own rows.
 * @param {object} component
 * @returns {string[][]}
 */
export function tableRowsForComponent(component = {}) {
  if (Array.isArray(component.sampleRows) && component.sampleRows.length) {
    return component.sampleRows
      .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : null))
      .filter(Boolean)
      .slice(0, 3);
  }
  const label = String(component.label || component.type || '').toLowerCase();
  if (/deal|pipeline|crm|lead|sales/.test(label)) {
    return [
      ['Acme deal', 'Alex', 'Open'],
      ['Beta lead', 'Sam', 'New']
    ];
  }
  if (/class|studio|book|yoga|pass|fitness|schedule/.test(label)) {
    return [
      ['Sunrise Yoga', 'Maya', 'Open'],
      ['Power Flow', 'Jordan', 'Full']
    ];
  }
  if (/habit|streak|check/.test(label)) {
    return [
      ['Morning run', 'You', 'Done'],
      ['Read 20 min', 'You', 'Due']
    ];
  }
  if (/monitor|alert|incident|cron|webhook/.test(label)) {
    return [
      ['api.health', 'Pager', 'OK'],
      ['nightly-job', 'On-call', 'Fail']
    ];
  }
  if (/ticket|support|queue|inbox/.test(label)) {
    return [
      ['Billing glitch', 'Alex', 'Open'],
      ['Login help', 'Sam', 'New']
    ];
  }
  if (/order|cart|product|commerce|shop/.test(label)) {
    return [
      ['Merino Hoodie', 'Alex', 'Shipped'],
      ['Trail Bottle', 'Sam', 'New']
    ];
  }
  if (/course|lesson|student|tutor/.test(label)) {
    return [
      ['Intro Algebra', 'Casey', 'Live'],
      ['Essay Clinic', 'Riley', 'Draft']
    ];
  }
  return [
    ['First item', 'Alex', 'Open'],
    ['Second item', 'Sam', 'New']
  ];
}

/**
 * Structural preview blocks so wireframes look like real UI chrome.
 * @param {object} component
 */
function renderVisualMock(component) {
  const kind = visualClassForType(component.type);
  const label = String(component.label || component.type || 'Block').trim();
  if (kind === 's2-wf-visual--appbar') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-dot' }, ''),
      el('span', { class: 's2-wf-dot' }, ''),
      el('span', { class: 's2-wf-label-chip' }, escapeHtml(label)),
      el('span', { class: 's2-wf-pill-mock s2-wf-pill-mock--labeled' }, 'Account')
    ]);
  }
  if (kind === 's2-wf-visual--sidebar') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-nav-item is-active' }, escapeHtml(label)),
      el('span', { class: 's2-wf-nav-item' }, 'Overview'),
      el('span', { class: 's2-wf-nav-item' }, 'Settings'),
      el('span', { class: 's2-wf-nav-item' }, 'Reports')
    ]);
  }
  if (kind === 's2-wf-visual--metrics') {
    const parts = label.split(/[·|/,&]+/).map((s) => s.trim()).filter(Boolean);
    const metrics = (parts.length ? parts : [label, 'Active', 'Revenue']).slice(0, 3);
    return el(
      'div',
      { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' },
      metrics.map((m, i) =>
        el('span', { class: 's2-wf-metric s2-wf-metric--labeled' }, [
          el('span', { class: 's2-wf-metric-label' }, escapeHtml(m)),
          el('span', { class: 's2-wf-metric-value' }, i === 0 ? '128' : i === 1 ? '64%' : '$12k')
        ])
      )
    );
  }
  if (kind === 's2-wf-visual--table') {
    const rows = tableRowsForComponent(component);
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('div', { class: 's2-wf-table-head' }, escapeHtml(label)),
      el('div', { class: 's2-wf-table-row' }, [
        el('span', {}, 'Name'),
        el('span', {}, 'Owner'),
        el('span', {}, 'Status')
      ]),
      ...rows.map((row) =>
        el(
          'div',
          { class: 's2-wf-table-row' },
          row.map((cell, idx) =>
            idx === row.length - 1
              ? el('span', { class: 's2-wf-chip' }, escapeHtml(cell))
              : el('span', {}, escapeHtml(cell))
          )
        )
      )
    ]);
  }
  if (kind === 's2-wf-visual--form') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('label', { class: 's2-wf-field-labeled' }, [
        el('span', {}, escapeHtml(label)),
        el('span', { class: 's2-wf-input-mock' }, 'Type here…')
      ]),
      el('label', { class: 's2-wf-field-labeled' }, [
        el('span', {}, 'Email'),
        el('span', { class: 's2-wf-input-mock' }, 'name@company.com')
      ]),
      el('span', { class: 's2-wf-chip' }, 'Optional'),
      el('span', { class: 's2-wf-chip' }, 'Required')
    ]);
  }
  if (kind === 's2-wf-visual--cta') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-cta-block s2-wf-cta-block--labeled' }, escapeHtml(label || 'Continue'))
    ]);
  }
  if (kind === 's2-wf-visual--card') {
    return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
      el('span', { class: 's2-wf-label-chip' }, escapeHtml(label)),
      el('span', { class: 's2-wf-card-line' }, 'Primary detail'),
      el('span', { class: 's2-wf-chip' }, 'Linked'),
      el('span', { class: 's2-wf-chip' }, 'Ready')
    ]);
  }
  return el('div', { class: `s2-wf-visual ${kind}`, 'aria-hidden': 'true' }, [
    el('span', { class: 's2-wf-label-chip' }, escapeHtml(label)),
    el('span', { class: 's2-wf-card-line' }, 'Preview content')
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
        el('p', { class: 's2-kicker' }, 'App Screens'),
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
