/**
 * Cross-navigation helpers between Spec 2.0 and Workspace v2.
 */

/**
 * @param {URLSearchParams|string|object|null|undefined} search
 * @returns {URLSearchParams}
 */
export function asSearchParams(search) {
  if (search instanceof URLSearchParams) return new URLSearchParams(search.toString());
  if (typeof search === 'string') return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (search && typeof search === 'object') {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
      if (value == null || value === false) continue;
      params.set(key, String(value));
    }
    return params;
  }
  try {
    return new URLSearchParams(globalThis.location?.search || '');
  } catch {
    return new URLSearchParams();
  }
}

/**
 * Preserve demo/e2e mode flags when hopping between Spec 2.0 and Workspace.
 * @param {URLSearchParams} target
 * @param {URLSearchParams} source
 */
export function preserveDemoFlags(target, source) {
  if (source.get('e2e') === '1') target.set('e2e', '1');
  if (source.get('demo') === '1') target.set('demo', '1');
  return target;
}

/**
 * @param {string} [specId]
 * @param {URLSearchParams|string|object} [currentSearch]
 * @returns {string}
 */
export function buildWorkspaceUrl(specId, currentSearch) {
  const params = new URLSearchParams();
  if (specId) params.set('id', String(specId));
  preserveDemoFlags(params, asSearchParams(currentSearch));
  const qs = params.toString();
  return qs ? `/pages/workspace.html?${qs}` : '/pages/workspace.html';
}

/**
 * @param {string} [specId]
 * @param {URLSearchParams|string|object} [currentSearch]
 * @returns {string}
 */
export function buildSpecV2Url(specId, currentSearch) {
  const params = new URLSearchParams();
  if (specId) params.set('id', String(specId));
  preserveDemoFlags(params, asSearchParams(currentSearch));
  const qs = params.toString();
  return qs ? `/pages/spec-v2.html?${qs}` : '/pages/spec-v2.html';
}

/**
 * True when the page is running in demo / Playwright mode.
 * @param {URLSearchParams|string|object} [search]
 */
export function isDemoMode(search) {
  const params = asSearchParams(search);
  return params.get('e2e') === '1' || params.get('demo') === '1' || params.get('example') === '1';
}
