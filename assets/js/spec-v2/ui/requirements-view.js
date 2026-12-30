import { el, escapeHtml } from './dom.js?v=20261228c';
import { renderCodeBadgeHtml } from './spec-codes.js?v=20261230c';

export const REQ_STATUSES = ['draft', 'approved', 'in_dev', 'done', 'verified'];

const STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  approved: 'Approved',
  in_dev: 'In progress',
  done: 'Done',
  verified: 'Verified'
});

/**
 * @param {Array<object>} requirements
 * @param {{query?: string, status?: string}} [opts]
 */
export function filterRequirements(requirements = [], opts = {}) {
  const q = String(opts.query || '').trim().toLowerCase();
  const status = String(opts.status || '').trim().toLowerCase();
  return requirements.filter((req) => {
    if (status && String(req.status || '').toLowerCase() !== status) return false;
    if (!q) return true;
    const hay = `${req.id} ${req.title} ${req.description} ${(req.acceptanceCriteria || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Resolve a readable label for a linked entity id.
 * @param {string} type
 * @param {string} id
 * @param {{ screenNames?: Record<string,string>, taskNames?: Record<string,string>, apiNames?: Record<string,string> }} [lookup]
 */
function linkedEntityLabel(type, id, lookup = {}) {
  const code = String(id || '').trim();
  if (!code) return '';
  if (type === 'screen' && lookup.screenNames?.[code]) return String(lookup.screenNames[code]);
  if (type === 'task' && lookup.taskNames?.[code]) return String(lookup.taskNames[code]);
  if (type === 'api' && lookup.apiNames?.[code]) return String(lookup.apiNames[code]);
  return '';
}

/**
 * @param {object} req
 * @param {{ screenNames?: Record<string,string>, taskNames?: Record<string,string>, apiNames?: Record<string,string> }} [lookup]
 */
function renderJumpLinks(req, lookup = {}) {
  const groups = [
    ['screen', req.screenIds || []],
    ['api', req.apiIds || []],
    ['task', req.taskIds || []]
  ];
  return groups
    .flatMap(([type, ids]) =>
      ids
        .map((raw) => String(raw || '').trim())
        .filter(Boolean)
        .map((id) => {
          const name = linkedEntityLabel(type, id, lookup);
          // Single control — never nest a code-badge <button> inside (that left an empty pill).
          return el(
            'button',
            {
              type: 'button',
              class: 's2-jump-link',
              'data-entity-type': type,
              'data-entity-id': id,
              'data-action': `select-${type}`,
              'data-testid': `jump-${type}-${id}`,
              title: name ? `${name} (${id})` : id
            },
            [
              name
                ? el('span', { class: 's2-jump-link__name' }, escapeHtml(name))
                : '',
              el('span', { class: 's2-jump-link__code' }, escapeHtml(id))
            ]
          );
        })
    )
    .join('');
}

/**
 * @param {Array<object>} requirements
 * @param {{
 *   query?: string,
 *   status?: string,
 *   selectedId?: string|null,
 *   screenNames?: Record<string,string>,
 *   taskNames?: Record<string,string>,
 *   apiNames?: Record<string,string>
 * }} [opts]
 */
export function renderRequirementsHtml(requirements = [], opts = {}) {
  const filtered = filterRequirements(requirements, opts);
  const lookup = {
    screenNames: opts.screenNames || {},
    taskNames: opts.taskNames || {},
    apiNames: opts.apiNames || {}
  };
  const statusOptions = ['', ...REQ_STATUSES]
    .map((s) =>
      el(
        'option',
        { value: s, selected: (opts.status || '') === s || (!opts.status && s === '') },
        s ? STATUS_LABELS[s] || s : 'All statuses'
      )
    )
    .join('');

  const cards = filtered
    .map((req) => {
      const selected = req.id === opts.selectedId ? ' is-selected' : '';
      const criteria = (req.acceptanceCriteria || [])
        .map((c, i) =>
          el('li', {}, [
            el('input', {
              type: 'checkbox',
              disabled: true,
              checked: req.status === 'done' || req.status === 'verified' ? true : undefined,
              'aria-label': `Done-when item ${i + 1}`
            }),
            el('span', {}, escapeHtml(c))
          ])
        )
        .join('');

      const statusLabel = STATUS_LABELS[req.status] || req.status || '';

      return el(
        'article',
        {
          class: `s2-req-card${selected}`,
          'data-entity-type': 'requirement',
          'data-entity-id': req.id,
          'data-action': 'select-requirement',
          tabindex: '0',
          role: 'button'
        },
        [
          el('div', { class: 's2-req-card-head' }, [
            renderCodeBadgeHtml(req.id),
            req.priority
              ? el(
                  'span',
                  {
                    class: `s2-pill s2-priority s2-priority-${escapeHtml(String(req.priority).toLowerCase())}`,
                    'data-testid': 'req-priority'
                  },
                  escapeHtml(
                    String(req.priority).toLowerCase() === 'must'
                      ? 'Must have'
                      : String(req.priority).toLowerCase() === 'nice'
                        ? 'Nice to have'
                        : String(req.priority)
                  )
                )
              : '',
            statusLabel
              ? el(
                  'span',
                  { class: `s2-status s2-status-${escapeHtml(req.status)}` },
                  escapeHtml(statusLabel)
                )
              : ''
          ]),
          el('h3', { class: 's2-entity-name' }, escapeHtml(req.title)),
          el('p', {}, escapeHtml(req.description || '')),
          el('p', { class: 's2-kicker' }, 'Done when'),
          el('ul', { class: 's2-ac-checklist' }, criteria),
          el('div', { class: 's2-jump-row' }, [
            el('span', { class: 's2-kicker' }, 'Linked to'),
            renderJumpLinks(req, lookup) || el('span', { class: 's2-muted' }, 'None yet')
          ])
        ]
      );
    })
    .join('');

  return el('section', { class: 's2-requirements' }, [
    el('header', { class: 's2-section-header s2-section-header-row' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Features & Goals'),
        el('h2', { class: 's2-section-title' }, 'What the product must deliver')
      ]),
      el('div', { class: 's2-filters' }, [
        el('input', {
          type: 'search',
          class: 's2-input',
          placeholder: 'Filter goals…',
          value: opts.query || '',
          'data-action': 'filter-requirements',
          'aria-label': 'Filter goals'
        }),
        el(
          'select',
          { class: 's2-select', 'data-action': 'filter-req-status', 'aria-label': 'Filter by status' },
          statusOptions
        )
      ])
    ]),
    el('div', { class: 's2-req-list' }, cards || el('p', { class: 's2-empty' }, 'No goals match.'))
  ]);
}
