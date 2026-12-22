import test from 'node:test';
import assert from 'node:assert/strict';

import './tools-count-url.js';

const resolveToolsCountUrl = globalThis.resolveToolsCountUrl;

test('tools count uses the configured API base, not a relative Vercel path', () => {
  const url = resolveToolsCountUrl({
    getApiBaseUrl: () => 'https://specifys-ai-backend.onrender.com/'
  });
  assert.equal(url, 'https://specifys-ai-backend.onrender.com/api/tools/count');
  assert.equal(url.startsWith('/api/'), false);
});

test('tools count falls back through BACKEND_URL then the Render host', () => {
  assert.equal(
    resolveToolsCountUrl({ BACKEND_URL: 'https://example.test/' }),
    'https://example.test/api/tools/count'
  );
  assert.equal(
    resolveToolsCountUrl({}),
    'https://specifys-ai-backend.onrender.com/api/tools/count'
  );
});

test('resolver helper module exports resolveToolsCountUrl on globalThis', () => {
  assert.equal(typeof resolveToolsCountUrl, 'function');
});
