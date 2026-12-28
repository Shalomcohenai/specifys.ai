import { el, escapeHtml } from './dom.js?v=20261228b';

export const REQ_STATUSES = ['draft', 'approved', 'in_dev', 'done', 'verified'];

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
 * @param {object} req
 */
function renderJumpLinks(req) {
  const groups = [
    ['screen', req.screenIds || []],
    ['api', req.apiIds || []],
    ['task', req.taskIds || []]
  ];
  return groups
    .flatMap(([type, ids]) =>
      ids.map((id) =>
        el(
          'button',
          {
            type: 'button',
            class: 's2-jump-link',
            'data-entity-type': type,
            'data-entity-id': id,
            'data-action': `select-${type}`
          },
          escapeHtml(id)
        )
      )
    )
    .join('');
}

/**
 * @param {Array<object>} requirements
 * @param {{query?: string, status?: string, selectedId?: string|null}} [opts]
 */
export function renderRequirementsHtml(requirements = [], opts = {}) {
  const filtered = filterRequirements(requirements, opts);
  const statusOptions = ['', ...REQ_STATUSES]
    .map((s) =>
      el(
        'option',
        { value: s, selected: (opts.status || '') === s || (!opts.status && s === '') },
        s || 'All statuses'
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
              'aria-label': `Criterion ${i + 1}`
            }),
            el('span', {}, escapeHtml(c))
          ])
        )
        .join('');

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
            el('span', { class: 's2-req-id' }, escapeHtml(req.id)),
            req.priority
              ? el(
                  'span',
                  {
                    class: `s2-pill s2-priority s2-priority-${escapeHtml(String(req.priority).toLowerCase())}`,
                    'data-testid': 'req-priority'
                  },
                  escapeHtml(String(req.priority).toLowerCase())
                )
              : '',
            el('span', { class: `s2-status s2-status-${escapeHtml(req.status)}` }, escapeHtml(req.status))
          ]),
          el('h3', {}, escapeHtml(req.title)),
          el('p', {}, escapeHtml(req.description || '')),
          el('p', { class: 's2-kicker' }, 'Acceptance criteria'),
          el('ul', { class: 's2-ac-checklist' }, criteria),
          el('div', { class: 's2-jump-row' }, [
            el('span', { class: 's2-kicker' }, 'Jumps'),
            renderJumpLinks(req) || el('span', { class: 's2-muted' }, 'None')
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
          placeholder: 'Filter requirements…',
          value: opts.query || '',
          'data-action': 'filter-requirements',
          'aria-label': 'Filter requirements'
        }),
        el('select', { class: 's2-select', 'data-action': 'filter-req-status', 'aria-label': 'Filter by status' }, statusOptions)
      ])
    ]),
    el('div', { class: 's2-req-list' }, cards || el('p', { class: 's2-empty' }, 'No requirements match.'))
  ]);
}
