/**
 * Connect IDE drawer — deeplinks, config previews, scoped token helpers.
 */

import { API_BASE_DEFAULT, MCP_HTTP_URL } from './constants.js?v=20261228c';

const TOKEN_PLACEHOLDER = '<TOKEN>';

/**
 * @param {string} text
 * @returns {string}
 */
export function toBase64UrlJson(value) {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(json, 'utf8').toString('base64');
  }
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return btoa(binary);
  }
  throw new Error('No base64 encoder available');
}

/**
 * MCP server config object used by Cursor deeplink + .mcp.json style clients.
 * @param {string} [token]
 * @param {{ url?: string, name?: string }} [opts]
 */
export function buildMcpServerConfig(token = TOKEN_PLACEHOLDER, opts = {}) {
  const url = opts.url || MCP_HTTP_URL;
  return {
    url,
    headers: {
      Authorization: `Bearer ${token || TOKEN_PLACEHOLDER}`
    }
  };
}

/**
 * Full mcpServers map for VS Code / Windsurf style files.
 * @param {string} [token]
 * @param {{ url?: string, name?: string }} [opts]
 */
export function buildMcpServersMap(token = TOKEN_PLACEHOLDER, opts = {}) {
  const name = opts.name || 'specifys-ai';
  return {
    mcpServers: {
      [name]: buildMcpServerConfig(token, opts)
    }
  };
}

/**
 * Cursor 1-click MCP install deeplink with base64-encoded config.
 * @param {string} [token]
 * @param {{ name?: string, url?: string }} [opts]
 * @returns {string}
 */
export function buildCursorDeeplink(token = TOKEN_PLACEHOLDER, opts = {}) {
  const name = opts.name || 'specifys-ai';
  const config = buildMcpServerConfig(token, opts);
  const encoded = toBase64UrlJson(config);
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(encoded)}`;
}

/**
 * Cursor project rules file content.
 * @param {object} workspace
 * @returns {string}
 */
export function buildCursorRulesMdc(workspace) {
  const title = workspace?.title || 'Specifys Spec';
  const summary = workspace?.overview?.ideaSummary || '';
  const reqLines = (workspace?.requirements || [])
    .slice(0, 12)
    .map((r) => `- ${r.id}: ${r.title} [${r.status}]`)
    .join('\n');

  return [
    '---',
    `description: Specifys.AI living spec rules for ${title}`,
    'globs:',
    'alwaysApply: true',
    '---',
    '',
    `# Specifys — ${title}`,
    '',
    summary || 'Follow the living workspace as source of truth.',
    '',
    '## Rules',
    '- Treat REQ-### ids as authoritative scope.',
    '- Do not invent features outside Approved / In Dev requirements.',
    '- Prefer small diffs; cite REQ-IDs in commits.',
    '- Pull latest context via Specifys MCP when available.',
    '',
    '## Requirements snapshot',
    reqLines || '- (none yet)',
    ''
  ].join('\n');
}

/**
 * Claude Code MCP add command.
 * @param {string} [token]
 * @param {{ url?: string }} [opts]
 */
export function buildClaudeMcpCommand(token = TOKEN_PLACEHOLDER, opts = {}) {
  const url = opts.url || MCP_HTTP_URL;
  const t = token || TOKEN_PLACEHOLDER;
  return `claude mcp add --transport http specifys-ai ${url} --header "Authorization: Bearer ${t}"`;
}

/**
 * Codex config.toml fragment.
 * @param {string} [token]
 * @param {{ url?: string }} [opts]
 */
export function buildCodexConfigToml(token = TOKEN_PLACEHOLDER, opts = {}) {
  const url = opts.url || MCP_HTTP_URL;
  const t = token || TOKEN_PLACEHOLDER;
  return [
    '[mcp_servers.specifys-ai]',
    `url = "${url}"`,
    `http_headers = { Authorization = "Bearer ${t}" }`,
    ''
  ].join('\n');
}

/**
 * Compact AGENTS.md for Codex / local agent entry.
 * @param {object} workspace
 */
export function buildCodexAgentsMd(workspace) {
  const title = workspace?.title || 'Spec';
  const summary = workspace?.overview?.ideaSummary || 'Living specification workspace.';
  return [
    `# AGENTS.md — ${title}`,
    '',
    summary,
    '',
    '## Working rules',
    '- Read PRD.md / tasks.md from the Specifys Agent Pack when present.',
    '- Use Specifys MCP tools for live REQ-### and task state.',
    '- Stay within Approved and In Dev requirements.',
    ''
  ].join('\n');
}

/**
 * VS Code `.mcp.json` contents.
 */
export function buildVsCodeMcpJson(token = TOKEN_PLACEHOLDER, opts = {}) {
  return `${JSON.stringify(buildMcpServersMap(token, opts), null, 2)}\n`;
}

/**
 * Windsurf `mcp_config.json` contents.
 */
export function buildWindsurfMcpConfig(token = TOKEN_PLACEHOLDER, opts = {}) {
  return `${JSON.stringify(buildMcpServersMap(token, opts), null, 2)}\n`;
}

/**
 * GitHub Action workflow snippet that syncs Specifys workspace context in CI.
 * @param {object} workspace
 * @param {string} [token]
 * @param {{ url?: string }} [opts]
 */
export function buildGithubActionYaml(workspace, token = TOKEN_PLACEHOLDER, opts = {}) {
  const url = opts.url || MCP_HTTP_URL;
  const title = workspace?.title || 'Specifys Spec';
  return [
    'name: Specifys Spec Sync',
    'on:',
    '  workflow_dispatch:',
    '  pull_request:',
    '    types: [opened, synchronize]',
    '',
    'jobs:',
    '  specifys-context:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - name: Fetch living Spec context',
    '        env:',
    `          SPECIFYS_MCP_URL: ${url}`,
    `          SPECIFYS_TOKEN: \${{ secrets.SPECIFYS_TOKEN || '${token}' }}`,
    `          SPEC_TITLE: ${JSON.stringify(title)}`,
    '        run: |',
    '          echo "Syncing Specifys context for $SPEC_TITLE"',
    '          curl -fsS -H "Authorization: Bearer $SPECIFYS_TOKEN" \\',
    '            -H "Accept: application/json" \\',
    '            "$SPECIFYS_MCP_URL/health" || true',
    ''
  ].join('\n');
}

/**
 * Bundle all IDE install artifacts for the drawer.
 * @param {object} workspace
 * @param {string} [token]
 * @param {{ apiBase?: string }} [opts]
 */
export function buildIdeInstallBundle(workspace, token = TOKEN_PLACEHOLDER, opts = {}) {
  const url = opts.apiBase
    ? `${String(opts.apiBase).replace(/\/$/, '')}/api/v2/mcp`
    : MCP_HTTP_URL;
  const common = { url, name: 'specifys-ai' };
  return {
    cursor: {
      deeplink: buildCursorDeeplink(token, common),
      rulesMdc: buildCursorRulesMdc(workspace),
      rulesPath: '.cursor/rules/specifys.mdc'
    },
    claude: {
      command: buildClaudeMcpCommand(token, common)
    },
    codex: {
      configToml: buildCodexConfigToml(token, common),
      agentsMd: buildCodexAgentsMd(workspace),
      configPath: 'config.toml',
      agentsPath: 'AGENTS.md'
    },
    'github-action': {
      yaml: buildGithubActionYaml(workspace, token, common),
      path: '.github/workflows/specifys-sync.yml'
    },
    vscode: {
      mcpJson: buildVsCodeMcpJson(token, common),
      path: '.mcp.json'
    },
    windsurf: {
      mcpConfig: buildWindsurfMcpConfig(token, common),
      path: 'mcp_config.json'
    },
    token: token || TOKEN_PLACEHOLDER,
    apiBase: opts.apiBase || API_BASE_DEFAULT
  };
}

/**
 * Normalize token list from API or demo store.
 * @param {unknown} payload
 * @returns {object[]}
 */
export function normalizeTokenList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.tokens)) return payload.tokens;
  return [];
}

/**
 * Create a local demo token when API is unavailable.
 * @param {{ name?: string, scopes?: string[] }} [input]
 */
export function createDemoToken(input = {}) {
  const id = `tok_demo_${Date.now().toString(36)}`;
  const token = `sk_demo_${Math.random().toString(36).slice(2, 10)}${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  return {
    id,
    name: input.name || 'Workspace scoped token',
    scopes: input.scopes || ['workspace:read', 'workspace:write', 'mcp'],
    token,
    createdAt: new Date().toISOString(),
    demo: true
  };
}
