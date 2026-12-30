/**
 * Realistic App Screen mockups for non-technical founders.
 * Never renders component type names (app-bar, table, form, card, …) as visible text.
 */

import { el, escapeHtml } from './dom.js?v=20261228c';

/** Type strings that must never appear as visible UI copy. */
export const FORBIDDEN_TYPE_NAMES = Object.freeze([
  'app-bar',
  'appbar',
  'table',
  'list',
  'form',
  'card',
  'kanban',
  'text-input',
  'email-chips',
  'filter-bar',
  'primary-button',
  'secondary-button',
  'sidebar',
  'metric',
  'metrics-row',
  'header',
  'nav'
]);

/**
 * @param {object|null|undefined} screen
 * @returns {'list'|'form'|'calendar'|'detail'|'dashboard'|'checkout'|'chat'|'settings'|'generic'}
 */
export function inferScreenKind(screen) {
  const hay = [
    screen?.name,
    screen?.purpose,
    screen?.plainSummary,
    screen?.description,
    screen?.route,
    ...(screen?.wireframe?.components || []).map((c) => c?.label)
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/chat|message|inbox|conversation|thread/.test(hay)) return 'chat';
  if (/checkout|cart|pay|payment|order summary/.test(hay)) return 'checkout';
  if (/calendar|book|booking|appointment|schedule|slot/.test(hay)) return 'calendar';
  if (/setting|preference|profile|account/.test(hay)) return 'settings';
  if (/dashboard|overview|metrics|stats|kpi|home/.test(hay)) return 'dashboard';
  if (/detail|record|profile view|inspect/.test(hay)) return 'detail';
  if (/sign.?up|onboard|form|invite|create |edit /.test(hay)) return 'form';
  if (/list|pipeline|board|queue|directory|catalog/.test(hay)) return 'list';
  return 'generic';
}

/**
 * Internal visual kind — never shown as text.
 * @param {object} component
 * @returns {'header'|'nav'|'metrics'|'rows'|'fields'|'button'|'message'|'block'}
 */
export function componentVisualKind(component) {
  const t = String(component?.type || '').toLowerCase();
  if (/app-?bar|topbar|header/.test(t)) return 'header';
  if (/side|nav|menu/.test(t)) return 'nav';
  if (/metric|stat|kpi/.test(t)) return 'metrics';
  if (/table|grid|list|kanban|filter/.test(t)) return 'rows';
  if (/form|input|email|text-input|field|chip/.test(t)) return 'fields';
  if (/button|cta|primary|secondary/.test(t)) return 'button';
  if (/chat|message|bubble/.test(t)) return 'message';
  if (/card/.test(t)) return 'block';
  return 'block';
}

/**
 * Domain-aware placeholder rows. Prefer sampleRows when present.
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
 * Safe display label — never falls back to a raw type name.
 * @param {object} component
 */
function safeLabel(component) {
  const label = String(component?.label || '').trim();
  if (label && !FORBIDDEN_TYPE_NAMES.includes(label.toLowerCase())) return label;
  return 'Content';
}

/**
 * @param {object} component
 * @param {string} screenKind
 */
function renderComponentBlock(component, screenKind) {
  const kind = componentVisualKind(component);
  const label = safeLabel(component);

  if (kind === 'header' || kind === 'nav') {
    return el('div', { class: 's2-mockup__block s2-mockup__block--nav' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      el('div', { class: 's2-mockup__row' }, [
        el('span', {}, escapeHtml(label)),
        el('span', { class: 's2-mockup__cta' }, 'Account')
      ])
    ]);
  }

  if (kind === 'metrics' || screenKind === 'dashboard') {
    const parts = label
      .split(/[·|/,&]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const metrics = (parts.length ? parts : [label, 'Active', 'Revenue']).slice(0, 3);
    return el('div', { class: 's2-mockup__block' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      el(
        'div',
        { class: 's2-mockup__metrics' },
        metrics.map((m, i) =>
          el('div', { class: 's2-mockup__metric' }, [
            el('span', {}, escapeHtml(m)),
            el('span', { class: 's2-mockup__metric-value' }, i === 0 ? '128' : i === 1 ? '64%' : '$12k')
          ])
        )
      )
    ]);
  }

  if (kind === 'rows' || screenKind === 'list' || screenKind === 'checkout') {
    const rows = tableRowsForComponent(component);
    return el('div', { class: 's2-mockup__block' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      ...rows.map((row) =>
        el(
          'div',
          { class: screenKind === 'checkout' ? 's2-mockup__line' : 's2-mockup__row' },
          row.map((cell) => el('span', {}, escapeHtml(cell)))
        )
      ),
      screenKind === 'checkout'
        ? el('div', { class: 's2-mockup__row' }, [
            el('span', { class: 's2-mockup__cta' }, 'Pay now')
          ])
        : ''
    ]);
  }

  if (kind === 'fields' || screenKind === 'form' || screenKind === 'detail') {
    return el('div', { class: 's2-mockup__block' }, [
      el('div', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
        el('span', { class: 's2-mockup__input' }, 'Type here…')
      ]),
      el('div', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__label' }, 'Notes'),
        el('span', { class: 's2-mockup__input' }, 'Optional details')
      ])
    ]);
  }

  if (screenKind === 'calendar') {
    return el('div', { class: 's2-mockup__block' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      el('div', { class: 's2-mockup__slot' }, [el('span', {}, 'Tue 10:00'), el('span', {}, 'Open')]),
      el('div', { class: 's2-mockup__slot' }, [el('span', {}, 'Tue 11:30'), el('span', {}, 'Booked')]),
      el('div', { class: 's2-mockup__slot' }, [el('span', {}, 'Wed 09:00'), el('span', {}, 'Open')])
    ]);
  }

  if (kind === 'message' || screenKind === 'chat') {
    return el('div', { class: 's2-mockup__block' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      el('div', { class: 's2-mockup__bubble' }, [el('span', {}, 'Hi — how can I help?')]),
      el('div', { class: 's2-mockup__bubble' }, [el('span', {}, 'I need to book a time.')]),
      el('span', { class: 's2-mockup__input' }, 'Write a message…')
    ]);
  }

  if (screenKind === 'settings') {
    return el('div', { class: 's2-mockup__block' }, [
      el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
      el('div', { class: 's2-mockup__toggle' }, [el('span', {}, 'Email alerts'), el('span', {}, 'On')]),
      el('div', { class: 's2-mockup__toggle' }, [el('span', {}, 'Weekly summary'), el('span', {}, 'Off')])
    ]);
  }

  if (kind === 'button') {
    return el('div', { class: 's2-mockup__block s2-mockup__block--cta' }, [
      el('span', { class: 's2-mockup__cta' }, escapeHtml(label || 'Continue'))
    ]);
  }

  return el('div', { class: 's2-mockup__block' }, [
    el('span', { class: 's2-mockup__label' }, escapeHtml(label)),
    el('div', { class: 's2-mockup__row' }, [el('span', {}, 'Ready to review')])
  ]);
}

/**
 * @param {object} screen
 * @param {string} stateKey
 * @param {{ payload?: object }} [opts]
 */
function renderStateOverlay(screen, stateKey, opts = {}) {
  const payload = opts.payload || {};
  if (stateKey === 'loading') {
    const banner = payload.banner || `Loading ${screen.name || 'screen'}…`;
    return [
      el('div', { class: 's2-mockup__banner s2-mockup__banner--loading' }, escapeHtml(banner)),
      el('div', { class: 's2-mockup__skeleton', 'aria-hidden': 'true' }, [
        el('div', { class: 's2-mockup__skel-line' }, ''),
        el('div', { class: 's2-mockup__skel-line' }, ''),
        el('div', { class: 's2-mockup__skel-line' }, '')
      ])
    ];
  }
  if (stateKey === 'empty') {
    const banner = payload.banner || 'Nothing here yet';
    return [
      el('div', { class: 's2-mockup__banner s2-mockup__banner--empty' }, escapeHtml(banner)),
      payload.cta ? el('div', { class: 's2-mockup__body' }, [el('span', { class: 's2-mockup__cta' }, escapeHtml(payload.cta))]) : ''
    ];
  }
  if (stateKey === 'error') {
    const banner = payload.banner || 'Something went wrong';
    return [
      el('div', { class: 's2-mockup__banner s2-mockup__banner--error' }, escapeHtml(banner)),
      el('div', { class: 's2-mockup__body' }, [
        el('span', { class: 's2-mockup__cta' }, escapeHtml(payload.cta || 'Retry'))
      ])
    ];
  }
  return null;
}

/**
 * @param {object|null|undefined} screen
 * @param {'default'|'loading'|'empty'|'error'} [stateKey]
 * @param {{ payload?: object }} [opts]
 * @returns {string}
 */
export function renderScreenMockupHtml(screen, stateKey = 'default', opts = {}) {
  if (!screen) {
    return el('div', { class: 's2-mockup', 'data-testid': 'screen-mockup' }, [
      el('p', { class: 's2-muted' }, 'No screen selected')
    ]);
  }

  const kind = inferScreenKind(screen);
  const overlay = renderStateOverlay(screen, stateKey, opts);
  const components = overlay
    ? overlay
    : [
        el(
          'div',
          { class: 's2-mockup__body' },
          (screen.wireframe?.components || []).map((c) => renderComponentBlock(c, kind))
        )
      ];

  return el(
    'div',
    {
      class: 's2-mockup',
      'data-testid': 'screen-mockup',
      'data-screen-kind': kind,
      'data-state': stateKey
    },
    [
      el('div', { class: 's2-mockup__chrome', 'aria-hidden': 'true' }, [
        el('span', { class: 's2-mockup__dot' }, ''),
        el('span', { class: 's2-mockup__dot' }, ''),
        el('span', { class: 's2-mockup__dot' }, '')
      ]),
      el('div', { class: 's2-mockup__titlebar' }, escapeHtml(screen.name || 'Screen')),
      ...components
    ]
  );
}
