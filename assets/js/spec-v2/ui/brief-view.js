import { el, escapeHtml } from './dom.js?v=20261228b';

/**
 * @param {object} brief
 */
export function renderBriefHtml(brief = {}) {
  const problem = brief.problem || brief.vision || '';
  const coreGoals = Array.isArray(brief.coreGoals) ? brief.coreGoals : [];
  const nonGoals = Array.isArray(brief.nonGoals)
    ? brief.nonGoals
    : Array.isArray(brief.constraints)
      ? brief.constraints
      : [];

  const cards = [
    { key: 'problem', label: 'Problem', value: problem },
    { key: 'targetUsers', label: 'Target Users', value: brief.targetUsers },
    {
      key: 'coreValue',
      label: 'Core Value',
      value: brief.coreValue || brief.valueProposition || ''
    },
    { key: 'coreGoals', label: 'Core Goals', value: coreGoals },
    { key: 'nonGoals', label: 'Non-Goals / Out of Scope', value: nonGoals },
    {
      key: 'successMetrics',
      label: 'Success Metrics',
      value: Array.isArray(brief.successMetrics) ? brief.successMetrics : []
    }
  ];

  const cardHtml = cards
    .map((card) => {
      let body;
      if (Array.isArray(card.value)) {
        body = el(
          'ul',
          { class: 's2-brief-list' },
          card.value.length
            ? card.value.map((item) => el('li', {}, escapeHtml(item)))
            : [el('li', { class: 's2-muted' }, '—')]
        );
      } else {
        body = el('p', { class: 's2-brief-text' }, escapeHtml(card.value || '—'));
      }
      return el(
        'article',
        { class: 's2-brief-card', 'data-brief-key': card.key },
        [el('h3', { class: 's2-brief-label' }, escapeHtml(card.label)), body]
      );
    })
    .join('');

  return el('section', { class: 's2-brief', 'aria-label': 'Product Brief' }, [
    el('header', { class: 's2-brief-header' }, [
      el('p', { class: 's2-kicker' }, 'Overview & Goals'),
      el('h2', { class: 's2-section-title' }, 'What we are building')
    ]),
    el('div', { class: 's2-brief-grid' }, cardHtml)
  ]);
}
