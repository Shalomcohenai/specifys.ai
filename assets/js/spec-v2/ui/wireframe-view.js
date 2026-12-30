/**
 * App Screens view — realistic mockups, plain-English labels, Advanced states.
 * Built from scratch for Sprint 13 Track B (replaces the prior wireframe chrome).
 */

import { el, escapeHtml } from './dom.js?v=20261228c';
import { renderCodeBadgeHtml } from './spec-codes.js?v=20261230c';
import {
  renderScreenMockupHtml,
  tableRowsForComponent
} from './screen-mockups.js?v=20261231b';

export { tableRowsForComponent };

const GOAL_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'or',
  'the',
  'with',
  'for',
  'of',
  'to',
  'in',
  'on',
  'at',
  'by',
  'from',
  'this',
  'that'
]);

/**
 * @param {unknown} text
 * @returns {string[]}
 */
function contentWords(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !GOAL_STOP_WORDS.has(word));
}

/**
 * Pick the linked goal whose title shares the most words with the screen
 * name and description. Keep the first linked goal when none match.
 * @param {object|null|undefined} screen
 * @param {object[]} [requirements]
 * @returns {object|null}
 */
export function pickLinkedGoalForScreen(screen, requirements = []) {
  if (!screen) return null;
  const linkedIds = [
    ...(screen.requirementIds || []),
    ...((screen.wireframe?.components || []).flatMap((c) => c.requirementIds || []))
  ];
  const seen = new Set();
  const linked = [];
  for (const id of linkedIds) {
    const key = String(id || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const req = (requirements || []).find((r) => r && String(r.id) === key);
    if (req) linked.push(req);
  }
  if (!linked.length) return null;

  const screenWords = new Set(
    contentWords(
      [screen.name, screen.plainSummary, screen.purpose, screen.description].filter(Boolean).join(' ')
    )
  );

  let best = linked[0];
  let bestScore = 0;
  for (const req of linked) {
    const score = contentWords(req.title).filter((word) => screenWords.has(word)).length;
    if (score > bestScore) {
      bestScore = score;
      best = req;
    }
  }
  return best;
}

export const WIREFRAME_STATES = ['default', 'loading', 'empty', 'error'];

/** Plain labels shown in the Advanced state switcher. */
export const STATE_LABELS = Object.freeze({
  default: 'Normal',
  loading: 'Loading',
  empty: 'Nothing here yet',
  error: 'Something went wrong'
});

/**
 * @param {object} screen
 * @param {'default'|'loading'|'empty'|'error'} [state]
 */
export function resolveWireframeState(screen, state = 'default') {
  const states = screen?.wireframe?.states || {};
  const key = WIREFRAME_STATES.includes(state) ? state : 'default';
  // Older specs may store states as a string array — treat that as no payloads.
  const payloadSource =
    states && typeof states === 'object' && !Array.isArray(states) ? states : {};
  return {
    key,
    payload: payloadSource[key] || payloadSource.default || { banner: null, rows: 0, cta: null }
  };
}

/**
 * One-sentence summary of what the user does on this screen.
 * Prefer plainSummary; fall back to purpose, then description.
 * @param {object} screen
 */
export function screenPlainSummary(screen) {
  const plain = String(screen?.plainSummary || '').trim();
  if (plain) return plain;
  const purpose = String(screen?.purpose || '').trim();
  if (purpose) return purpose;
  return String(screen?.description || '').trim();
}

/**
 * @param {object[]} screens
 * @param {string|null|undefined} activeId
 */
function renderScreenSwitcher(screens, activeId) {
  if (!Array.isArray(screens) || screens.length < 2) return '';
  const buttons = screens
    .map((s) => {
      const label = String(s.name || s.id || 'Screen').trim();
      return el(
        'button',
        {
          type: 'button',
          class: `s2-screen-switch${s.id === activeId ? ' is-active' : ''}`,
          'data-action': 'select-screen',
          'data-entity-id': s.id,
          'data-testid': `wireframe-screen-${escapeHtml(s.id)}`,
          'aria-pressed': s.id === activeId ? 'true' : 'false',
          title: s.id ? `Opens ${s.id}` : undefined
        },
        [
          el('span', { class: 's2-screen-switch__name' }, escapeHtml(label)),
          s.id ? el('span', { class: 's2-screen-switch__code' }, escapeHtml(s.id)) : ''
        ]
      );
    })
    .join('');
  return el(
    'div',
    {
      class: 's2-screen-switcher',
      role: 'group',
      'aria-label': 'App screens',
      'data-testid': 'wireframe-screen-switcher'
    },
    buttons
  );
}

/**
 * Collapsed Advanced panel: screen states + redesign.
 * @param {object} screen
 * @param {string} key
 * @param {{ regenerating?: boolean, canEdit?: boolean, advancedOpen?: boolean }} opts
 */
function renderAdvancedPanel(screen, key, opts = {}) {
  const canEdit = opts.canEdit !== false;
  const open = Boolean(opts.advancedOpen);

  const stateSwitcher = WIREFRAME_STATES.map((s) =>
    el(
      'button',
      {
        type: 'button',
        class: `s2-state-btn${s === key ? ' is-active' : ''}`,
        'data-action': 'wireframe-state',
        'data-state': s,
        'aria-pressed': s === key ? 'true' : 'false',
        'data-testid': `wireframe-state-${s}`
      },
      escapeHtml(STATE_LABELS[s] || s)
    )
  ).join('');

  const redesign = canEdit
    ? el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-ghost',
          'data-action': 'confirm-redesign-wireframe',
          'data-screen-id': screen.id,
          'data-testid': 'regenerate-wireframe',
          disabled: opts.regenerating ? true : undefined
        },
        opts.regenerating ? 'Redesigning…' : 'Redesign this screen'
      )
    : '';

  const redesignHint = canEdit
    ? el(
        'p',
        { class: 's2-advanced__hint', 'data-testid': 'redesign-hint' },
        'Redesign redraws this screen’s mockup from your Spec. Labels and linked goals stay; the layout preview refreshes.'
      )
    : '';

  return el(
    'details',
    {
      class: 's2-advanced',
      'data-testid': 'screen-advanced',
      open: open ? true : undefined
    },
    [
      el('summary', { class: 's2-advanced__summary' }, 'Advanced'),
      el('div', { class: 's2-advanced__body' }, [
        el(
          'p',
          { class: 's2-advanced__why' },
          'Developers need these extra views — Normal, Loading, Nothing here yet, and Something went wrong — so the real app behaves well in every situation.'
        ),
        el(
          'div',
          {
            class: 's2-state-switcher',
            role: 'group',
            'aria-label': 'Screen preview state'
          },
          stateSwitcher
        ),
        redesignHint,
        redesign
      ])
    ]
  );
}

/**
 * @param {object|null} inspectorRequirement
 */
function renderInspector(inspectorRequirement) {
  if (!inspectorRequirement) {
    return el('aside', { class: 's2-wf-inspector s2-wf-inspector-empty' }, [
      el(
        'p',
        { class: 's2-muted' },
        'Select a linked goal on the Overview tab to see what this screen must deliver.'
      )
    ]);
  }

  return el('aside', { class: 's2-wf-inspector', 'aria-live': 'polite' }, [
    el('p', { class: 's2-kicker' }, 'Linked goal'),
    el('h3', { class: 's2-wf-inspector-title' }, [
      el('span', { class: 's2-entity-name' }, escapeHtml(inspectorRequirement.title || '')),
      ' ',
      renderCodeBadgeHtml(inspectorRequirement.id)
    ]),
    el('p', { class: 's2-wf-inspector-desc' }, escapeHtml(inspectorRequirement.description || '')),
    el('p', { class: 's2-kicker' }, 'Done when'),
    el(
      'ul',
      { class: 's2-ac-list' },
      (inspectorRequirement.acceptanceCriteria || []).map((c) => el('li', {}, escapeHtml(c)))
    )
  ]);
}

/**
 * @param {object|null} screen
 * @param {'default'|'loading'|'empty'|'error'} [state]
 * @param {object|null} [inspectorRequirement]
 * @param {{
 *   regenerating?: boolean,
 *   screens?: object[],
 *   canEdit?: boolean,
 *   advancedOpen?: boolean
 * }} [opts]
 */
export function renderWireframeHtml(screen, state = 'default', inspectorRequirement = null, opts = {}) {
  if (!screen) {
    return el('section', { class: 's2-wireframes' }, [
      el(
        'p',
        { class: 's2-empty' },
        'Pick a screen from the map on Overview, or use Add → Screen to create one.'
      )
    ]);
  }

  const { key, payload } = resolveWireframeState(screen, state);
  const summary = screenPlainSummary(screen);
  const switcher = renderScreenSwitcher(opts.screens || [], screen.id);
  const mockup = renderScreenMockupHtml(screen, key, { payload });
  const advanced = renderAdvancedPanel(screen, key, opts);
  const inspector = renderInspector(inspectorRequirement);

  return el('section', { class: 's2-wireframes', 'data-screen-id': screen.id }, [
    el('header', { class: 's2-wf-header' }, [
      el('div', { class: 's2-wf-header__copy' }, [
        el('p', { class: 's2-kicker' }, 'App Screens'),
        el('h2', { class: 's2-section-title s2-wf-screen-title' }, [
          el('span', { class: 's2-entity-name' }, escapeHtml(screen.name || 'Screen')),
          ' ',
          renderCodeBadgeHtml(screen.id)
        ]),
        summary
          ? el('p', { class: 's2-section-sub', 'data-testid': 'screen-plain-summary' }, escapeHtml(summary))
          : ''
      ]),
      el('div', { class: 's2-wf-header-actions' }, [switcher])
    ]),
    el('div', { class: 's2-wf-layout' }, [
      el('div', { class: 's2-wf-canvas-col' }, [
        el(
          'div',
          {
            class: `s2-wf-canvas layout-${escapeHtml(screen.wireframe?.layout || 'stack')}`,
            'data-testid': 'screen-canvas'
          },
          [mockup]
        ),
        advanced
      ]),
      inspector
    ])
  ]);
}
