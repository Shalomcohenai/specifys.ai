import { el, escapeHtml } from './dom.js?v=20261226b';

/**
 * @param {string|null|undefined} auth
 */
export function formatAuthLabel(auth) {
  const raw = String(auth || 'none').trim();
  const lower = raw.toLowerCase();
  if (
    lower === 'none' ||
    lower === 'public' ||
    lower === 'no auth' ||
    lower === 'public / no auth' ||
    lower.includes('no auth')
  ) {
    return 'Public / No Auth';
  }
  if (lower.startsWith('auth:')) return raw;
  return `Auth: ${raw}`;
}

/**
 * @param {Array<object>} apis
 * @param {string} [query]
 * @param {string} [method]
 */
export function filterApis(apis = [], query = '', method = '') {
  const q = String(query || '').trim().toLowerCase();
  const m = String(method || '').trim().toUpperCase();
  return apis.filter((api) => {
    if (m && String(api.method || '').toUpperCase() !== m) return false;
    if (!q) return true;
    const hay = `${api.id} ${api.method} ${api.path} ${api.summary || ''} ${(api.requirementIds || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * @param {object} schema
 */
export function previewSchema(schema) {
  try {
    return JSON.stringify(schema ?? {}, null, 2);
  } catch {
    return '{}';
  }
}

/**
 * @param {Array<object>} apis
 * @param {{query?: string, method?: string, selectedId?: string|null}} [opts]
 */
export function renderApiExplorerHtml(apis = [], opts = {}) {
  const filtered = filterApis(apis, opts.query, opts.method);
  const methods = Array.from(new Set(apis.map((a) => String(a.method || '').toUpperCase()).filter(Boolean)));

  const methodOptions = ['', ...methods]
    .map((m) =>
      el(
        'option',
        { value: m, selected: (opts.method || '').toUpperCase() === m || (!opts.method && m === '') },
        m || 'All methods'
      )
    )
    .join('');

  const list = filtered
    .map((api) => {
      const selected = api.id === opts.selectedId ? ' is-selected' : '';
      const pills = (api.requirementIds || [])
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

      const authLabel = formatAuthLabel(api.auth);
      const expanded = api.id === opts.selectedId;
      return el(
        'article',
        {
          class: `s2-api-card${selected}`,
          'data-entity-type': 'api',
          'data-entity-id': api.id,
          'data-action': 'select-api',
          tabindex: '0',
          role: 'button',
          'aria-expanded': expanded ? 'true' : 'false'
        },
        [
          el('div', { class: 's2-api-card-head' }, [
            el('span', { class: `s2-method s2-method-${escapeHtml(String(api.method || '').toLowerCase())}` }, escapeHtml(api.method)),
            el('code', { class: 's2-api-path' }, escapeHtml(api.path)),
            el('span', { class: 's2-api-id' }, escapeHtml(api.id)),
            el(
              'span',
              {
                class: `s2-api-chevron${expanded ? ' is-open' : ''}`,
                'aria-hidden': 'true',
                'data-testid': 'api-expand-cue'
              },
              expanded ? '▾' : '▸'
            )
          ]),
          el('p', { class: 's2-api-summary' }, escapeHtml(api.summary || '')),
          el('div', { class: 's2-api-meta' }, [
            el('span', { 'data-testid': 'api-auth' }, authLabel),
            el('div', { class: 's2-wf-chips' }, pills)
          ]),
          expanded
            ? el('div', { class: 's2-api-schemas' }, [
                el('div', {}, [
                  el('p', { class: 's2-kicker' }, 'Request'),
                  el('pre', { class: 's2-code' }, escapeHtml(previewSchema(api.requestSchema)))
                ]),
                el('div', {}, [
                  el('p', { class: 's2-kicker' }, 'Response'),
                  el('pre', { class: 's2-code' }, escapeHtml(previewSchema(api.responseSchema)))
                ])
              ])
            : el('p', { class: 's2-muted s2-api-expand-hint' }, 'Click to expand request/response schemas')
        ]
      );
    })
    .join('');

  return el('section', { class: 's2-api-explorer' }, [
    el('header', { class: 's2-section-header s2-section-header-row' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'API'),
        el('h2', { class: 's2-section-title' }, 'Contract explorer')
      ]),
      el('div', { class: 's2-filters' }, [
        el('label', { class: 's2-filter' }, [
          el('span', { class: 's2-sr-only' }, 'Filter endpoints'),
          el('input', {
            type: 'search',
            class: 's2-input',
            placeholder: 'Filter by path, id, REQ…',
            value: opts.query || '',
            'data-action': 'filter-apis',
            'aria-label': 'Filter endpoints'
          })
        ]),
        el('label', { class: 's2-filter' }, [
          el('span', { class: 's2-sr-only' }, 'Method'),
          el('select', { class: 's2-select', 'data-action': 'filter-api-method', 'aria-label': 'Filter by method' }, methodOptions)
        ])
      ])
    ]),
    el('div', { class: 's2-api-list' }, list || el('p', { class: 's2-empty' }, 'No endpoints match this filter.'))
  ]);
}
