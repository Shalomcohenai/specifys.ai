import { el, escapeHtml } from './dom.js';

/**
 * @param {object} brief
 */
export function renderBriefHtml(brief = {}) {
  const cards = [
    { key: 'vision', label: 'Vision', value: brief.vision },
    { key: 'targetUsers', label: 'Target Users', value: brief.targetUsers },
    { key: 'coreValue', label: 'Core Value', value: brief.coreValue },
    {
      key: 'constraints',
      label: 'Constraints',
      value: Array.isArray(brief.constraints) ? brief.constraints : []
    },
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
          card.value.map((item) => el('li', {}, escapeHtml(item)))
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
      el('p', { class: 's2-kicker' }, 'Product Brief'),
      el('h2', { class: 's2-section-title' }, 'What we are building')
    ]),
    el('div', { class: 's2-brief-grid' }, cardHtml)
  ]);
}
