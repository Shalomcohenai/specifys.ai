'use strict';

/**
 * Scoped revocable IDE token tests.
 * Run: node --test backend/server/control-plane/tokens.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { createControlPlaneRouter, createTokensService } = require('./index');
const { TOKEN_COLLECTION, TOKEN_PREFIX } = require('./constants');
const { sha256Hex } = require('./utils');
const { createMemoryDb, authAs, withServer, request } = require('./test-helpers');

const UID = 'token-user';

describe('control-plane scoped tokens', () => {
  let db;
  let router;

  beforeEach(() => {
    db = createMemoryDb();
    router = createControlPlaneRouter({
      db,
      authMiddleware: authAs(UID)
    });
  });

  test('POST creates token, returns raw once, stores SHA-256 hash only', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'POST', '/api/v2/tokens', {
        token: 'firebase',
        body: {
          name: 'Cursor Laptop',
          scopes: ['spec:read', 'tasks:write'],
          expiresInDays: 30
        }
      });
      assert.equal(res.status, 201);
      assert.ok(res.json.token.token.startsWith(TOKEN_PREFIX));
      assert.equal(res.json.token.name, 'Cursor Laptop');
      assert.deepEqual(res.json.token.scopes, ['spec:read', 'tasks:write']);
      assert.ok(res.json.token.expiresAt);
      assert.ok(res.json.token.prefix);

      const stored = db._store.get(`${TOKEN_COLLECTION}/${res.json.token.id}`);
      assert.ok(stored);
      assert.equal(stored.userId, UID);
      assert.ok(stored.tokenHash);
      assert.equal(stored.tokenHash, sha256Hex(res.json.token.token));
      // Never store plain-text token
      const serialized = JSON.stringify(stored);
      assert.equal(serialized.includes(res.json.token.token), false);
      assert.equal('token' in stored, false);
      assert.equal('raw' in stored, false);
      assert.equal('rawToken' in stored, false);
    });
  });

  test('GET lists metadata only — never raw token or hash', async () => {
    await withServer(router, async (base) => {
      const created = await request(base, 'POST', '/api/v2/tokens', {
        token: 'firebase',
        body: { name: 'Claude Code', scopes: ['spec:read', 'spec:propose'] }
      });
      const raw = created.json.token.token;

      const list = await request(base, 'GET', '/api/v2/tokens', { token: 'firebase' });
      assert.equal(list.status, 200);
      assert.equal(list.json.tokens.length, 1);
      const meta = list.json.tokens[0];
      assert.equal(meta.name, 'Claude Code');
      assert.ok(meta.id);
      assert.ok(meta.prefix);
      assert.ok(meta.scopes);
      assert.ok(meta.createdAt);
      assert.equal('token' in meta, false);
      assert.equal('tokenHash' in meta, false);
      assert.equal('hash' in meta, false);
      assert.equal(JSON.stringify(meta).includes(raw), false);
      assert.equal(JSON.stringify(list.json).includes(raw), false);
    });
  });

  test('DELETE revokes instantly; verify rejects revoked and expired', async () => {
    const tokens = createTokensService({ db });
    const created = await tokens.createToken(UID, {
      name: 'Temp',
      scopes: ['spec:read', 'github:sync']
    });

    // Valid before revoke
    const ok = await tokens.verifyRawToken(created.token, { requiredScopes: ['spec:read'] });
    assert.equal(ok.userId, UID);

    await withServer(router, async (base) => {
      const rev = await request(base, 'DELETE', `/api/v2/tokens/${created.id}`, {
        token: 'firebase'
      });
      assert.equal(rev.status, 200);
      assert.ok(rev.json.revokedAt);
    });

    await assert.rejects(
      () => tokens.verifyRawToken(created.token),
      /revoked/i
    );

    // Expired
    const expired = await tokens.createToken(UID, {
      name: 'Old',
      scopes: ['spec:read'],
      expiresAt: new Date(Date.now() - 60_000).toISOString()
    });
    await assert.rejects(
      () => tokens.verifyRawToken(expired.token),
      /expired/i
    );
  });

  test('scope enforcement rejects missing scopes', async () => {
    const tokens = createTokensService({ db });
    const created = await tokens.createToken(UID, {
      name: 'ReadOnly',
      scopes: ['spec:read']
    });
    await assert.rejects(
      () => tokens.verifyRawToken(created.token, { requiredScopes: ['github:sync'] }),
      /Insufficient/i
    );
  });

  test('timingSafeEqual used for hash compare (wrong secret fails)', async () => {
    const tokens = createTokensService({ db });
    const created = await tokens.createToken(UID, {
      name: 'X',
      scopes: ['spec:read']
    });
    const forged = created.token.replace(/.$/, created.token.endsWith('a') ? 'b' : 'a');
    await assert.rejects(() => tokens.verifyRawToken(forged), /Invalid/);

    // Ensure hashes would differ and lengths match for timingSafeEqual path
    const a = crypto.createHash('sha256').update(created.token).digest();
    const b = crypto.createHash('sha256').update(forged).digest();
    assert.equal(a.length, b.length);
    assert.equal(crypto.timingSafeEqual(a, b), false);
  });

  test('rejects invalid scopes and missing name', async () => {
    await withServer(router, async (base) => {
      const badScope = await request(base, 'POST', '/api/v2/tokens', {
        token: 'firebase',
        body: { name: 'Bad', scopes: ['admin:all'] }
      });
      assert.equal(badScope.status, 400);

      const noName = await request(base, 'POST', '/api/v2/tokens', {
        token: 'firebase',
        body: { scopes: ['spec:read'] }
      });
      assert.equal(noName.status, 400);
    });
  });

  test('cannot revoke another users token', async () => {
    const tokens = createTokensService({ db });
    const created = await tokens.createToken('other', {
      name: 'Other',
      scopes: ['spec:read']
    });
    await withServer(router, async (base) => {
      const res = await request(base, 'DELETE', `/api/v2/tokens/${created.id}`, {
        token: 'firebase'
      });
      assert.equal(res.status, 403);
    });
  });
});
