/**
 * Cloud Workspace v2 API client with graceful offline / demo fallbacks.
 */

import { API_BASE_DEFAULT, paths, STORAGE_PREFIX } from './constants.js?v=20261228a';
import { createDemoWorkspace, createEmptyWorkspace } from './demo-data.js?v=20261228a';
import { createDemoToken, normalizeTokenList } from './connect-ide.js?v=20261228a';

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
    getToken: options.getAuthToken || options.getToken || null,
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

  /**
   * @param {boolean} [forceRefresh]
   */
  async function authHeaders(forceRefresh = false) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (state.getToken) {
      try {
        const token = await state.getToken(forceRefresh);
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
   * @param {{ retried?: boolean }} [meta]
   */
  async function request(path, init = {}, meta = {}) {
    if (state.forceDemo || !state.fetchImpl) {
      return { ok: false, status: 0, data: null, fallback: true, reason: 'demo' };
    }
    const retried = Boolean(meta.retried);
    const headers = { ...(await authHeaders(retried)), ...(init.headers || {}) };
    try {
      const res = await state.fetchImpl(`${state.baseUrl}${path}`, { ...init, headers });
      if (res.status === 401 && !retried && state.getToken && headers.Authorization) {
        try {
          const refreshed = await state.getToken(true);
          if (refreshed) {
            return request(path, init, { retried: true });
          }
        } catch {
          /* fall through */
        }
      }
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
    const id = specId || 'template-saas-mvp';
    const local = readLocal(id);
    const result = await request(paths.workspace(id), { method: 'GET' });
    if (result.ok && result.data) {
      let workspace = result.data.workspace || result.data;
      const title =
        workspace?.title ||
        result.data.title ||
        result.data.specTitle ||
        null;
      if (title && !workspace.title) {
        workspace = { ...workspace, title: String(title).slice(0, 500) };
      }
      writeLocal(id, workspace);
      return { workspace, title: workspace.title || title || null, source: 'api', fallback: false };
    }
    if (local && !state.forceDemo) {
      return { workspace: local, source: 'local', fallback: true, reason: result.reason };
    }
    // Demo / known examples: always prefer clean template mapping over stale RelayDesk local cache.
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

  /**
   * @param {string} specId
   * @param {object} [body]
   */
  async function driftScan(specId, body = {}) {
    const result = await request(paths.driftScan(specId), {
      method: 'POST',
      body: JSON.stringify(body || {})
    });
    if (result.ok) {
      return {
        alerts: result.data?.alerts || result.data?.driftAlerts || [],
        summary: result.data?.summary || null,
        source: 'api',
        fallback: false
      };
    }

    const local = readLocal(specId) || createDemoWorkspace(specId);
    const reqs = Array.isArray(local.requirements) ? local.requirements : [];
    const alerts = reqs.slice(0, 2).map((req, index) => ({
      id: `DRIFT-DEMO-${String(index + 1).padStart(3, '0')}`,
      requirementId: req.id,
      title: `AI scan: review ${req.id}`,
      reason:
        index === 0
          ? `Heuristic drift scan flagged ${req.id} for acceptance-criteria vs implementation mismatch.`
          : `Heuristic drift scan suggests re-checking linked tasks for ${req.id}.`,
      source: 'ai-drift-scan',
      severity: index === 0 ? 'high' : 'medium',
      suggestedFix: `Re-open ${req.id} and recompile the next agent prompt.`
    }));

    return {
      alerts,
      summary: {
        scannedRequirements: reqs.length,
        alertCount: alerts.length,
        mode: 'demo-fallback'
      },
      source: 'demo',
      fallback: true,
      reason: result.reason || 'demo'
    };
  }

  /**
   * @param {string} specId
   * @param {string} taskId
   * @param {{ ide?: string, workspace?: object }} [body]
   */
  async function compilePrompt(specId, taskId, body = {}) {
    const ide = body.ide || 'cursor';
    const result = await request(paths.compilePrompt(specId, taskId), {
      method: 'POST',
      body: JSON.stringify({ ide, ...(body || {}) })
    });
    if (result.ok) {
      return {
        executionBrief: result.data?.executionBrief || result.data?.prompt || result.data,
        rulesFile: result.data?.rulesFile || null,
        meta: result.data?.meta || { ide },
        source: 'api',
        fallback: false
      };
    }

    const local = body.workspace || readLocal(specId) || createDemoWorkspace(specId);
    const task =
      (local.tasks || []).find((t) => t.id === taskId) ||
      { id: taskId, title: taskId, description: '', requirementIds: [] };
    const reqLines = (task.requirementIds || task.reqIds || [])
      .map((id) => {
        const req = (local.requirements || []).find((r) => r.id === id);
        return req ? `- ${req.id}: ${req.title}` : `- ${id}`;
      })
      .join('\n');

    const executionBrief = [
      `# Agent execution brief (${ide})`,
      '',
      `Task: ${task.id} — ${task.title || ''}`,
      '',
      task.description || '',
      '',
      '## Linked requirements',
      reqLines || '- None linked',
      '',
      '## Instructions',
      task.agentPrompt ||
        'Implement the task against the living workspace. Keep REQ IDs intact, update status when done, and propose requirement changes via IDE sync.',
      '',
      `Compiled locally because /api/v2/workspace/${specId}/tasks/${taskId}/compile-prompt was unavailable.`
    ].join('\n');

    const rulesFile =
      ide === 'cursor'
        ? {
            path: '.cursor/rules/specifys.mdc',
            content: [
              '---',
              `description: Specifys rules for ${local.title || specId}`,
              'globs:',
              'alwaysApply: true',
              '---',
              '',
              `# ${local.title || 'Spec'}`,
              '',
              executionBrief,
              ''
            ].join('\n')
          }
        : null;

    const estimatedTokens = Math.max(1, Math.round(executionBrief.length / 4));

    return {
      executionBrief,
      rulesFile,
      meta: { ide, mode: 'demo-fallback', estimatedTokens },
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
    driftScan,
    compilePrompt,
    readLocal,
    writeLocal,
    createEmptyWorkspace,
    createDemoWorkspace,
    paths
  };
}

export { paths, STORAGE_PREFIX };
