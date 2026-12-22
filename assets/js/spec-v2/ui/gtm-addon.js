import { el, escapeHtml } from './dom.js';

/**
 * @param {object|null|undefined} goToMarket
 * @param {{busy?: boolean, source?: string|null}} [opts]
 */
export function renderGtmAddonHtml(goToMarket = null, opts = {}) {
  if (!goToMarket) {
    return el('section', { class: 's2-gtm s2-gtm-empty' }, [
      el('article', { class: 's2-gtm-card' }, [
        el('p', { class: 's2-kicker' }, 'Optional add-on'),
        el('h2', { class: 's2-section-title' }, 'Go-To-Market'),
        el(
          'p',
          { class: 's2-section-sub' },
          'Market Research & GEO/SEO stay out of the default Spec 2.0 view. Generate them on demand.'
        ),
        el(
          'button',
          {
            type: 'button',
            class: 's2-btn s2-btn-primary',
            'data-action': 'generate-gtm',
            disabled: opts.busy ? true : undefined
          },
          opts.busy ? 'Generating…' : 'Generate Go-To-Market Add-On'
        )
      ])
    ]);
  }

  const icp = goToMarket.icp && typeof goToMarket.icp === 'object' ? goToMarket.icp : null;
  const icpCard = icp
    ? el('article', { class: 's2-gtm-icp', 'data-testid': 'gtm-icp' }, [
        el('h3', {}, 'Ideal Customer Profile'),
        icp.title ? el('p', { class: 's2-gtm-icp-title' }, escapeHtml(icp.title)) : '',
        icp.buyerPersona
          ? el('p', {}, [
              el('span', { class: 's2-kicker' }, 'Buyer persona'),
              el('span', {}, ` ${escapeHtml(icp.buyerPersona)}`)
            ])
          : '',
        Array.isArray(icp.firmographics) && icp.firmographics.length
          ? el('div', {}, [
              el('p', { class: 's2-kicker' }, 'Firmographics'),
              el(
                'ul',
                {},
                icp.firmographics.map((f) => el('li', {}, escapeHtml(f)))
              )
            ])
          : ''
      ])
    : '';

  const channels = (goToMarket.channels || []).map((c) => el('li', {}, escapeHtml(c))).join('');
  const queries = (goToMarket.geoSeo?.primaryQueries || []).map((q) => el('li', {}, escapeHtml(q))).join('');
  const pillars = (goToMarket.geoSeo?.contentPillars || []).map((p) => el('li', {}, escapeHtml(p))).join('');
  const plan = (goToMarket.launchPlan || [])
    .map((phase) =>
      el('article', { class: 's2-gtm-phase' }, [
        el('h3', {}, escapeHtml(phase.phase || 'Phase')),
        el('p', {}, `Goals: ${escapeHtml((phase.goals || []).join('; '))}`),
        el('p', {}, `Tactics: ${escapeHtml((phase.tactics || []).join('; '))}`)
      ])
    )
    .join('');

  return el('section', { class: 's2-gtm' }, [
    el('header', { class: 's2-section-header s2-section-header-row' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'GTM Add-On'),
        el('h2', { class: 's2-section-title' }, 'Go-To-Market'),
        opts.source
          ? el('p', { class: 's2-muted' }, `Source: ${escapeHtml(opts.source)}`)
          : ''
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-ghost',
          'data-action': 'generate-gtm',
          disabled: opts.busy ? true : undefined
        },
        opts.busy ? 'Refreshing…' : 'Refresh Add-On'
      )
    ]),
    el('p', { class: 's2-gtm-positioning' }, escapeHtml(goToMarket.positioning || '')),
    icpCard,
    el('div', { class: 's2-gtm-grid' }, [
      el('article', {}, [el('h3', {}, 'Channels'), el('ul', {}, channels)]),
      el('article', {}, [el('h3', {}, 'GEO / SEO queries'), el('ul', {}, queries)]),
      el('article', {}, [el('h3', {}, 'Messaging / Content pillars'), el('ul', {}, pillars)])
    ]),
    el('div', { class: 's2-gtm-plan' }, plan)
  ]);
}

/**
 * Whether GTM should stay collapsed by default.
 * @param {object|null|undefined} goToMarket
 */
export function isGtmOptionalHidden(goToMarket) {
  return goToMarket == null;
}
