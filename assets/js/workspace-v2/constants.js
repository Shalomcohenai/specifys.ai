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
  { id: 'mission-control', label: 'Mission Control' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'dev-tasks', label: 'Dev Tasks' },
  { id: 'ai-chat', label: 'AI Chat' },
  { id: 'versions', label: 'Versions' }
]);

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
