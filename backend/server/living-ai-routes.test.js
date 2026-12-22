/**
 * Living AI routes — HTTP contract + auth/ownership status codes.
 * Uses injectable router factory (no live Firebase / OpenAI).
 * Run: node --test backend/server/living-ai-routes.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const { createLivingAiRouter, mapLivingAiError } = require('./living-ai-routes');
const { createError, ERROR_CODES, errorHandler } = require('./error-handler');

function authStub(req, res, next) {
  if (!req.headers.authorization) {
    return next(createError('No valid authorization header', ERROR_CODES.UNAUTHORIZED, 401));
  }
  if (req.headers.authorization === 'Bearer bad') {
    return next(createError('Invalid token', ERROR_CODES.INVALID_TOKEN, 401));
  }
  req.user = { uid: 'user-a' };
  next();
}

function createMockService() {
  const calls = { impactPreview: [], refineSection: [] };
  const service = {
    _calls: calls,
    async verifySpecOwnership(specId, userId) {
      if (specId === 'missing') {
        const err = new Error('Spec not found');
        err.statusCode = 404;
        throw err;
      }
      if (specId === 'foreign') {
        const err = new Error('Unauthorized: User does not own this spec');
        err.statusCode = 403;
        throw err;
      }
      return { id: specId, data: { userId, overview: 'O', technical: 'T' } };
    },
    async impactPreview(opts) {
      calls.impactPreview.push(opts);
      return {
        summary: 'preview',
        proposedContent: opts.proposedChange?.content || 'new',
        affectedSections: [opts.sectionKey],
        affectedTasks: [{ title: 'Retarget tasks', reason: 'Requirement changed' }],
        warnings: opts.instruction?.includes('risk') ? ['Needs review'] : []
      };
    },
    async refineSection(opts) {
      calls.refineSection.push(opts);
      const previewOnly = opts.applyMode === 'preview' || opts.dryRun === true;
      return {
        success: true,
        sectionKey: opts.sectionKey,
        requirementId: opts.requirementId || null,
        version: previewOnly
          ? null
          : {
              id: 'ver_1',
              timestamp: new Date().toISOString(),
              actor: opts.userId,
              label: 'x',
              sectionKey: opts.sectionKey
            },
        summary: 'Refined',
        appliedContent:
          opts.proposedContent ||
          (opts.current
            ? {
                title: opts.current.title || 'Refined',
                description: `${opts.current.description || ''} (refined)`,
                acceptanceCriteria: opts.current.acceptanceCriteria || []
              }
            : 'ai'),
        applied: !previewOnly
      };
    },
    async listVersions() {
      return [{ id: 'ver_1', timestamp: '2026-01-01T00:00:00.000Z', actor: 'user-a', label: 'x', sectionKey: 'overview' }];
    },
    async restoreVersion(specId, versionId) {
      if (versionId === 'missing') {
        const err = new Error('Version not found');
        err.statusCode = 404;
        throw err;
      }
      return {
        restoredVersionId: versionId,
        safetySnapshot: { id: 'ver_safety', timestamp: new Date().toISOString(), actor: 'user-a', label: 'pre-restore', sectionKey: null },
        restoredKeys: ['overview']
      };
    },
    async applyChatAction({ action }) {
      return {
        success: true,
        type: action.type,
        version: { id: 'ver_2', timestamp: new Date().toISOString(), actor: 'user-a', label: 'chat', sectionKey: null },
        requirement: action.type === 'add_requirement' ? { id: 'r1', title: action.payload.title } : undefined,
        task: action.type === 'add_task' ? { id: 't1', title: action.payload.title } : undefined
      };
    }
  };
  return service;
}

function startApp(livingAi, openaiConfigured = true) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/specs',
    createLivingAiRouter({
      livingAi,
      authMiddleware: authStub,
      openaiConfigured
    })
  );
  app.use(errorHandler);
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        base: `http://127.0.0.1:${port}`,
        async close() {
          await new Promise((r) => server.close(r));
        }
      });
    });
  });
}

async function request(base, method, path, { token = 'good', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {
    json = { raw: text };
  }
  return { status: res.status, json };
}

describe('living-ai-routes HTTP contracts', () => {
  let app;
  let livingAi;

  beforeEach(async () => {
    livingAi = createMockService();
    app = await startApp(livingAi, true);
  });

  test('401 when Authorization missing', async () => {
    try {
      const res = await request(app.base, 'GET', '/api/specs/spec1/versions', { token: null });
      assert.equal(res.status, 401);
    } finally {
      await app.close();
    }
  });

  test('401 when token invalid', async () => {
    try {
      const res = await request(app.base, 'GET', '/api/specs/spec1/versions', { token: 'bad' });
      assert.equal(res.status, 401);
    } finally {
      await app.close();
    }
  });

  test('404 / 403 ownership on GET versions', async () => {
    try {
      const missing = await request(app.base, 'GET', '/api/specs/missing/versions');
      assert.equal(missing.status, 404);
      const forbidden = await request(app.base, 'GET', '/api/specs/foreign/versions');
      assert.equal(forbidden.status, 403);
      const ok = await request(app.base, 'GET', '/api/specs/spec1/versions');
      assert.equal(ok.status, 200);
      assert.equal(ok.json.success, true);
      assert.equal(ok.json.versions.length, 1);
    } finally {
      await app.close();
    }
  });

  test('POST impact-preview 400 without sectionKey/instruction; 200 happy path (legacy)', async () => {
    try {
      const bad = await request(app.base, 'POST', '/api/specs/spec1/impact-preview', {
        body: { instruction: 'x' }
      });
      assert.equal(bad.status, 400);

      const bad2 = await request(app.base, 'POST', '/api/specs/spec1/impact-preview', {
        body: { sectionKey: 'overview' }
      });
      // UI default instruction kicks in only for proposedChange shape; legacy empty instruction → 400
      assert.equal(bad2.status, 400);

      const ok = await request(app.base, 'POST', '/api/specs/spec1/impact-preview', {
        body: { sectionKey: 'overview', instruction: 'Make it clearer', currentSpec: { overview: 'Draft' } }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.success, true);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.summary, 'preview');
      assert.equal(ok.json.proposedContent, 'new');
      assert.ok(Array.isArray(ok.json.affectedSections));
      assert.ok(Array.isArray(ok.json.affectedTasks));
      assert.ok(Array.isArray(ok.json.warnings));
      assert.equal(ok.json.preview.summary, 'preview');
      assert.equal(ok.json.preview.riskLevel, 'low');
      assert.ok(Array.isArray(ok.json.preview.impacts));
    } finally {
      await app.close();
    }
  });

  test('POST impact-preview accepts PR #77 UI payload and returns preview alias', async () => {
    try {
      const ok = await request(app.base, 'POST', '/api/specs/spec1/impact-preview', {
        body: {
          targetType: 'requirement',
          targetId: 'REQ-001',
          proposedChange: {
            title: 'SLA lite',
            description: 'Track first response with risk',
            acceptanceCriteria: ['Timer starts on open']
          },
          context: {
            sectionKey: 'overview',
            requirements: [{ id: 'REQ-001', title: 'SLA lite' }]
          }
        }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.success, true);
      assert.equal(ok.json.preview.riskLevel, 'medium');
      assert.deepEqual(ok.json.preview.suggestedFollowUps, ['Needs review']);
      assert.ok(ok.json.preview.impacts.some((i) => i.artifact === 'overview'));
      assert.ok(ok.json.preview.impacts.some((i) => i.artifact === 'task'));

      const call = livingAi._calls.impactPreview[0];
      assert.equal(call.sectionKey, 'overview');
      assert.equal(call.requirementId, 'REQ-001');
      assert.match(call.instruction, /Track first response/);
      assert.equal(call.proposedChange.title, 'SLA lite');
    } finally {
      await app.close();
    }
  });

  test('POST refine-section applies proposedContent (legacy) with aliases', async () => {
    try {
      const ok = await request(app.base, 'POST', '/api/specs/spec1/refine-section', {
        body: {
          sectionKey: 'overview',
          proposedContent: 'Updated',
          label: 'from-preview'
        }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.success, true);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.applied, true);
      assert.equal(ok.json.version.id, 'ver_1');
      assert.equal(ok.json.appliedContent, 'Updated');
      assert.equal(ok.json.refined.content, 'Updated');
    } finally {
      await app.close();
    }
  });

  test('POST refine-section PR #77 applyMode=preview returns applied:false and no version', async () => {
    try {
      const ok = await request(app.base, 'POST', '/api/specs/spec1/refine-section', {
        body: {
          targetType: 'requirement',
          targetId: 'REQ-001',
          instruction: 'Tighten wording',
          current: {
            title: 'SLA lite',
            description: 'Track first response',
            acceptanceCriteria: ['Timer starts']
          },
          applyMode: 'preview'
        }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.applied, false);
      assert.equal(ok.json.version, null);
      assert.equal(ok.json.refined.title, 'SLA lite');
      assert.match(ok.json.refined.description, /refined/);
      assert.ok(ok.json.impactPreview === null || typeof ok.json.impactPreview === 'object');

      const call = livingAi._calls.refineSection[0];
      assert.equal(call.applyMode, 'preview');
      assert.equal(call.requirementId, 'REQ-001');
      assert.equal(call.sectionKey, 'overview');
    } finally {
      await app.close();
    }
  });

  test('POST refine-section PR #77 applyMode=apply returns applied:true with version', async () => {
    try {
      const ok = await request(app.base, 'POST', '/api/specs/spec1/refine-section', {
        body: {
          targetType: 'section',
          targetId: 'architecture',
          instruction: 'Clarify boundaries',
          current: { content: 'Old arch' },
          applyMode: 'apply'
        }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.applied, true);
      assert.equal(ok.json.version.id, 'ver_1');
      assert.equal(ok.json.sectionKey, 'architecture');
      assert.ok(ok.json.refined);
    } finally {
      await app.close();
    }
  });

  test('POST versions/:versionId/restore 404 + success', async () => {
    try {
      const missing = await request(app.base, 'POST', '/api/specs/spec1/versions/missing/restore', {
        body: {}
      });
      assert.equal(missing.status, 404);

      const ok = await request(app.base, 'POST', '/api/specs/spec1/versions/ver_1/restore', {
        body: {}
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.restoredVersionId, 'ver_1');
      assert.ok(ok.json.safetySnapshot.id);
    } finally {
      await app.close();
    }
  });

  test('POST apply-chat-action 400 without action; 200 for add_requirement', async () => {
    try {
      const bad = await request(app.base, 'POST', '/api/specs/spec1/apply-chat-action', { body: {} });
      assert.equal(bad.status, 400);

      const ok = await request(app.base, 'POST', '/api/specs/spec1/apply-chat-action', {
        body: {
          action: {
            type: 'add_requirement',
            title: 'Macros',
            summary: 'Add macros',
            payload: { title: 'Macros', description: 'Saved replies' }
          }
        }
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.success, true);
      assert.equal(ok.json.requirement.title, 'Macros');
    } finally {
      await app.close();
    }
  });

  test('503 when OpenAI not configured for impact-preview', async () => {
    await app.close();
    app = await startApp(livingAi, false);
    try {
      const res = await request(app.base, 'POST', '/api/specs/spec1/impact-preview', {
        body: { sectionKey: 'overview', instruction: 'x' }
      });
      assert.equal(res.status, 503);
    } finally {
      await app.close();
    }
  });
});

describe('mapLivingAiError', () => {
  test('maps status codes', () => {
    const captured = [];
    const next = (err) => captured.push(err);

    mapLivingAiError(Object.assign(new Error('Spec not found'), { statusCode: 404 }), next, 'fallback');
    assert.equal(captured[0].statusCode, 404);

    mapLivingAiError(Object.assign(new Error('Unauthorized'), { statusCode: 403 }), next, 'fallback');
    assert.equal(captured[1].statusCode, 403);

    mapLivingAiError(Object.assign(new Error('bad'), { statusCode: 400, code: 'VALIDATION_ERROR' }), next, 'fallback');
    assert.equal(captured[2].statusCode, 400);
  });
});
