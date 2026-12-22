/**
 * Run: node --test backend/server/share-routes.test.js
 * Dummy in-memory Firestore. No network / Firebase Admin.
 */
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const {
  createShareRouter,
  generateShareToken,
  buildShareUrl,
  sanitizeSpecForPublicShare,
  stripPrivateKeys,
  PRIVATE_SPEC_FIELDS
} = require('./share-routes');

function createMemoryDb(seed = {}) {
  const store = new Map();
  for (const [path, value] of Object.entries(seed)) {
    store.set(path, structuredClone(value));
  }

  function docRef(collection, id) {
    const path = `${collection}/${id}`;
    return {
      id,
      async get() {
        if (!store.has(path)) {
          return { exists: false, id, data: () => undefined };
        }
        return {
          exists: true,
          id,
          data: () => structuredClone(store.get(path))
        };
      },
      async set(data, opts = {}) {
        const prev = store.has(path) ? store.get(path) : {};
        store.set(path, opts.merge ? { ...prev, ...deepMerge(prev, data) } : structuredClone(data));
      }
    };
  }

  return {
    _store: store,
    collection(name) {
      return {
        doc(id) {
          return docRef(name, id);
        }
      };
    }
  };
}

function deepMerge(target, source) {
  const out = { ...target };
  for (const [k, v] of Object.entries(source || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof out[k] === 'object' && out[k] && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function authAs(uid) {
  return (req, _res, next) => {
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json());
  app.use(router);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: err.message,
      code: err.code || 'ERROR'
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

describe('share-routes helpers', () => {
  test('generateShareToken returns unguessable base64url tokens', () => {
    const a = generateShareToken();
    const b = generateShareToken();
    assert.equal(typeof a, 'string');
    assert.ok(a.length >= 32);
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9_-]+$/);
  });

  test('buildShareUrl encodes the token into the public viewer query', () => {
    const url = buildShareUrl('tok_abc', { origin: 'https://specifys.ai' });
    assert.equal(url, 'https://specifys.ai/pages/shared-spec.html?share=tok_abc');
    assert.equal(buildShareUrl('x'), '/pages/shared-spec.html?share=x');
  });

  test('sanitizeSpecForPublicShare strips private metadata and secrets', () => {
    const sanitized = sanitizeSpecForPublicShare(
      {
        userId: 'uid-1',
        email: 'owner@example.com',
        userEmail: 'owner@example.com',
        mcpApiKey: 'secret-key',
        apiKey: 'also-secret',
        adminNotes: 'internal only',
        title: 'Public Title',
        overview: { shortTitle: 'Pub', ideaSummary: 'Hello', nestedSecret: { apiKey: 'nope' } },
        technical: { techStack: { frontend: 'React' } },
        publicShare: { token: 'should-go', enabled: true },
        shareToken: 'should-go',
        status: { overview: 'ready' }
      },
      'spec-123'
    );

    assert.equal(sanitized.id, 'spec-123');
    assert.equal(sanitized.title, 'Public Title');
    assert.equal(sanitized.readOnly, true);
    assert.equal(sanitized.shared, true);
    assert.equal(sanitized.overview.ideaSummary, 'Hello');
    assert.equal(sanitized.technical.techStack.frontend, 'React');
    assert.equal('userId' in sanitized, false);
    assert.equal('email' in sanitized, false);
    assert.equal('mcpApiKey' in sanitized, false);
    assert.equal('publicShare' in sanitized, false);
    assert.equal('shareToken' in sanitized, false);
    assert.equal('adminNotes' in sanitized, false);
    assert.equal('apiKey' in (sanitized.overview.nestedSecret || {}), false);

    for (const field of ['userId', 'mcpApiKey', 'email', 'publicShare']) {
      assert.ok(PRIVATE_SPEC_FIELDS.includes(field));
    }
  });

  test('stripPrivateKeys removes credential-like keys at any depth', () => {
    const cleaned = stripPrivateKeys({
      keep: 1,
      accessToken: 'x',
      nested: { refreshToken: 'y', ok: true }
    });
    assert.deepEqual(cleaned, { keep: 1, nested: { ok: true } });
  });
});

describe('share-routes HTTP', () => {
  let db;

  beforeEach(() => {
    db = createMemoryDb({
      'specs/spec-owned': {
        userId: 'user-1',
        title: 'Owned Spec',
        email: 'owner@example.com',
        mcpApiKey: 'secret',
        overview: { ideaSummary: 'A shared idea', shortTitle: 'Owned' },
        technical: { techStack: { frontend: 'React' } },
        status: { overview: 'ready' }
      },
      'specs/spec-other': {
        userId: 'user-2',
        title: 'Other Spec',
        overview: { ideaSummary: 'Nope' }
      }
    });
  });

  function routerFor(uid) {
    return createShareRouter({
      db,
      admin: { firestore: { FieldValue: { serverTimestamp: () => 'SERVER_TS' } } },
      verifyFirebaseToken: authAs(uid),
      logger: { info() {}, error() {}, warn() {}, debug() {} },
      getPublicOrigin: () => 'https://example.test'
    });
  }

  test('POST /api/specs/:id/share creates an opt-in token for the owner', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const res = await request(base, 'POST', '/api/specs/spec-owned/share');
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.ok(res.json.token);
      assert.match(res.json.url, /shared-spec\.html\?share=/);
      assert.equal(res.json.share.enabled, true);

      const spec = db._store.get('specs/spec-owned');
      assert.equal(spec.publicShare.enabled, true);
      assert.equal(spec.publicShare.token, res.json.token);

      const link = db._store.get(`shareLinks/${res.json.token}`);
      assert.equal(link.specId, 'spec-owned');
      assert.equal(link.enabled, true);
    });
  });

  test('POST /api/specs/:id/share rejects non-owners', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const res = await request(base, 'POST', '/api/specs/spec-other/share');
      assert.equal(res.status, 403);
    });
  });

  test('POST /api/specs/:id/share returns 404 for missing specs', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const res = await request(base, 'POST', '/api/specs/missing/share');
      assert.equal(res.status, 404);
    });
  });

  test('GET /api/shared/:token returns sanitized read-only payload', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const created = await request(base, 'POST', '/api/specs/spec-owned/share');
      const token = created.json.token;
      const res = await request(base, 'GET', `/api/shared/${token}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.equal(res.json.spec.readOnly, true);
      assert.equal(res.json.spec.title, 'Owned Spec');
      assert.equal(res.json.spec.overview.ideaSummary, 'A shared idea');
      assert.equal('userId' in res.json.spec, false);
      assert.equal('email' in res.json.spec, false);
      assert.equal('mcpApiKey' in res.json.spec, false);
      assert.equal('publicShare' in res.json.spec, false);
    });
  });

  test('GET /api/shared/:token returns 404 when revoked or invalid', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const created = await request(base, 'POST', '/api/specs/spec-owned/share');
      const token = created.json.token;

      const missing = await request(base, 'GET', '/api/shared/this-token-does-not-exist-at-all');
      assert.equal(missing.status, 404);

      const revoked = await request(base, 'DELETE', '/api/specs/spec-owned/share');
      assert.equal(revoked.status, 200);
      assert.equal(revoked.json.revoked, true);

      const after = await request(base, 'GET', `/api/shared/${token}`);
      assert.equal(after.status, 404);

      const spec = db._store.get('specs/spec-owned');
      assert.equal(spec.publicShare.enabled, false);
    });
  });

  test('DELETE /api/specs/:id/share requires ownership', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      await request(base, 'POST', '/api/specs/spec-owned/share');
    });
    await withServer(routerFor('intruder'), async (base) => {
      const res = await request(base, 'DELETE', '/api/specs/spec-owned/share');
      assert.equal(res.status, 403);
    });
  });

  test('re-enabling share reuses the existing active token', async () => {
    await withServer(routerFor('user-1'), async (base) => {
      const first = await request(base, 'POST', '/api/specs/spec-owned/share');
      const second = await request(base, 'POST', '/api/specs/spec-owned/share');
      assert.equal(second.json.token, first.json.token);
    });
  });
});
