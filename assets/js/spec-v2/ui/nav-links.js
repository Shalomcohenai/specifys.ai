/**
 * Cross-navigation helpers between Spec 2.0 and Workspace v2.
 */

import { isKnownSpecExample, templateIdForSpec } from './handoff-map.js?v=20261228c';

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
  if (String(source.get('preview') || '').toLowerCase() === 'wizard') {
    target.set('preview', 'wizard');
  }
  return target;
}

/**
 * Wizard preview handoff — never use ?id=wizard-preview (that triggers a 401).
 * @param {URLSearchParams|string|object} [currentSearch]
 * @returns {string}
 */
export function buildWizardPreviewWorkspaceUrl(currentSearch) {
  const source = asSearchParams(currentSearch);
  const params = new URLSearchParams();
  params.set('preview', 'wizard');
  if (source.get('e2e') === '1') params.set('e2e', '1');
  const qs = params.toString();
  return `/pages/workspace.html?${qs}`;
}

/**
 * Ensure demo mode for catalog examples so Workspace never fires unauthenticated 401s.
 * Live saved Specs (non-catalog ids without demo/e2e flags) must NEVER get demo=1.
 * @param {URLSearchParams} params
 * @param {string|null|undefined} specId
 * @param {URLSearchParams} source
 * @param {{ live?: boolean }} [opts]
 */
function ensureDemoHandoff(params, specId, source, opts = {}) {
  if (opts.live) {
    // Persisted account Spec — hand off with the real id only.
    return params;
  }
  preserveDemoFlags(params, source);
  if (params.get('e2e') !== '1' && (isDemoMode(source) || isKnownSpecExample(specId))) {
    params.set('demo', '1');
  }
  // Preserve exact project identity — do not remap Spec examples onto unrelated templates.
  const templateId = templateIdForSpec(specId);
  if (templateId && String(templateId) === String(specId) && !params.get('template')) {
    params.set('template', templateId);
  }
  return params;
}

/**
 * @param {string} [specId]
 * @param {URLSearchParams|string|object} [currentSearch]
 * @param {{ live?: boolean }} [opts]
 * @returns {string}
 */
export function buildWorkspaceUrl(specId, currentSearch, opts = {}) {
  const source = asSearchParams(currentSearch);
  const params = new URLSearchParams();
  if (specId) params.set('id', String(specId));
  ensureDemoHandoff(params, specId, source, opts);
  const qs = params.toString();
  return qs ? `/pages/workspace.html?${qs}` : '/pages/workspace.html';
}

/**
 * @param {string} [specId]
 * @param {URLSearchParams|string|object} [currentSearch]
 * @returns {string}
 */
export function buildSpecV2Url(specId, currentSearch) {
  const source = asSearchParams(currentSearch);
  const params = new URLSearchParams();
  if (specId) params.set('id', String(specId));
  ensureDemoHandoff(params, specId, source);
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
