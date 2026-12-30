/**
 * Realistic App Screen mockups for non-technical founders.
 * Never renders component type names (app-bar, table, form, card, …) as visible text.
 * Never invents unrelated business copy — prefer sampleRows / labels; else neutral text from the screen name.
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
  if (/calendar|book|booking|appointment|schedule|slot|shift/.test(hay)) return 'calendar';
  if (/setting|preference|profile|account/.test(hay)) return 'settings';
  if (/dashboard|overview|metrics|stats|kpi|home/.test(hay)) return 'dashboard';
  if (/detail|record|profile view|inspect/.test(hay)) return 'detail';
  if (/sign.?up|onboard|form|invite|create |edit |report /.test(hay)) return 'form';
  if (/list|pipeline|board|queue|directory|catalog|clients|sightings/.test(hay)) return 'list';
  return 'generic';
}

/**
 * Internal visual kind — never shown as text.
 * @param {object} component
 * @returns {'header'|'nav'|'metrics'|'rows'|'fields'|'button'|'message'|'block'|'text'}
 */
export function componentVisualKind(component) {
  const t = String(component?.type || '').toLowerCase();
  if (/app-?bar|topbar|header/.test(t)) return 'header';
  if (/side|nav|menu/.test(t)) return 'nav';
  if (/metric|stat|kpi/.test(t)) return 'metrics';
  if (/table|grid|list|kanban|filter/.test(t)) return 'rows';
  if (/form|input|email|text-input|field|chip/.test(t)) return 'fields';
  // Button types must always render as buttons — check before generic card/text.
  if (/button|cta|primary-button|secondary-button|^primary$|^secondary$/.test(t)) return 'button';
  if (/chat|message|bubble/.test(t)) return 'message';
  if (/^text$|paragraph|body|copy/.test(t)) return 'text';
  if (/card/.test(t)) return 'block';
  return 'block';
}

/**
 * Neutral fallback rows from the screen name — never invent unrelated businesses.
 * @param {string} [screenName]
 * @returns {string[][]}
 */
export function neutralRowsFromScreenName(screenName = '') {
  const base = String(screenName || '')
    .trim()
    .replace(/\s+/g, ' ');
  const noun = base || 'Item';
  return [
    [`${noun} 1`, 'Details', 'Open'],
    [`${noun} 2`, 'Details', 'New']
  ];
}

/**
 * Prefer the Spec's own sampleRows and labels. With none, show neutral text from the screen name.
 * @param {object} component
 * @param {{ screenName?: string }} [opts]
 * @returns {string[][]}
 */
export function tableRowsForComponent(component = {}, opts = {}) {
  if (Array.isArray(component.sampleRows) && component.sampleRows.length) {
    return component.sampleRows
      .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : null))
      .filter(Boolean)
      .slice(0, 4);
  }
  return neutralRowsFromScreenName(opts.screenName || component.label || '');
}

/**
 * Safe display label — never falls back to a raw type name.
 * @param {object} component
 * @param {string} [fallback]
 */
function safeLabel(component, fallback = 'Content') {
  const label = String(component?.label || '').trim();
  if (label && !FORBIDDEN_TYPE_NAMES.includes(label.toLowerCase())) return label;
  return fallback;
}

/**
 * @param {string} status
 */
function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (/booked|full|done|shipped|active|yes|confirmed|open/.test(s)) return 'ok';
  if (/error|fail|lost|overdue|blocked/.test(s)) return 'bad';
  if (/new|due|pending|draft|wait/.test(s)) return 'new';
  return 'neutral';
}

/**
 * @param {string[][]} rows
 * @param {{ selectable?: boolean }} [opts]
 */
function renderListRows(rows, opts = {}) {
  return rows.map((row, idx) => {
    const name = row[0] || 'Item';
    const detail = row[1] || '';
    const status = row[2] || '';
    const selected = Boolean(opts.selectable && idx === 0);
    const cells = [
      el('div', { class: 's2-mockup__list-main' }, [
        el('span', { class: 's2-mockup__list-name' }, escapeHtml(name)),
        detail
          ? el('span', { class: 's2-mockup__list-detail' }, escapeHtml(detail))
          : ''
      ])
    ];
    if (status) {
      cells.push(
        el(
          'span',
          {
            class: `s2-mockup__status s2-mockup__status--${statusTone(status)}`
          },
          escapeHtml(status)
        )
      );
    }
    return el(
      'div',
      {
        class: `s2-mockup__list-row${selected ? ' is-selected' : ''}`,
        'data-testid': selected ? 'mockup-row-selected' : undefined
      },
      cells
    );
  });
}

/**
 * Day / time slot chips — one selected.
 * @param {string[][]} rows
 */
function renderSlotPicker(rows) {
  return el(
    'div',
    { class: 's2-mockup__slots', 'data-testid': 'mockup-slots' },
    rows.slice(0, 4).map((row, idx) => {
      const day = row[0] || 'Tue';
      const who = row[1] || '';
      const status = row[2] || '';
      const selected = idx === 0;
      return el(
        'button',
        {
          type: 'button',
          class: `s2-mockup__slot-chip${selected ? ' is-selected' : ''}`,
          'data-testid': selected ? 'mockup-slot-selected' : 'mockup-slot',
          disabled: /booked|full/i.test(status) ? true : undefined
        },
        [
          el('span', { class: 's2-mockup__slot-day' }, escapeHtml(day)),
          who ? el('span', { class: 's2-mockup__slot-who' }, escapeHtml(who)) : '',
          status
            ? el(
                'span',
                {
                  class: `s2-mockup__status s2-mockup__status--${statusTone(status)}`
                },
                escapeHtml(status)
              )
            : ''
        ]
      );
    })
  );
}

/**
 * Real top bar: brand + small account icon (not a large green Account CTA).
 * @param {object} component
 * @param {object} screen
 */
function renderTopBar(component, screen) {
  const brand = safeLabel(component, screen?.name || 'App');
  return el('div', { class: 's2-mockup__topbar', 'data-testid': 'mockup-topbar' }, [
    el('span', { class: 's2-mockup__brand' }, escapeHtml(brand)),
    el(
      'span',
      {
        class: 's2-mockup__account-icon',
        'aria-label': 'Account',
        title: 'Account',
        'data-testid': 'mockup-account-icon'
      },
      ''
    )
  ]);
}

/**
 * Prefer a screen-specific action when the Spec only says "Continue".
 * @param {object} component
 * @param {object} [screen]
 */
function actionButtonLabel(component, screen) {
  const raw = safeLabel(component, '');
  if (raw && !/^continue$/i.test(raw)) return raw;
  const screenName = String(screen?.name || '').trim();
  if (/book|appoint|schedule|shift/i.test(screenName)) return `Confirm ${screenName}`;
  if (/report|submit|send/i.test(screenName)) return `Submit ${screenName}`;
  if (/save|prefer|setting|account|profile/i.test(screenName)) return 'Save';
  if (/map|sight/i.test(screenName)) return 'Share location';
  if (/chat|message/i.test(screenName)) return 'Send message';
  if (/earn|pay|wallet/i.test(screenName)) return 'View details';
  if (screenName) return `Open ${screenName}`;
  return 'Continue';
}

/**
 * Primary / secondary action — always a real button using the component label.
 * @param {object} component
 * @param {{ secondary?: boolean, screen?: object }} [opts]
 */
function renderActionButton(component, opts = {}) {
  const label = actionButtonLabel(component, opts.screen);
  const secondary =
    opts.secondary || /secondary/i.test(String(component?.type || ''));
  return el(
    'button',
    {
      type: 'button',
      class: `s2-mockup__btn${secondary ? ' s2-mockup__btn--ghost' : ''}`,
      'data-testid': 'mockup-primary-button'
    },
    escapeHtml(label)
  );
}

/**
 * @param {object} component
 * @param {object} screen
 * @param {string} screenKind
 */
function renderComponentBlock(component, screen, screenKind) {
  const kind = componentVisualKind(component);
  const label = safeLabel(component);
  const screenName = String(screen?.name || '').trim();

  if (kind === 'header' || kind === 'nav') {
    return renderTopBar(component, screen);
  }

  if (kind === 'button') {
    return el('div', { class: 's2-mockup__actions' }, [
      renderActionButton(component, { screen })
    ]);
  }

  if (kind === 'metrics') {
    const parts = label
      .split(/[·|/,&]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const metrics = (parts.length ? parts : [label, 'Active', 'Done']).slice(0, 3);
    return el('div', { class: 's2-mockup__section' }, [
      el(
        'div',
        { class: 's2-mockup__metrics' },
        metrics.map((m, i) =>
          el('div', { class: 's2-mockup__metric' }, [
            el('span', {}, escapeHtml(m)),
            el('span', { class: 's2-mockup__metric-value' }, i === 0 ? '128' : i === 1 ? '64%' : '12')
          ])
        )
      )
    ]);
  }

  if (kind === 'rows') {
    const rows = tableRowsForComponent(component, { screenName });
    const looksLikeSlots =
      screenKind === 'calendar' ||
      rows.some((r) => /\d{1,2}:\d{2}|am|pm|tue|wed|thu|fri|sat|sun|mon/i.test(String(r[0] || '')));
    return el('div', { class: 's2-mockup__section' }, [
      el('p', { class: 's2-mockup__section-label' }, escapeHtml(label)),
      looksLikeSlots ? renderSlotPicker(rows) : el('div', { class: 's2-mockup__list' }, renderListRows(rows))
    ]);
  }

  if (kind === 'fields') {
    const fieldLabel = label === 'Content' ? 'Name' : label;
    return el('div', { class: 's2-mockup__section' }, [
      el('label', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__section-label' }, escapeHtml(fieldLabel)),
        el('span', { class: 's2-mockup__input', 'data-testid': 'mockup-field' }, 'Type here…')
      ]),
      el('label', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__section-label' }, 'Notes'),
        el('span', { class: 's2-mockup__input' }, 'Optional details')
      ])
    ]);
  }

  if (kind === 'message') {
    return el('div', { class: 's2-mockup__section' }, [
      el('div', { class: 's2-mockup__bubble' }, [el('span', {}, escapeHtml(label || 'Hi — how can I help?'))]),
      el('span', { class: 's2-mockup__input' }, 'Write a message…')
    ]);
  }

  if (kind === 'text') {
    return el('p', { class: 's2-mockup__copy' }, escapeHtml(label));
  }

  // Generic block / card — light section, not another identical grey card stack.
  if (screenKind === 'calendar' && !component.sampleRows) {
    const rows = tableRowsForComponent(component, { screenName });
    return el('div', { class: 's2-mockup__section' }, [
      el('p', { class: 's2-mockup__section-label' }, escapeHtml(label)),
      renderSlotPicker(rows)
    ]);
  }

  if (screenKind === 'settings') {
    return el('div', { class: 's2-mockup__section' }, [
      el('div', { class: 's2-mockup__toggle' }, [el('span', {}, escapeHtml(label || 'Email alerts')), el('span', {}, 'On')]),
      el('div', { class: 's2-mockup__toggle' }, [el('span', {}, 'Weekly summary'), el('span', {}, 'Off')])
    ]);
  }

  return el('div', { class: 's2-mockup__section s2-mockup__section--card' }, [
    el('p', { class: 's2-mockup__section-label' }, escapeHtml(label)),
    el('p', { class: 's2-mockup__copy' }, escapeHtml(`About ${screenName || 'this screen'}`))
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
      payload.cta
        ? el('div', { class: 's2-mockup__body' }, [
            el(
              'button',
              { type: 'button', class: 's2-mockup__btn', 'data-testid': 'mockup-primary-button' },
              escapeHtml(payload.cta)
            )
          ])
        : ''
    ];
  }
  if (stateKey === 'error') {
    const banner = payload.banner || 'Something went wrong';
    return [
      el('div', { class: 's2-mockup__banner s2-mockup__banner--error' }, escapeHtml(banner)),
      el('div', { class: 's2-mockup__body' }, [
        el(
          'button',
          { type: 'button', class: 's2-mockup__btn', 'data-testid': 'mockup-primary-button' },
          escapeHtml(payload.cta || 'Retry')
        )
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
  const components = Array.isArray(screen.wireframe?.components)
    ? screen.wireframe.components
    : [];

  // Skip text/card copy already shown above the mock as the screen summary,
  // and collapse identical text+card pairs (common generator artifact).
  const summaryKeys = new Set(
    [screen.plainSummary, screen.purpose, screen.description]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const seen = new Set();
  const filtered = [];
  for (const c of components) {
    const key = String(c?.label || '')
      .trim()
      .toLowerCase();
    const visual = componentVisualKind(c);
    if (key && (visual === 'text' || visual === 'block')) {
      if (summaryKeys.has(key) || seen.has(key)) continue;
      seen.add(key);
    }
    filtered.push(c);
  }

  const bodyParts = overlay
    ? overlay
    : [
        el(
          'div',
          { class: 's2-mockup__body' },
          filtered.map((c) => renderComponentBlock(c, screen, kind))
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
      ...bodyParts
    ]
  );
}
