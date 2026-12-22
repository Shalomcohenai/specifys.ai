import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoWorkspace } from './demo-data.js';
import {
  buildCursorDeeplink,
  buildClaudeMcpCommand,
  buildCodexConfigToml,
  buildVsCodeMcpJson,
  buildWindsurfMcpConfig,
  buildCursorRulesMdc,
  buildIdeInstallBundle,
  toBase64UrlJson,
  createDemoToken
} from './connect-ide.js';

test('Cursor deeplink embeds base64-encoded MCP config', () => {
  const token = 'sk_test_abc123';
  const link = buildCursorDeeplink(token);
  assert.match(link, /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?/);
  assert.match(link, /name=specifys-ai/);
  assert.match(link, /config=/);

  const url = new URL(link.replace('cursor://', 'https://'));
  const encoded = decodeURIComponent(url.searchParams.get('config'));
  const json = Buffer.from(encoded, 'base64').toString('utf8');
  const config = JSON.parse(json);
  assert.equal(config.headers.Authorization, `Bearer ${token}`);
  assert.match(config.url, /\/api\/v2\/mcp$/);
});

test('IDE configs for Claude, Codex, VS Code, and Windsurf include token', () => {
  const token = 'sk_live_xyz';
  assert.match(buildClaudeMcpCommand(token), /claude mcp add --transport http specifys-ai/);
  assert.match(buildClaudeMcpCommand(token), new RegExp(token));
  assert.match(buildCodexConfigToml(token), /\[mcp_servers\.specifys-ai\]/);
  assert.match(buildCodexConfigToml(token), new RegExp(token));
  assert.match(buildVsCodeMcpJson(token), /"specifys-ai"/);
  assert.match(buildWindsurfMcpConfig(token), /"mcpServers"/);
});

test('Cursor rules mdc and install bundle expose downloadable artifacts', () => {
  const ws = createDemoWorkspace('ide-1');
  const mdc = buildCursorRulesMdc(ws);
  assert.match(mdc, /alwaysApply: true/);
  assert.match(mdc, /REQ-001/);

  const bundle = buildIdeInstallBundle(ws, 'tok_1');
  assert.ok(bundle.cursor.deeplink.includes('config='));
  assert.equal(bundle.cursor.rulesPath, '.cursor/rules/specifys.mdc');
  assert.ok(bundle.codex.configToml);
  assert.ok(bundle.vscode.mcpJson);
  assert.ok(bundle.windsurf.mcpConfig);
  assert.match(bundle['github-action'].yaml, /Specifys Spec Sync/);
  assert.equal(bundle['github-action'].path, '.github/workflows/specifys-sync.yml');
});

test('toBase64UrlJson and demo token helpers work in Node', () => {
  const encoded = toBase64UrlJson({ hello: 'world' });
  assert.equal(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')).hello, 'world');
  const token = createDemoToken({ name: 'test' });
  assert.match(token.id, /^tok_demo_/);
  assert.match(token.token, /^sk_demo_/);
  assert.equal(token.demo, true);
});
