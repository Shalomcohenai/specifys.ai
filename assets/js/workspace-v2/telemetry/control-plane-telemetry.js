/**
 * Sprint 3 Wave 1 — AI Development Control Plane telemetry.
 *
 * Standalone, fire-and-forget dual-write module:
 *   1) Firestore analytics_events via POST /api/analytics/event (keepalive)
 *   2) GA4 via gtag('event', ...) / window.analytics.event
 *
 * Compatible with Vite ESM browser bundles and Node unit tests.
 * Optional global: globalThis.SpecifysControlPlaneTelemetry
 *
 * Telemetry NEVER throws or blocks UX — all errors are swallowed.
 */

const ANON_STORAGE_KEY = 'specifys_analytics_anon_id';

/** @type {readonly string[]} */
export const CONTROL_PLANE_EVENTS = Object.freeze([
  'workspace_v2_opened',
  'ide_connect_opened',
  'cursor_deeplink_clicked',
  'claude_mcp_command_copied',
  'codex_config_copied',
  'ide_token_created',
  'mcp_tool_called_from_ide',
  'task_synced_from_ide',
  'requirement_proposal_reviewed',
  'spec_drift_detected',
  'github_action_copied',
  'next_agent_task_launched'
]);

const EVENT_SET = new Set(CONTROL_PLANE_EVENTS);

/** Safe metadata keys retained after sanitization (plus validated extras). */
const SAFE_KEYS = new Set([
  'ide',
  'project_id',
  'template_id',
  'tool_name',
  'decision',
  'drift_severity',
  'task_id',
  'req_id',
  'anon_id',
  'uid',
  'source',
  'status',
  'assignee_type',
  'task_count',
  'page_path',
  'page_name'
]);

/** Key substrings that indicate secrets / tokens and must be stripped. */
const SECRET_KEY_RE =
  /(ide_token|access_token|refresh_token|api[_-]?key|auth(orization)?|password|secret|bearer|credential|private[_-]?key|mcp[_-]?key|session[_-]?token)/i;

/**
 * @typedef {object} ControlPlaneTelemetryDeps
 * @property {typeof fetch} [fetch]
 * @property {string} [apiBaseUrl]
 * @property {(name: string, props: object) => void} [gtag]
 * @property {{ getItem?: Function, setItem?: Function }} [storage]
 * @property {() => string|null|undefined} [getUid]
 * @property {() => string} [getAnonId]
 */

/** @type {ControlPlaneTelemetryDeps} */
let deps = {};

/**
 * Inject test / host transport overrides. Safe to call repeatedly.
 * @param {ControlPlaneTelemetryDeps} next
 */
export function configureControlPlaneTelemetry(next = {}) {
  deps = next && typeof next === 'object' ? { ...deps, ...next } : deps;
  return api;
}

/**
 * Reset injectable deps (primarily for unit tests).
 */
export function resetControlPlaneTelemetry() {
  deps = {};
  return api;
}

function uuid() {
  try {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch (_) {
    /* fall through */
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function resolveStorage() {
  if (deps.storage) return deps.storage;
  try {
    const w = typeof globalThis !== 'undefined' ? globalThis.window : null;
    if (w && w.localStorage) return w.localStorage;
  } catch (_) {
    /* ignore */
  }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (_) {
    /* ignore */
  }
  return null;
}

function getAnonId() {
  try {
    if (typeof deps.getAnonId === 'function') {
      const injected = deps.getAnonId();
      if (injected) return String(injected);
    }
  } catch (_) {
    /* ignore */
  }
  const storage = resolveStorage();
  try {
    if (storage && typeof storage.getItem === 'function') {
      const existing = storage.getItem(ANON_STORAGE_KEY);
      if (existing) return existing;
      const next = uuid();
      if (typeof storage.setItem === 'function') storage.setItem(ANON_STORAGE_KEY, next);
      return next;
    }
  } catch (_) {
    /* ignore */
  }
  return uuid();
}

function getApiBaseUrl() {
  try {
    if (deps.apiBaseUrl != null && String(deps.apiBaseUrl).trim()) {
      return String(deps.apiBaseUrl).replace(/\/$/, '');
    }
  } catch (_) {
    /* ignore */
  }
  try {
    const w = typeof globalThis !== 'undefined' ? globalThis.window : null;
    if (w && typeof w.getApiBaseUrl === 'function') {
      const url = w.getApiBaseUrl();
      if (url && String(url).trim()) return String(url).replace(/\/$/, '');
    }
    if (w) {
      const fallback = w.API_BASE_URL || w.SPECIFYS_BACKEND_URL || w.BACKEND_URL || '';
      if (fallback) return String(fallback).replace(/\/$/, '');
    }
  } catch (_) {
    /* ignore */
  }
  return '';
}

function resolveFetch() {
  if (typeof deps.fetch === 'function') return deps.fetch;
  if (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function') {
    return globalThis.fetch.bind(globalThis);
  }
  return null;
}

function resolveUid(explicit) {
  if (explicit !== undefined && explicit !== null && String(explicit).trim()) {
    return String(explicit);
  }
  try {
    if (typeof deps.getUid === 'function') {
      const uid = deps.getUid();
      if (uid) return String(uid);
    }
  } catch (_) {
    /* ignore */
  }
  return null;
}

function isSecretKey(key) {
  return SECRET_KEY_RE.test(String(key || ''));
}

function isPrimitive(value) {
  const t = typeof value;
  return t === 'string' || t === 'number' || t === 'boolean';
}

/**
 * Strip secrets/tokens and keep only safe control-plane metadata.
 * Unknown non-secret primitive keys are allowed when they look like analytics dims
 * (snake_case / short identifiers) — secret patterns are always dropped.
 * @param {object} [props]
 * @returns {object}
 */
export function sanitizeControlPlanePayload(props = {}) {
  const out = {};
  if (!props || typeof props !== 'object' || Array.isArray(props)) return out;

  for (const key of Object.keys(props)) {
    if (!key || isSecretKey(key)) continue;
    const value = props[key];
    if (value === undefined || value === null || typeof value === 'function') continue;

    if (SAFE_KEYS.has(key) || /^[a-z][a-z0-9_]{0,63}$/.test(key)) {
      if (isPrimitive(value)) {
        // Redact string values that look like bearer tokens / long secrets
        if (typeof value === 'string' && looksLikeSecretValue(value)) continue;
        out[key] = value;
        continue;
      }
      // Allow small string arrays (e.g. tags) but never nested objects with secrets
      if (Array.isArray(value) && value.every((v) => isPrimitive(v))) {
        out[key] = value.filter((v) => !(typeof v === 'string' && looksLikeSecretValue(v)));
      }
    }
  }
  return out;
}

function looksLikeSecretValue(value) {
  const s = String(value);
  if (s.length >= 40 && /^[A-Za-z0-9_\-+/=.]+$/.test(s)) return true;
  if (/^(sk-|pk_|Bearer\s|eyJ)/i.test(s)) return true;
  if (/ide[_-]?token/i.test(s) && s.length > 16) return true;
  return false;
}

/**
 * Validate event name + sanitize payload. Returns null when invalid.
 * @param {string} eventName
 * @param {object} [props]
 * @returns {{ eventName: string, props: object }|null}
 */
export function validateControlPlaneEvent(eventName, props = {}) {
  if (!eventName || typeof eventName !== 'string' || !EVENT_SET.has(eventName)) {
    return null;
  }
  return {
    eventName,
    props: sanitizeControlPlanePayload(props)
  };
}

function sendToGa4(eventName, props) {
  try {
    if (typeof deps.gtag === 'function') {
      deps.gtag(eventName, props);
      return;
    }
    const w = typeof globalThis !== 'undefined' ? globalThis.window : null;
    if (w && w.analytics && typeof w.analytics.event === 'function') {
      w.analytics.event(eventName, props);
      return;
    }
    if (w && typeof w.gtag === 'function') {
      w.gtag('event', eventName, props);
      return;
    }
    if (typeof globalThis !== 'undefined' && typeof globalThis.gtag === 'function') {
      globalThis.gtag('event', eventName, props);
    }
  } catch (_) {
    /* never break UX */
  }
}

async function postFirestore(eventName, props, anonId, uid) {
  const fetchFn = resolveFetch();
  const base = getApiBaseUrl();
  if (!fetchFn || !base) return;

  const endpoint = `${base}/api/analytics/event`;
  const entityId =
    props.project_id ||
    props.template_id ||
    props.task_id ||
    props.req_id ||
    props.uid ||
    anonId ||
    eventName;

  const body = {
    type: eventName,
    entityId: String(entityId),
    entityType: 'control_plane',
    userId: uid || null,
    anonId,
    metadata: props
  };

  await fetchFn(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true
  });
}

/**
 * Dual-write one control-plane event. Fire-and-forget; never rejects.
 * @param {string} eventName
 * @param {object} [properties]
 * @param {{ uid?: string|null }} [options]
 * @returns {Promise<boolean>} true when validation passed and dispatch attempted
 */
export function trackControlPlaneEvent(eventName, properties = {}, options = {}) {
  const run = async () => {
    try {
      const validated = validateControlPlaneEvent(eventName, properties);
      if (!validated) return false;

      const anonId = getAnonId();
      const uid = resolveUid(options.uid ?? properties.uid);
      const props = sanitizeControlPlanePayload({
        anon_id: anonId,
        ...(uid ? { uid } : {}),
        ...validated.props
      });

      sendToGa4(validated.eventName, props);

      try {
        await postFirestore(validated.eventName, props, anonId, uid);
      } catch (_) {
        /* swallow network errors */
      }
      return true;
    } catch (_) {
      return false;
    }
  };

  const promise = run();
  if (promise && typeof promise.catch === 'function') {
    promise.catch(() => false);
  }
  return promise;
}

function track(eventName, properties = {}, options = {}) {
  return trackControlPlaneEvent(eventName, properties, options);
}

// ----- Strongly-structured helpers for all 12 Sprint 3 Control Plane events -----

export function trackWorkspaceV2Opened(extra = {}, options = {}) {
  return track('workspace_v2_opened', extra, options);
}

export function trackIdeConnectOpened(extra = {}, options = {}) {
  return track('ide_connect_opened', extra, options);
}

export function trackCursorDeeplinkClicked(extra = {}, options = {}) {
  return track('cursor_deeplink_clicked', { ide: 'cursor', ...extra }, options);
}

export function trackClaudeMcpCommandCopied(extra = {}, options = {}) {
  return track('claude_mcp_command_copied', { ide: 'claude', ...extra }, options);
}

export function trackCodexConfigCopied(extra = {}, options = {}) {
  return track('codex_config_copied', { ide: 'codex', ...extra }, options);
}

export function trackIdeTokenCreated(extra = {}, options = {}) {
  // Never accept raw ide_token values — sanitize strips them
  return track('ide_token_created', extra, options);
}

export function trackMcpToolCalledFromIde(toolName, extra = {}, options = {}) {
  return track(
    'mcp_tool_called_from_ide',
    { tool_name: toolName, ...extra },
    options
  );
}

export function trackTaskSyncedFromIde(taskId, extra = {}, options = {}) {
  return track('task_synced_from_ide', { task_id: taskId, ...extra }, options);
}

export function trackRequirementProposalReviewed(decision, extra = {}, options = {}) {
  return track(
    'requirement_proposal_reviewed',
    { decision, ...extra },
    options
  );
}

export function trackSpecDriftDetected(driftSeverity, extra = {}, options = {}) {
  return track(
    'spec_drift_detected',
    { drift_severity: driftSeverity, ...extra },
    options
  );
}

export function trackGithubActionCopied(extra = {}, options = {}) {
  return track('github_action_copied', extra, options);
}

export function trackNextAgentTaskLaunched(taskId, extra = {}, options = {}) {
  return track('next_agent_task_launched', { task_id: taskId, ...extra }, options);
}

const api = {
  CONTROL_PLANE_EVENTS,
  configureControlPlaneTelemetry,
  resetControlPlaneTelemetry,
  sanitizeControlPlanePayload,
  validateControlPlaneEvent,
  trackControlPlaneEvent,
  trackWorkspaceV2Opened,
  trackIdeConnectOpened,
  trackCursorDeeplinkClicked,
  trackClaudeMcpCommandCopied,
  trackCodexConfigCopied,
  trackIdeTokenCreated,
  trackMcpToolCalledFromIde,
  trackTaskSyncedFromIde,
  trackRequirementProposalReviewed,
  trackSpecDriftDetected,
  trackGithubActionCopied,
  trackNextAgentTaskLaunched
};

export default api;

try {
  if (typeof globalThis !== 'undefined') {
    globalThis.SpecifysControlPlaneTelemetry = api;
  }
} catch (_) {
  /* ignore non-writable globalThis */
}
