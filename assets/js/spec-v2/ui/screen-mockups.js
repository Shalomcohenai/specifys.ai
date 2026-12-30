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

const COLUMN_HEADER_WORDS = new Set([
  'date',
  'time',
  'status',
  'name',
  'role',
  'client',
  'title',
  'detail',
  'details',
  'type',
  'owner',
  'email',
  'phone',
  'amount',
  'price',
  'qty',
  'quantity',
  'category',
  'location',
  'action',
  'actions',
  'id',
  'user',
  'customer',
  'guest',
  'shift',
  'day',
  'slot',
  'notes',
  'description',
  'priority',
  'assignee',
  'due',
  'start',
  'end',
  'duration',
  'service',
  'item',
  'product',
  'order',
  'when',
  'who'
]);

/**
 * A saved first row is a header when every cell is a column name.
 * @param {string[]} row
 */
export function isColumnHeaderRow(row) {
  if (!Array.isArray(row) || row.length < 2) return false;
  const cells = row.map((cell) => String(cell ?? '').trim()).filter(Boolean);
  if (cells.length < 2) return false;
  return cells.every((cell) => {
    const key = cell.toLowerCase().replace(/[^a-z]/g, '');
    return COLUMN_HEADER_WORDS.has(key);
  });
}

/**
 * Use the Spec's own sampleRows. With none, show no list.
 * Drop a leading row that is clearly column names.
 * @param {object} component
 * @param {{ screenName?: string }} [opts]
 * @returns {string[][]}
 */
export function tableRowsForComponent(component = {}, _opts = {}) {
  if (!Array.isArray(component.sampleRows) || !component.sampleRows.length) return [];
  const rows = component.sampleRows
    .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : null))
    .filter(Boolean);
  const usable = rows.length && isColumnHeaderRow(rows[0]) ? rows.slice(1) : rows;
  return usable.slice(0, 4);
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
 * True when the first cell is a day/time chip (not a person name like "Alex").
 * Word boundaries avoid matching "am" inside Amanda / Alex / Sam.
 * @param {string} cell
 */
export function cellLooksLikeTimeSlot(cell) {
  const text = String(cell || '').trim();
  if (!text) return false;
  if (/\d{1,2}:\d{2}/.test(text)) return true;
  return /\b(?:am|pm|tue|wed|thu|fri|sat|sun|mon)\b/i.test(text);
}

/**
 * Prefer list rows unless the first cell itself looks like a day/time chip.
 * Do not force slots just because the screen kind is calendar — Home screens
 * often mention "schedule" in purpose while listing named appointments.
 * @param {string[][]} rows
 */
function rowsLookLikeSlots(rows) {
  return (Array.isArray(rows) ? rows : []).some((r) => cellLooksLikeTimeSlot(r?.[0]));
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
    const top = [
      el('span', { class: 's2-mockup__list-name' }, escapeHtml(name)),
      status
        ? el(
            'span',
            {
              class: `s2-mockup__status s2-mockup__status--${statusTone(status)}`
            },
            escapeHtml(status)
          )
        : ''
    ];
    return el(
      'div',
      {
        class: `s2-mockup__list-row${selected ? ' is-selected' : ''}`,
        'data-testid': selected ? 'mockup-row-selected' : undefined
      },
      [
        el('div', { class: 's2-mockup__list-top' }, top),
        detail ? el('span', { class: 's2-mockup__list-detail' }, escapeHtml(detail)) : ''
      ]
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
const DESTRUCTIVE_CTA =
  /^(cancel|delete|remove|discard|close)(\s|$)/i;

/**
 * Whole-word match so "add" does not hit "address" and "new" does not hit "renew"/"news".
 * @param {string} text
 * @param {string} alternation  // e.g. "add|create|start"
 */
function hasWholeWord(text, alternation) {
  return new RegExp(`(?:^|[^a-z0-9])(?:${alternation})(?=[^a-z0-9]|$)`, 'i').test(
    String(text || '')
  );
}

/**
 * Prefer create / continue wording. Never use cancel, delete, or remove as the green CTA.
 * Decide from the screen name first; use purpose only when it yields a natural short phrase.
 * @param {object} component
 * @param {object} [screen]
 */
export function actionButtonLabel(component, screen) {
  const raw = safeLabel(component, '');
  if (raw && !/^continue$/i.test(raw) && !DESTRUCTIVE_CTA.test(raw)) return raw;
  const name = String(screen?.name || '').trim();
  const purpose = String(screen?.purpose || screen?.plainSummary || '').trim();

  // Name-first for strong screen kinds (avoid purpose traps like address/renew/news).
  if (hasWholeWord(name, 'booking|appointments?|schedules?|shifts?|reservations?')) {
    return name ? `Confirm ${name}` : 'Confirm';
  }
  if (/^book\b/i.test(name) && !/\baddress\b/i.test(name)) {
    return name ? `Confirm ${name}` : 'Confirm';
  }
  if (hasWholeWord(name, 'checkout|payments?|wallet')) {
    return 'Continue';
  }
  if (hasWholeWord(name, 'settings?|account|profile|preferences?')) {
    return 'Save';
  }
  if (hasWholeWord(name, 'chat|messages?')) {
    return 'Send message';
  }
  if (hasWholeWord(name, 'map|sights?')) {
    return 'Share location';
  }
  if (hasWholeWord(name, 'reports?')) {
    return name ? `Submit ${name}` : 'Submit';
  }
  if (/\baddress\s+book\b/i.test(name) || hasWholeWord(name, 'renewals?|news')) {
    return name ? `Continue with ${name}` : 'Continue';
  }

  // Purpose only when it forms a natural short CTA (e.g. "Add client").
  const purposeAdd = purpose.match(/\badd(?:\s+(?:a|an|the|new))?\s+([a-z][a-z\s]{1,28}?)\b/i);
  if (purposeAdd) {
    let object = String(purposeAdd[1] || '')
      .replace(/\b(ones?|items?|entries)\b/gi, '')
      .trim()
      .replace(/\s+/g, ' ');
    // "add new ones" → empty after stripping; use the noun before "and add…".
    if (!object) {
      const before = purpose.match(/\b([a-z]+)\b(?:\s+and)?\s+add\b/i);
      object = before ? String(before[1] || '').replace(/s$/i, '') : '';
    }
    if (object && object.split(' ').length <= 3 && !/address|renew|news/i.test(object)) {
      return `Add ${object}`;
    }
  }

  // Remaining purpose heuristics — whole words only.
  if (hasWholeWord(purpose, 'create|start') && name) return `Create ${name}`;
  if (hasWholeWord(purpose, 'submit|report') && name) return `Submit ${name}`;
  if (hasWholeWord(purpose, 'save')) return 'Save';
  if (hasWholeWord(purpose, 'send') && hasWholeWord(purpose, 'messages?')) {
    return 'Send message';
  }

  // Home / Dashboard / Overview: natural purpose action above, else plain Continue.
  if (hasWholeWord(name, 'dashboard|home|overview')) {
    return 'Continue';
  }
  if (hasWholeWord(name, 'feed|list')) {
    return name ? `Continue with ${name}` : 'Continue';
  }

  if (name) return `Continue with ${name}`;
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
    const authored = tableRowsForComponent(component, { screenName });
    if (authored.length) {
      return el('div', { class: 's2-mockup__section' }, [
        label && label !== 'Content'
          ? el('p', { class: 's2-mockup__section-label' }, escapeHtml(label))
          : '',
        el('div', { class: 's2-mockup__list' }, renderListRows(authored))
      ]);
    }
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
    if (!rows.length) return '';
    const looksLikeSlots = rowsLookLikeSlots(rows);
    const heading =
      label && label !== 'Content'
        ? el('p', { class: 's2-mockup__section-label' }, escapeHtml(label))
        : '';
    return el('div', { class: 's2-mockup__section' }, [
      heading,
      looksLikeSlots ? renderSlotPicker(rows) : el('div', { class: 's2-mockup__list' }, renderListRows(rows))
    ]);
  }

  if (kind === 'fields') {
    const fieldLabel = label === 'Content' ? 'Name' : label;
    const example = String(component?.example || '').trim();
    const passwordField = /password|passwd|passcode/i.test(`${fieldLabel} ${example}`);
    const shown = passwordField ? '••••••••' : example;
    return el('div', { class: 's2-mockup__section' }, [
      el('label', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__section-label' }, escapeHtml(fieldLabel)),
        el('span', { class: 's2-mockup__input', 'data-testid': 'mockup-field' }, escapeHtml(shown))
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

  // Cards / blocks with authored sampleRows render as lists (same shape as backend rows).
  const authoredRows = tableRowsForComponent(component, { screenName });
  if (authoredRows.length) {
    const looksLikeSlots = rowsLookLikeSlots(authoredRows);
    return el('div', { class: 's2-mockup__section' }, [
      label && label !== 'Content'
        ? el('p', { class: 's2-mockup__section-label' }, escapeHtml(label))
        : '',
      looksLikeSlots
        ? renderSlotPicker(authoredRows)
        : el('div', { class: 's2-mockup__list' }, renderListRows(authoredRows))
    ]);
  }

  const blockExample = String(component?.example || '').trim();
  if (blockExample) {
    return el('div', { class: 's2-mockup__section' }, [
      el('label', { class: 's2-mockup__field' }, [
        el('span', { class: 's2-mockup__section-label' }, escapeHtml(label)),
        el('span', { class: 's2-mockup__input', 'data-testid': 'mockup-field' }, escapeHtml(blockExample))
      ])
    ]);
  }

  // Generic block / card — light section, not another identical grey card stack.
  if (screenKind === 'calendar') {
    return el('div', { class: 's2-mockup__section s2-mockup__section--card' }, [
      el('p', { class: 's2-mockup__section-label' }, escapeHtml(label)),
      el('p', { class: 's2-mockup__copy' }, escapeHtml(`About ${screenName || 'this screen'}`))
    ]);
  }

  if (screenKind === 'settings') {
    return el('div', { class: 's2-mockup__section' }, [
      el('div', { class: 's2-mockup__toggle' }, [el('span', {}, escapeHtml(label || 'Preference')), el('span', {}, 'On')])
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

function componentText(component) {
  return `${component?.label || ''} ${component?.example || ''}`.trim();
}

/**
 * Account and settings mockups never show a password together with success and error messages.
 * @param {object[]} components
 * @param {string} screenKind
 */
export function hidePasswordBesideMessages(components, screenKind) {
  const list = Array.isArray(components) ? components : [];
  const accountish = screenKind === 'settings' || screenKind === 'form';
  const hasPassword = list.some((c) => /password|passwd|passcode/i.test(componentText(c)));
  const hasSuccess = list.some((c) => /success|saved|updated|all set/i.test(String(c?.label || '')));
  const hasError = list.some((c) => /error|invalid|failed|wrong|could not|unable/i.test(String(c?.label || '')));
  if (!hasPassword) return list;
  if (accountish && hasSuccess && hasError) {
    return list.filter((c) => !/password|passwd|passcode/i.test(componentText(c)));
  }
  return list.map((c) => {
    if (!/password|passwd|passcode/i.test(componentText(c))) return c;
    return { ...c, example: '' };
  });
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
  const rawComponents = Array.isArray(screen.wireframe?.components)
    ? screen.wireframe.components
    : [];
  const components = hidePasswordBesideMessages(rawComponents, kind);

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
