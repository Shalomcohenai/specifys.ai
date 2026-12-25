/**
 * Spec 2.0 API client with demo/offline fallback.
 */

import { createDemoGoToMarket, createDemoSpecV2, DEMO_SPEC_ID, buildHonestPreviewSpec } from './demo-data.js';
import { adaptSpecV2Example } from './example-adapter.js';
import { getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js';
import { getWorkspaceTemplateAsSpec } from './workspace-template-to-spec.js';
import {
  canonicalizeProjectId,
  isUnifiedTemplateId,
  DEFAULT_SPEC_EXAMPLE_ID
} from './handoff-map.js';

const RENDER_API_DEFAULT = 'https://specifys-ai-backend.onrender.com';

/**
 * @param {string|null|undefined} explicit
 * @returns {string}
 */
export function resolveSpecV2BaseUrl(explicit) {
  if (explicit != null && String(explicit).trim() !== '') {
    return String(explicit).replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const fromConfig = window.API_CONFIG?.baseUrl;
    const fromFn =
      typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : null;
    const fromWin = window.API_BASE_URL || window.BACKEND_URL || window.SPECIFYS_BACKEND_URL;
    const resolved = fromConfig || fromFn || fromWin;
    if (resolved) return String(resolved).replace(/\/$/, '');
  }
  return RENDER_API_DEFAULT;
}

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.baseUrl]
 * @param {() => object} [options.demoFactory]
 * @param {boolean} [options.forceDemo]
 * @param {() => Promise<string|null>|string|null} [options.getAuthToken]
 * @param {() => Promise<string|null>|string|null} [options.getToken]
 */
export function createSpecV2Api(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch?.bind(globalThis);
  const baseUrl = resolveSpecV2BaseUrl(options.baseUrl);
  const demoFactory = options.demoFactory || createDemoSpecV2;
  const forceDemo = Boolean(options.forceDemo);
  const getAuthToken = options.getAuthToken || options.getToken || null;

  /** @type {object|null} */
  let cached = null;
  let usedFallback = false;

  async function authHeaders() {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    };
    if (!getAuthToken) return headers;
    try {
      const token = await getAuthToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      /* unauthenticated */
    }
    return headers;
  }

  /**
   * @param {string} path
   * @param {RequestInit & { allowInDemo?: boolean }} [init]
   */
  async function request(path, init = {}) {
    const { allowInDemo = false, ...fetchInit } = init;
    // Most mutations stay offline in forceDemo; read-only Ask AI is allowed
    // so the default Pipeflow demo can hit POST /api/v2/spec/demo/ask-ai.
    if (forceDemo && !allowInDemo) {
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
      ...fetchInit,
      headers: {
        ...(await authHeaders()),
        ...(fetchInit.headers || {})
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
    const canonical = canonicalizeProjectId(specId) || specId;
    const example = getSpecV2Example(canonical) || getSpecV2Example(specId);
    if (example) {
      return adaptSpecV2Example(example);
    }
    const fromWorkspace = getWorkspaceTemplateAsSpec(canonical) || getWorkspaceTemplateAsSpec(specId);
    if (fromWorkspace) {
      return fromWorkspace;
    }
    const spec = cached && cached.id === specId ? { ...cached } : demoFactory();
    // Unknown ids fall back to default demo content but keep a marker for the banner.
    if (specId && !isUnifiedTemplateId(specId) && !getSpecV2Example(specId)) {
      return {
        ...spec,
        id: spec.id || DEFAULT_SPEC_EXAMPLE_ID,
        requestedId: specId,
        notFoundFallback: true
      };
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
    const knownLocal =
      Boolean(getSpecV2Example(specId)) ||
      Boolean(getWorkspaceTemplateAsSpec(canonicalizeProjectId(specId) || specId));
    // Known catalog/template ids always resolve locally in demo/offline — avoid noisy 401s.
    if (forceDemo || knownLocal) {
      const spec = resolveDemoSpec(specId);
      cached = spec;
      usedFallback = !knownLocal || Boolean(spec.notFoundFallback);
      return {
        spec,
        source: 'demo',
        usedFallback: usedFallback,
        notFoundFallback: Boolean(spec.notFoundFallback)
      };
    }
    try {
      const data = await request(`/api/v2/specs/${encodeURIComponent(specId)}`);
      const spec = data?.spec || data?.specV2 || data;
      cached = spec;
      usedFallback = false;
      return { spec, source: 'api', usedFallback: false };
    } catch (err) {
      const spec = resolveDemoSpec(specId);
      cached = spec;
      usedFallback = true;
      return {
        spec,
        source: 'demo',
        usedFallback: true,
        notFoundFallback: Boolean(spec.notFoundFallback),
        errorStatus: err?.status || null
      };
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
      // Honest contextual preview — never silently clone Pipeflow / example CRM screens.
      const idea = String(body.idea || body.title || 'New product idea').trim();
      const title = String(body.title || '').trim() || `Spec 2.0 · ${idea.slice(0, 48)}`;
      const spec = buildHonestPreviewSpec({ idea, title });
      cached = spec;
      return { spec, source: 'demo', preview: true };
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

  /**
   * Sprint 8 — wizard generate (demoMode when unsigned).
   * @param {object} body
   * @returns {Promise<object>}
   */
  async function wizardGenerate(body = {}) {
    const data = await request('/api/v2/spec/wizard-generate', {
      method: 'POST',
      body: JSON.stringify(body || {})
    });
    if (data?.specV2) cached = data.specV2;
    return data;
  }

  /**
   * Sprint 8 — persist Quick-Add on a saved Spec.
   * @param {string} specId
   * @param {object} body
   * @returns {Promise<object>}
   */
  async function quickAdd(specId, body = {}) {
    const data = await request(`/api/v2/spec/${encodeURIComponent(specId)}/quick-add`, {
      method: 'POST',
      body: JSON.stringify(body || {})
    });
    if (data?.specV2) cached = data.specV2;
    return data;
  }

  /**
   * Sprint 8 — read-only Ask AI. Use specId `demo` + body.specV2 for previews.
   * Allowed even when forceDemo is true (default Spec Viewer demo); callers
   * keep a local grounded responder as fallback on network/timeout failure.
   * @param {string} specId
   * @param {{ question: string, specV2?: object }} body
   * @returns {Promise<{answer: string, readOnly: true, mutated: false, source: string, suggestedFollowUps: string[]}>}
   */
  async function askAi(specId, body = {}) {
    return request(`/api/v2/spec/${encodeURIComponent(specId || 'demo')}/ask-ai`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
      allowInDemo: true
    });
  }

  return {
    get baseUrl() {
      return baseUrl;
    },
    getSpec,
    generateSpec,
    regenerateWireframe,
    upgradeLegacySpec,
    generateGoToMarket,
    wizardGenerate,
    quickAdd,
    askAi,
    getCachedSpec,
    didUseFallback,
    seedCache,
    DEMO_SPEC_ID
  };
}

export { DEMO_SPEC_ID };
