/**
 * Cloud Workspace v2 API client with graceful offline / demo fallbacks.
 */

import { API_BASE_DEFAULT, paths, STORAGE_PREFIX } from './constants.js';
import { createDemoWorkspace, createEmptyWorkspace } from './demo-data.js';
import { createDemoToken, normalizeTokenList } from './connect-ide.js';

function resolveBaseUrl(explicit) {
  if (explicit) return String(explicit).replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const fromFn =
      typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : null;
    const fromWin = window.API_BASE_URL || window.BACKEND_URL || window.SPECIFYS_BACKEND_URL;
    if (fromFn || fromWin) return String(fromFn || fromWin).replace(/\/$/, '');
  }
  return API_BASE_DEFAULT;
}

function isFallbackStatus(status) {
  return status === 401 || status === 403 || status === 404 || status === 501 || status === 503;
}

/**
 * @param {object} [options]
 */
export function createApiClient(options = {}) {
  const state = {
    baseUrl: resolveBaseUrl(options.baseUrl),
    getToken: options.getToken || null,
    forceDemo: Boolean(options.forceDemo),
    fetchImpl: options.fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
    storage: options.storage || (typeof localStorage !== 'undefined' ? localStorage : null),
    demoTokens: []
  };

  function storageKey(specId) {
    return `${STORAGE_PREFIX}${specId}`;
  }

  function readLocal(specId) {
    if (!state.storage) return null;
    try {
      const raw = state.storage.getItem(storageKey(specId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeLocal(specId, workspace) {
    if (!state.storage) return;
    try {
      state.storage.setItem(storageKey(specId), JSON.stringify(workspace));
    } catch {
      /* ignore quota */
    }
  }

  async function authHeaders() {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (state.getToken) {
      try {
        const token = await state.getToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* unauthenticated → demo path */
      }
    }
    return headers;
  }

  /**
   * @param {string} path
   * @param {RequestInit} [init]
   */
  async function request(path, init = {}) {
    if (state.forceDemo || !state.fetchImpl) {
      return { ok: false, status: 0, data: null, fallback: true, reason: 'demo' };
    }
    const headers = { ...(await authHeaders()), ...(init.headers || {}) };
    try {
      const res = await state.fetchImpl(`${state.baseUrl}${path}`, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          data,
          fallback: isFallbackStatus(res.status) || !headers.Authorization,
          reason: data?.error?.message || data?.message || `HTTP ${res.status}`
        };
      }
      return { ok: true, status: res.status, data, fallback: false };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        fallback: true,
        reason: err?.message || 'network-error'
      };
    }
  }

  async function getWorkspace(specId) {
    const id = specId || 'demo-relaydesk';
    const local = readLocal(id);
    const result = await request(paths.workspace(id), { method: 'GET' });
    if (result.ok && result.data) {
      const workspace = result.data.workspace || result.data;
      writeLocal(id, workspace);
      return { workspace, source: 'api', fallback: false };
    }
    if (local) {
      return { workspace: local, source: 'local', fallback: true, reason: result.reason };
    }
    const workspace = createDemoWorkspace(id);
    writeLocal(id, workspace);
    return { workspace, source: 'demo', fallback: true, reason: result.reason || 'demo' };
  }

  async function putWorkspace(specId, workspace) {
    const id = specId || workspace?.id;
    writeLocal(id, workspace);
    const result = await request(paths.workspace(id), {
      method: 'PUT',
      body: JSON.stringify({ workspace })
    });
    if (result.ok) {
      const saved = result.data?.workspace || workspace;
      writeLocal(id, saved);
      return { workspace: saved, source: 'api', fallback: false };
    }
    return {
      workspace,
      source: 'local',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function listTokens() {
    const result = await request(paths.tokens(), { method: 'GET' });
    if (result.ok) {
      return { tokens: normalizeTokenList(result.data), source: 'api', fallback: false };
    }
    return {
      tokens: state.demoTokens.slice(),
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function createToken(input = {}) {
    const result = await request(paths.tokens(), {
      method: 'POST',
      body: JSON.stringify({
        name: input.name || 'Workspace scoped token',
        scopes: input.scopes || ['workspace:read', 'workspace:write', 'mcp']
      })
    });
    if (result.ok) {
      const token = result.data?.token || result.data;
      return { token, source: 'api', fallback: false };
    }
    const token = createDemoToken(input);
    state.demoTokens = [token, ...state.demoTokens];
    return { token, source: 'demo', fallback: true, reason: result.reason || 'demo' };
  }

  async function deleteToken(tokenId) {
    const result = await request(paths.token(tokenId), { method: 'DELETE' });
    if (result.ok) {
      return { deleted: true, source: 'api', fallback: false };
    }
    state.demoTokens = state.demoTokens.filter((t) => t.id !== tokenId);
    return {
      deleted: true,
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function impactPreview(specId, body) {
    const result = await request(paths.impactPreview(specId), {
      method: 'POST',
      body: JSON.stringify(body || {})
    });
    if (result.ok) {
      return { preview: result.data?.preview || result.data, source: 'api', fallback: false };
    }
    const target = body?.targetId || body?.requirementId || 'target';
    return {
      preview: {
        summary: `Local fallback impact preview for ${target}.`,
        impacts: [
          {
            artifact: 'requirement',
            id: target,
            changeType: 'modify',
            detail: 'Linked tasks may need re-verification after this change.'
          }
        ],
        riskLevel: 'medium',
        suggestedFollowUps: ['Review Spec-Drift Alerts', 'Update linked Dev Tasks']
      },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function refineSection(specId, body) {
    const result = await request(paths.refineSection(specId), {
      method: 'POST',
      body: JSON.stringify(body || {})
    });
    if (result.ok) {
      return { result: result.data, source: 'api', fallback: false };
    }
    const current = body?.current || {};
    const instruction = body?.instruction || '';
    return {
      result: {
        success: true,
        applied: false,
        fallback: true,
        refined: {
          ...current,
          description: [current.description, instruction && `Refined: ${instruction}`]
            .filter(Boolean)
            .join('\n\n'),
          title: current.title
        },
        summary: 'Local AI refine fallback (API unavailable).'
      },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function sendChatMessage(payload) {
    const result = await request(paths.chatMessage(), {
      method: 'POST',
      body: JSON.stringify(payload || {})
    });
    if (result.ok) {
      return { result: result.data, source: 'api', fallback: false };
    }
    const message = payload?.message || '';
    return {
      result: {
        success: true,
        response: `Demo assistant: I received “${message.slice(0, 120)}”. Suggested applying a requirement tweak.`,
        suggestedActions: [
          {
            id: 'demo_action_1',
            type: 'add_requirement',
            title: 'Add REQ for empty states',
            summary: 'Capture empty-state UX as an explicit requirement.',
            payload: {
              title: 'Empty states for inbox lists',
              description: 'Show helpful empty states when no threads match filters.',
              status: 'Draft'
            }
          }
        ],
        threadId: payload?.threadId || 'demo-thread'
      },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function applyChatAction(specId, action) {
    const result = await request(paths.applyChatAction(specId), {
      method: 'POST',
      body: JSON.stringify({ action })
    });
    if (result.ok) {
      return { result: result.data, source: 'api', fallback: false };
    }
    return {
      result: { success: true, applied: true, fallback: true, action },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function enableShare(specId) {
    const result = await request(paths.share(specId), { method: 'POST', body: '{}' });
    if (result.ok) {
      return { share: result.data, source: 'api', fallback: false };
    }
    const token = `demo_share_${specId}`;
    return {
      share: {
        success: true,
        token,
        url: `https://www.specifys-ai.com/pages/shared-spec.html?share=${token}`,
        share: { token, enabled: true, url: `https://www.specifys-ai.com/pages/shared-spec.html?share=${token}` }
      },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  async function revokeShare(specId) {
    const result = await request(paths.share(specId), { method: 'DELETE' });
    if (result.ok) {
      return { result: result.data, source: 'api', fallback: false };
    }
    return {
      result: { success: true, revoked: true, fallback: true },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  return {
    get baseUrl() {
      return state.baseUrl;
    },
    setForceDemo(value) {
      state.forceDemo = Boolean(value);
    },
    getWorkspace,
    putWorkspace,
    listTokens,
    createToken,
    deleteToken,
    impactPreview,
    refineSection,
    sendChatMessage,
    applyChatAction,
    enableShare,
    revokeShare,
    readLocal,
    writeLocal,
    createEmptyWorkspace,
    createDemoWorkspace,
    paths
  };
}

export { paths, STORAGE_PREFIX };
