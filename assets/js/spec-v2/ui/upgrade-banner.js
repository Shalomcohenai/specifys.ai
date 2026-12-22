import { el, escapeHtml } from './dom.js';

/**
 * @param {{legacyAvailable?: boolean, upgraded?: boolean}} flags
 */
export function shouldShowUpgradeBanner(flags = {}) {
  return Boolean(flags.legacyAvailable) && flags.upgraded === false;
}

/**
 * @param {object} spec
 * @param {{busy?: boolean, message?: string|null}} [opts]
 */
export function renderUpgradeBannerHtml(spec = {}, opts = {}) {
  if (!shouldShowUpgradeBanner(spec)) {
    return '';
  }

  return el(
    'div',
    {
      class: 's2-upgrade-banner',
      role: 'region',
      'aria-label': 'Legacy spec upgrade'
    },
    [
      el('div', { class: 's2-upgrade-copy' }, [
        el('p', { class: 's2-kicker' }, 'Legacy spec detected'),
        el('h2', {}, 'Upgrade Legacy Spec to Spec 2.0 (1 Click)'),
        el(
          'p',
          {},
          'Non-destructive upgrade keeps your original sections while unlocking the visual Brief, Screen Map, Wireframes, and Control Plane links.'
        ),
        opts.message ? el('p', { class: 's2-upgrade-msg' }, escapeHtml(opts.message)) : ''
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-primary',
          'data-action': 'upgrade-legacy',
          disabled: opts.busy ? true : undefined
        },
        opts.busy ? 'Upgrading…' : 'Upgrade Legacy Spec to Spec 2.0 (1 Click)'
      )
    ]
  );
}
