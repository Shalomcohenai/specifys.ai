/**
 * Shared Specifys.AI brand lockup (SVG mark + wordmark) for app toolbars.
 * Always links to `/`.
 */

export const BRAND_HOME_ARIA = 'Specifys.AI — Back to Home';

export const BRAND_MARK_SVG = `
  <svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="8" fill="#0F7A6C"/>
    <rect x="7" y="8" width="18" height="3.5" rx="1.5" fill="#FFFFFF"/>
    <rect x="7" y="14.25" width="14" height="3.5" rx="1.5" fill="#ECFDF5"/>
    <rect x="7" y="20.5" width="10" height="3.5" rx="1.5" fill="#D1FAE5"/>
  </svg>
`.trim();

/**
 * @param {{ className?: string, testId?: string, href?: string }} [opts]
 * @returns {string}
 */
export function brandLockupHtml(opts = {}) {
  const className = opts.className ? `brand-lockup ${opts.className}` : 'brand-lockup';
  const testId = opts.testId || 'brand-lockup';
  const href = opts.href || '/';
  return `<a href="${href}" class="${className}" aria-label="${BRAND_HOME_ARIA}" data-testid="${testId}">${BRAND_MARK_SVG}<span class="brand-wordmark">Specifys<span class="brand-ai">.AI</span></span></a>`;
}

/**
 * Explicit Home control for app toolbars (pairs with the brand lockup).
 * @param {{ className?: string, testId?: string, href?: string, label?: string }} [opts]
 * @returns {string}
 */
export function homeNavLinkHtml(opts = {}) {
  const className = opts.className ? `app-home-link ${opts.className}` : 'app-home-link';
  const testId = opts.testId || 'app-home-link';
  const href = opts.href || '/';
  const label = opts.label || '← Home';
  return `<a href="${href}" class="${className}" data-testid="${testId}" aria-label="Back to Home">${label}</a>`;
}
