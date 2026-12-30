import { el, escapeHtml } from './dom.js?v=20261228c';

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function hasBriefContent(value) {
  if (Array.isArray(value)) return value.some((item) => String(item ?? '').trim());
  return Boolean(String(value ?? '').trim());
}

/**
 * Readable list for Target Users: arrays or comma-joined strings without spaces.
 * @param {unknown} value
 * @returns {string}
 */
export function formatTargetUsers(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .join(', ');
  }
  const raw = String(value ?? '').trim();
  if (!raw.includes(',')) return raw;
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

/**
 * Account / settings chrome must never become a Core Goal.
 * @param {string} title
 */
function isSupportGoalTitle(title) {
  const t = String(title || '').trim();
  if (!t) return true;
  return (
    /\b(account|profile|settings|preferences?)\b/i.test(t) || /^reminder preferences$/i.test(t)
  );
}

/**
 * Prefer authored coreGoals (chosen features — keep every one).
 * When empty or when stored goals are only screen/account chrome (legacy
 * fallback), use final requirement titles the visitor sees.
 * @param {object} brief
 * @param {object[]} [requirements]
 * @param {object[]} [screens]
 * @returns {string[]}
 */
export function resolveCoreGoals(brief = {}, requirements = [], screens = []) {
  const listed = Array.isArray(brief?.coreGoals)
    ? brief.coreGoals.map((g) => String(g ?? '').trim()).filter(Boolean)
    : [];
  const screenNames = new Set(
    (Array.isArray(screens) ? screens : [])
      .map((s) => String(s?.name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const listedAreScreenChrome =
    listed.length > 0 &&
    listed.every((g) => screenNames.has(g.toLowerCase()) || isSupportGoalTitle(g));

  if (listed.length && !listedAreScreenChrome) return listed;

  const titles = (Array.isArray(requirements) ? requirements : [])
    .map((req) => String(req?.title || '').trim())
    .filter((title) => title && !isSupportGoalTitle(title));
  const nonScreen = titles.filter((title) => !screenNames.has(title.toLowerCase()));
  return (nonScreen.length ? nonScreen : titles).slice(0, 5);
}

/**
 * @param {object} brief
 * @param {{ canEdit?: boolean, requirements?: object[], screens?: object[] }} [opts]
 */
export function renderBriefHtml(brief = {}, opts = {}) {
  const canEdit = Boolean(opts.canEdit);
  const problem = brief.problem || brief.vision || '';
  const coreGoals = resolveCoreGoals(brief, opts.requirements, opts.screens);
  const nonGoals = Array.isArray(brief.nonGoals)
    ? brief.nonGoals
    : Array.isArray(brief.constraints)
      ? brief.constraints
      : [];
  const successMetrics = Array.isArray(brief.successMetrics) ? brief.successMetrics : [];

  const cards = [
    { key: 'problem', label: 'Problem', value: problem },
    { key: 'targetUsers', label: 'Target Users', value: brief.targetUsers, format: 'people' },
    {
      key: 'coreValue',
      label: 'Core Value',
      value: brief.coreValue || brief.valueProposition || ''
    },
    { key: 'coreGoals', label: 'Core Goals', value: coreGoals },
    { key: 'nonGoals', label: 'Non-Goals / Out of Scope', value: nonGoals },
    { key: 'successMetrics', label: 'Success Metrics', value: successMetrics }
  ];

  const cardHtml = cards
    .map((card) => {
      const filled = hasBriefContent(card.value);
      if (!filled && !canEdit) return '';
      if (!filled && canEdit) {
        return el(
          'article',
          { class: 's2-brief-card s2-brief-card--empty', 'data-brief-key': card.key },
          [
            el('h3', { class: 's2-brief-label' }, escapeHtml(card.label)),
            el('p', { class: 's2-brief-empty-hint' }, 'Nothing listed yet.'),
            el(
              'button',
              {
                type: 'button',
                class: 's2-btn s2-btn-ghost s2-brief-add',
                'data-action': 'open-add-feature',
                'data-testid': `brief-add-${card.key}`
              },
              'Add'
            )
          ]
        );
      }

      let body;
      if (card.format === 'people') {
        body = el(
          'p',
          { class: 's2-brief-text' },
          escapeHtml(formatTargetUsers(card.value))
        );
      } else if (Array.isArray(card.value)) {
        const items = card.value.map((item) => String(item ?? '').trim()).filter(Boolean);
        body = el(
          'ul',
          { class: 's2-brief-list' },
          items.map((item) => el('li', {}, escapeHtml(item)))
        );
      } else {
        body = el('p', { class: 's2-brief-text' }, escapeHtml(String(card.value).trim()));
      }
      return el(
        'article',
        { class: 's2-brief-card', 'data-brief-key': card.key },
        [el('h3', { class: 's2-brief-label' }, escapeHtml(card.label)), body]
      );
    })
    .filter(Boolean)
    .join('');

  return el('section', { class: 's2-brief', 'aria-label': 'Product Brief' }, [
    el('header', { class: 's2-brief-header' }, [
      el('p', { class: 's2-kicker' }, 'Overview & Goals'),
      el('h2', { class: 's2-section-title' }, 'What we are building')
    ]),
    el('div', { class: 's2-brief-grid' }, cardHtml || el('p', { class: 's2-muted' }, 'No overview yet'))
  ]);
}
