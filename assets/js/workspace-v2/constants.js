/**
 * Workspace v2 control-plane constants (greenfield).
 */

export const API_BASE_DEFAULT = 'https://specifys-ai-backend.onrender.com';

export const REQ_STATUSES = Object.freeze([
  'Draft',
  'Approved',
  'In Dev',
  'Done',
  'Verified'
]);

export const REQ_STATUS_SET = new Set(REQ_STATUSES);

export const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'blocked', 'done']);

export const NAV_VIEWS = Object.freeze([
  { id: 'mission-control', label: 'Overview', icon: 'overview' },
  { id: 'requirements', label: 'Requirements & Goals', icon: 'requirements' },
  { id: 'architecture', label: 'App Structure', icon: 'architecture' },
  { id: 'dev-tasks', label: 'Build Tasks', icon: 'tasks' },
  { id: 'ai-chat', label: 'Ask Specifys', icon: 'ask' },
  { id: 'versions', label: 'Updates & Sync', icon: 'versions' }
]);

/** 16×16 stroke icons for workspace nav (aria-hidden; labels carry the name). */
const NAV_ICON_ATTRS =
  'class="ws-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';

export const NAV_ICONS = Object.freeze({
  overview: `<svg ${NAV_ICON_ATTRS}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
  requirements: `<svg ${NAV_ICON_ATTRS}><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/><path d="M3.5 6.5l1 1 2-2"/></svg>`,
  architecture: `<svg ${NAV_ICON_ATTRS}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`,
  tasks: `<svg ${NAV_ICON_ATTRS}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
  ask: `<svg ${NAV_ICON_ATTRS}><path d="M12 3l1.2 3.6L17 8l-3.8 1.4L12 13l-1.2-3.6L7 8l3.8-1.4L12 3z"/><path d="M5 16l.8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8L5 16z"/></svg>`,
  versions: `<svg ${NAV_ICON_ATTRS}><path d="M21 12a9 9 0 1 1-2.6-6.3"/><path d="M21 3v6h-6"/><path d="M12 7v5l3 2"/></svg>`
});

/**
 * @param {string} iconKey
 * @returns {string}
 */
export function navIconHtml(iconKey) {
  return NAV_ICONS[iconKey] || NAV_ICONS.overview;
}

export const AGENTS_MD_TOKEN_BUDGET = 1800;

export const MCP_HTTP_URL = `${API_BASE_DEFAULT}/api/v2/mcp`;

export const STORAGE_PREFIX = 'specifys.workspace.v2.';

export const IDE_TABS = Object.freeze([
  'cursor',
  'claude',
  'codex',
  'github-action',
  'vscode',
  'windsurf'
]);

/** Display labels — keep exact casing (no CSS capitalize). */
export const IDE_TAB_LABELS = Object.freeze({
  cursor: 'Cursor',
  claude: 'Claude Code',
  codex: 'Codex',
  'github-action': 'GitHub Action',
  vscode: 'VS Code',
  windsurf: 'Windsurf'
});

/** Path helpers for Cloud Workspace + living AI APIs */
export const paths = Object.freeze({
  workspace: (specId) => `/api/v2/workspace/${encodeURIComponent(specId)}`,
  driftScan: (specId) => `/api/v2/workspace/${encodeURIComponent(specId)}/drift-scan`,
  compilePrompt: (specId, taskId) =>
    `/api/v2/workspace/${encodeURIComponent(specId)}/tasks/${encodeURIComponent(taskId)}/compile-prompt`,
  tokens: () => `/api/v2/tokens`,
  token: (id) => `/api/v2/tokens/${encodeURIComponent(id)}`,
  impactPreview: (specId) => `/api/specs/${encodeURIComponent(specId)}/impact-preview`,
  refineSection: (specId) => `/api/specs/${encodeURIComponent(specId)}/refine-section`,
  chatMessage: () => `/api/chat/message`,
  applyChatAction: (specId) => `/api/specs/${encodeURIComponent(specId)}/apply-chat-action`,
  share: (specId) => `/api/specs/${encodeURIComponent(specId)}/share`
});
