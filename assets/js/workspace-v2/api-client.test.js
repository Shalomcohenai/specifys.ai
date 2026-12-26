import test from 'node:test';
import assert from 'node:assert/strict';

import { createApiClient, paths } from './api-client.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('API path helpers match Cloud Workspace v2 contracts', () => {
  assert.equal(paths.workspace('abc'), '/api/v2/workspace/abc');
  assert.equal(paths.driftScan('abc'), '/api/v2/workspace/abc/drift-scan');
  assert.equal(
    paths.compilePrompt('abc', 'TASK-001'),
    '/api/v2/workspace/abc/tasks/TASK-001/compile-prompt'
  );
  assert.equal(paths.tokens(), '/api/v2/tokens');
  assert.equal(paths.token('tok_1'), '/api/v2/tokens/tok_1');
  assert.equal(paths.impactPreview('abc'), '/api/specs/abc/impact-preview');
  assert.equal(paths.refineSection('abc'), '/api/specs/abc/refine-section');
  assert.equal(paths.chatMessage(), '/api/chat/message');
  assert.equal(paths.applyChatAction('abc'), '/api/specs/abc/apply-chat-action');
  assert.equal(paths.share('abc'), '/api/specs/abc/share');
});

test('api client falls back to demo workspace when unauthenticated / 404', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET' });
    return {
      ok: false,
      status: 404,
      json: async () => ({ error: { message: 'Not found' } })
    };
  };

  const api = createApiClient({
    baseUrl: 'https://example.test',
    fetchImpl,
    storage: memoryStorage(),
    getToken: async () => null
  });

  const loaded = await api.getWorkspace('demo-fallback');
  assert.equal(loaded.fallback, true);
  assert.ok(['demo', 'local'].includes(loaded.source));
  assert.equal(loaded.workspace.id, 'demo-fallback');
  assert.ok(loaded.workspace.requirements.length > 0);

  const tokens = await api.listTokens();
  assert.equal(tokens.fallback, true);
  assert.deepEqual(tokens.tokens, []);

  const created = await api.createToken({ name: 'offline' });
  assert.equal(created.fallback, true);
  assert.match(created.token.token, /^sk_demo_/);

  const deleted = await api.deleteToken(created.token.id);
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.fallback, true);

  const preview = await api.impactPreview('demo-fallback', { targetId: 'REQ-001' });
  assert.equal(preview.fallback, true);
  assert.ok(preview.preview.summary);

  const share = await api.enableShare('demo-fallback');
  assert.equal(share.fallback, true);
  assert.ok(share.share.url || share.share.share?.url);

  assert.ok(calls.length >= 1);
});

test('driftScan and compilePrompt fall back in demo mode', async () => {
  const api = createApiClient({
    forceDemo: true,
    storage: memoryStorage()
  });
  const scan = await api.driftScan('demo-drift');
  assert.equal(scan.fallback, true);
  assert.ok(scan.alerts.length >= 1);
  assert.ok(scan.alerts[0].requirementId);

  const compiled = await api.compilePrompt('demo-drift', 'TASK-001', {
    ide: 'claude',
    workspace: api.createDemoWorkspace('demo-drift')
  });
  assert.equal(compiled.fallback, true);
  assert.match(compiled.executionBrief, /TASK-001/);
  assert.match(compiled.executionBrief, /claude/);
});

test('forceDemo skips network and still persists locally', async () => {
  let fetched = false;
  const api = createApiClient({
    forceDemo: true,
    storage: memoryStorage(),
    fetchImpl: async () => {
      fetched = true;
      throw new Error('should not fetch');
    }
  });

  const loaded = await api.getWorkspace('forced');
  assert.equal(loaded.fallback, true);
  loaded.workspace.title = 'Updated Demo';
  const saved = await api.putWorkspace('forced', loaded.workspace);
  assert.equal(saved.workspace.title, 'Updated Demo');
  assert.equal(fetched, false);
});

test('workspace client attaches Bearer token and retries once on 401', async () => {
  const calls = [];
  let tokenCalls = 0;
  const api = createApiClient({
    baseUrl: 'https://example.test',
    storage: memoryStorage(),
    getToken: async (forceRefresh = false) => {
      tokenCalls += 1;
      return forceRefresh ? 'fresh-ws' : 'stale-ws';
    },
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        auth: init?.headers?.Authorization || null
      });
      if (calls.length === 1) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { message: 'No valid authorization header' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          workspace: {
            id: 'live-ws',
            title: 'Live Workspace',
            requirements: [{ id: 'REQ-001', title: 'One' }],
            tasks: []
          }
        })
      };
    }
  });

  const loaded = await api.getWorkspace('live-ws');
  assert.equal(loaded.source, 'api');
  assert.equal(loaded.fallback, false);
  assert.equal(loaded.workspace.title, 'Live Workspace');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].auth, 'Bearer stale-ws');
  assert.equal(calls[1].auth, 'Bearer fresh-ws');
  assert.ok(tokenCalls >= 2);
});

test('getWorkspace copies parent title onto workspace when state omits it', async () => {
  const api = createApiClient({
    forceDemo: false,
    baseUrl: 'https://example.test',
    storage: memoryStorage(),
    getToken: async () => 'tok',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        title: 'Sprint9 Verified App',
        workspace: {
          id: 'abc',
          requirements: [],
          tasks: []
        }
      })
    })
  });
  const loaded = await api.getWorkspace('abc');
  assert.equal(loaded.workspace.title, 'Sprint9 Verified App');
  assert.equal(loaded.title, 'Sprint9 Verified App');
});
