/**
 * Legacy Spec upgrade banner — retired for Spec 2.0 forward-looking UI.
 * Founder directive: no backward-compatibility UI for old legacy specs.
 */

/**
 * @param {{legacyAvailable?: boolean, upgraded?: boolean}} [_flags]
 */
export function shouldShowUpgradeBanner(_flags = {}) {
  return false;
}

/**
 * @param {object} [_spec]
 * @param {{busy?: boolean, message?: string|null}} [_opts]
 */
export function renderUpgradeBannerHtml(_spec = {}, _opts = {}) {
  return '';
}
