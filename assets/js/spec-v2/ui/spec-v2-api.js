/**
 * Spec 2.0 API client with demo/offline fallback.
 */

import { createDemoGoToMarket, createDemoSpecV2, DEMO_SPEC_ID } from './demo-data.js';

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.baseUrl]
 * @param {() => object} [options.demoFactory]
 */
export function createSpecV2Api(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch?.bind(globalThis);
  const baseUrl = (options.baseUrl || '').replace(/\/$/, '');
  const demoFactory = options.demoFactory || createDemoSpecV2;

  /** @type {object|null} */
  let cached = null;
  let usedFallback = false;

  /**
   * @param {string} path
   * @param {RequestInit} [init]
   */
  async function request(path, init = {}) {
    if (!fetchImpl) {
      const err = new Error('fetch unavailable');
      err.code = 'OFFLINE';
      throw err;
    }
    const url = `${baseUrl}${path}`;
    const res = await fetchImpl(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init.headers || {})
      }
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  /**
   * @param {string} [specId]
   * @returns {Promise<{spec: object, source: 'api'|'demo', usedFallback: boolean}>}
   */
  async function getSpec(specId = DEMO_SPEC_ID) {
    try {
      const data = await request(`/api/v2/specs/${encodeURIComponent(specId)}`);
      const spec = data?.spec || data;
      cached = spec;
      usedFallback = false;
      return { spec, source: 'api', usedFallback: false };
    } catch {
      const spec = cached || demoFactory();
      if (specId && specId !== DEMO_SPEC_ID) {
        spec.id = specId;
      }
      // Demo defaults to upgraded; preserve caller intent for legacy banner demos via query later.
      cached = spec;
      usedFallback = true;
      return { spec, source: 'demo', usedFallback: true };
    }
  }

  /**
   * @param {string} specId
   * @returns {Promise<{spec: object, source: 'api'|'demo'}>}
   */
  async function upgradeLegacySpec(specId) {
    try {
      const data = await request(`/api/v2/specs/${encodeURIComponent(specId)}/upgrade`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      const spec = data?.spec || { ...(cached || demoFactory()), upgraded: true, legacyAvailable: true };
      spec.upgraded = true;
      cached = spec;
      return { spec, source: 'api' };
    } catch {
      const base = cached || demoFactory();
      const spec = {
        ...base,
        id: specId || base.id,
        legacyAvailable: true,
        upgraded: true
      };
      cached = spec;
      return { spec, source: 'demo' };
    }
  }

  /**
   * @param {string} specId
   * @returns {Promise<{goToMarket: object, source: 'api'|'demo'}>}
   */
  async function generateGoToMarket(specId) {
    try {
      const data = await request(`/api/v2/specs/${encodeURIComponent(specId)}/gtm`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      const goToMarket = data?.goToMarket || data;
      if (cached) cached.goToMarket = goToMarket;
      return { goToMarket, source: 'api' };
    } catch {
      const goToMarket = createDemoGoToMarket();
      if (cached) cached.goToMarket = goToMarket;
      return { goToMarket, source: 'demo' };
    }
  }

  function getCachedSpec() {
    return cached;
  }

  function didUseFallback() {
    return usedFallback;
  }

  function seedCache(spec) {
    cached = spec;
  }

  return {
    getSpec,
    upgradeLegacySpec,
    generateGoToMarket,
    getCachedSpec,
    didUseFallback,
    seedCache,
    DEMO_SPEC_ID
  };
}

export { DEMO_SPEC_ID };
