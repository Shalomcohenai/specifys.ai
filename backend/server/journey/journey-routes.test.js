'use strict';

const { describe, test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const { createJourneyTelemetryRouter } = require('./journey-routes');
const { createMemoryDb } = require('../spec-v2/test-helpers');

function authOptionalAs(user) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    req.user = user || null;
    next();
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v2/telemetry', router);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: err.message,
      code: err.code || err.errorCode || 'ERROR',
      details: err.details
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

async function post(base, path, body, { token, headers: extra } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

describe('Sprint 12 — journey HTTP routes', () => {
  let db;

  beforeEach(() => {
    db = createMemoryDb();
  });

  test('POST /journey stores event and rejects body.uid spoofing', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    await withServer(router, async (base) => {
      const res = await post(base, '/api/v2/telemetry/journey', {
        eventId: 'e_http_001234567',
        step: 'visit',
        visitorId: 'v_http_001234567',
        sessionId: 's_http_001234567',
        page: '/',
        device: 'mobile',
        uid: 'spoofed-uid',
        source: 'google',
        medium: 'cpc',
        campaign: 'spring',
        content: 'ad1'
      });
      assert.equal(res.status, 202);
      assert.equal(res.json.stored, true);
      const doc = db._store.get('journey_events/e_http_001234567');
      assert.equal(doc.uid, null);
      assert.equal(doc.source, 'google');
      assert.equal(doc.medium, 'cpc');
      assert.equal(doc.device, 'mobile');
    });
  });

  test('verified token supplies uid; admin email marks internal', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs({
        uid: 'admin-1',
        email: 'specifysai@gmail.com'
      }),
      rateLimit: (_req, _res, next) => next()
    });
    await withServer(router, async (base) => {
      const res = await post(
        base,
        '/api/v2/telemetry/journey',
        {
          eventId: 'e_admin_00123456',
          step: 'wizard_started',
          visitorId: 'v_admin_00123456',
          sessionId: 's_admin_00123456',
          page: '/pages/new-spec.html'
        },
        { token: 'ok' }
      );
      assert.equal(res.status, 202);
      assert.equal(res.json.trafficClass, 'internal');
      assert.equal(res.json.markInternal, true);
      const doc = db._store.get('journey_events/e_admin_00123456');
      assert.equal(doc.uid, 'admin-1');
    });
  });

  test('duplicate eventId returns 202 without a second doc', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    const body = {
      eventId: 'e_dup_http_001234',
      step: 'spec_generated',
      visitorId: 'v_dup_http_001234',
      sessionId: 's_dup_http_001234',
      page: '/pages/new-spec.html',
      meta: { persisted: false }
    };
    await withServer(router, async (base) => {
      const first = await post(base, '/api/v2/telemetry/journey', body);
      const second = await post(base, '/api/v2/telemetry/journey', body);
      assert.equal(first.status, 202);
      assert.equal(second.status, 202);
      assert.equal(second.json.duplicate, true);
      const docs = [...db._store.keys()].filter((k) => k.startsWith('journey_events/'));
      assert.equal(docs.length, 1);
    });
  });

  test('payment_completed from client is rejected', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    await withServer(router, async (base) => {
      const res = await post(base, '/api/v2/telemetry/journey', {
        eventId: 'e_pay_http_00123',
        step: 'payment_completed',
        visitorId: 'v_pay_http_00123',
        sessionId: 's_pay_http_00123',
        page: '/pages/pricing.html'
      });
      assert.equal(res.status, 400);
    });
  });

  test('POST /feedback rate-path stores text and never returns HTML', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    await withServer(router, async (base) => {
      const res = await post(base, '/api/v2/telemetry/feedback', {
        feedbackId: 'f_http_001234567',
        visitorId: 'v_http_001234567',
        text: 'Missing export to Notion',
        specMode: 'preview'
      });
      assert.equal(res.status, 202);
      assert.equal(res.json.stored, true);
      const doc = db._store.get('spec_feedback/f_http_001234567');
      assert.equal(doc.text, 'Missing export to Notion');
    });
  });

  test('unknown step returns 400', async () => {
    const router = createJourneyTelemetryRouter({
      db,
      authOptionalMiddleware: authOptionalAs(null),
      rateLimit: (_req, _res, next) => next()
    });
    await withServer(router, async (base) => {
      const res = await post(base, '/api/v2/telemetry/journey', {
        eventId: 'e_bad_0012345678',
        step: 'hack_the_planet',
        visitorId: 'v_bad_0012345678',
        sessionId: 's_bad_0012345678',
        page: '/'
      });
      assert.equal(res.status, 400);
    });
  });
});
