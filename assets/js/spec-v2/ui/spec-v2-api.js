/**
 * Spec 2.0 API client with demo/offline fallback.
 */

import { createDemoGoToMarket, createDemoSpecV2, DEMO_SPEC_ID } from './demo-data.js';
import { adaptSpecV2Example } from './example-adapter.js';
import { getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js';

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.baseUrl]
 * @param {() => object} [options.demoFactory]
 * @param {boolean} [options.forceDemo]
 */
export function createSpecV2Api(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch?.bind(globalThis);
  const baseUrl = (options.baseUrl || '').replace(/\/$/, '');
  const demoFactory = options.demoFactory || createDemoSpecV2;
  const forceDemo = Boolean(options.forceDemo);

  /** @type {object|null} */
  let cached = null;
  let usedFallback = false;

  /**
   * @param {string} path
   * @param {RequestInit} [init]
   */
  async function request(path, init = {}) {
    if (forceDemo) {
      const err = new Error('demo mode');
      err.code = 'DEMO';
      throw err;
    }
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

  function resolveDemoSpec(specId = DEMO_SPEC_ID) {
    const example = getSpecV2Example(specId);
    if (example) {
      return adaptSpecV2Example(example);
    }
    const spec = cached && cached.id === specId ? cached : demoFactory();
    if (specId && specId !== DEMO_SPEC_ID && !getSpecV2Example(specId)) {
      spec.id = specId;
    }
    return spec;
  }

  /**
   * Local wireframe regen used when API is offline.
   * @param {object} screen
   */
  function demoRegenerateWireframe(screen) {
    const components = Array.isArray(screen?.wireframe?.components)
      ? screen.wireframe.components.map((c, index) => ({
          ...c,
          label: index === 0 ? `${c.label || c.type || 'Block'} (refreshed)` : c.label
        }))
      : [
          {
            id: `wf-${screen?.id || 'screen'}-header`,
            type: 'header',
            label: `${screen?.name || 'Screen'} header`,
            requirementIds: screen?.requirementIds?.slice(0, 1) || []
          }
        ];

    return {
      layout: screen?.wireframe?.layout || 'stack',
      components,
      states: {
        default: {
          banner: null,
          rows: Math.min(Math.max(components.length, 2), 6),
          cta: components.find((c) => /cta|button/i.test(String(c.type || '')))?.label || 'Continue'
        },
        loading: { banner: `Loading ${screen?.name || 'screen'}…`, rows: 0, cta: null },
        empty: { banner: `Empty state for ${screen?.name || 'screen'}.`, rows: 0, cta: 'Add item' },
        error: { banner: `Could not render ${screen?.name || 'screen'}.`, rows: 0, cta: 'Retry' }
      },
      regeneratedAt: new Date().toISOString()
    };
  }

  /**
   * @param {string} [specId]
   * @returns {Promise<{spec: object, source: 'api'|'demo', usedFallback: boolean}>}
   */
  async function getSpec(specId = DEMO_SPEC_ID) {
    try {
      const data = await request(`/api/v2/specs/${encodeURIComponent(specId)}`);
      const spec = data?.spec || data?.specV2 || data;
      cached = spec;
      usedFallback = false;
      return { spec, source: 'api', usedFallback: false };
    } catch {
      const spec = resolveDemoSpec(specId);
      cached = spec;
      usedFallback = true;
      return { spec, source: 'demo', usedFallback: true };
    }
  }

  /**
   * @param {{ idea?: string, title?: string, brief?: object }} [body]
   * @returns {Promise<{spec: object, source: 'api'|'demo'}>}
   */
  async function generateSpec(body = {}) {
    try {
      const data = await request('/api/v2/specs/generate', {
        method: 'POST',
        body: JSON.stringify(body || {})
      });
      const spec = data?.spec || data?.specV2 || data;
      cached = spec;
      return { spec, source: 'api' };
    } catch {
      const idea = String(body.idea || body.title || 'New product idea').trim();
      const base = demoFactory();
      const example = getSpecV2Example('saas-crm');
      const seed = example ? adaptSpecV2Example(example) : base;
      const spec = {
        ...seed,
        id: `generated-${Date.now().toString(36)}`,
        title: body.title || `Spec 2.0 · ${idea.slice(0, 48)}`,
        brief: {
          ...seed.brief,
          vision: idea,
          coreValue: seed.brief?.coreValue || idea
        },
        upgraded: true,
        legacyAvailable: false,
        goToMarket: null
      };
      cached = spec;
      return { spec, source: 'demo' };
    }
  }

  /**
   * @param {string} specId
   * @param {string} screenId
   * @returns {Promise<{wireframe: object, source: 'api'|'demo'}>}
   */
  async function regenerateWireframe(specId, screenId) {
    try {
      const data = await request(
        `/api/v2/specs/${encodeURIComponent(specId)}/screens/${encodeURIComponent(screenId)}/wireframe`,
        {
          method: 'POST',
          body: JSON.stringify({})
        }
      );
      const wireframe = data?.wireframe || data;
      if (cached?.screens) {
        cached = {
          ...cached,
          screens: cached.screens.map((s) => (s.id === screenId ? { ...s, wireframe } : s))
        };
      }
      return { wireframe, source: 'api' };
    } catch {
      const base = cached || resolveDemoSpec(specId);
      const screen = (base.screens || []).find((s) => s.id === screenId) || base.screens?.[0] || {
        id: screenId,
        name: screenId
      };
      const wireframe = demoRegenerateWireframe(screen);
      if (cached?.screens) {
        cached = {
          ...cached,
          screens: cached.screens.map((s) => (s.id === screenId ? { ...s, wireframe } : s))
        };
      }
      return { wireframe, source: 'demo' };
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
      const spec = data?.spec || data?.specV2 || {
        ...(cached || demoFactory()),
        upgraded: true,
        legacyAvailable: true
      };
      spec.upgraded = true;
      cached = spec;
      return { spec, source: 'api' };
    } catch {
      const base = cached || resolveDemoSpec(specId);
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
    generateSpec,
    regenerateWireframe,
    upgradeLegacySpec,
    generateGoToMarket,
    getCachedSpec,
    didUseFallback,
    seedCache,
    DEMO_SPEC_ID
  };
}

export { DEMO_SPEC_ID };
