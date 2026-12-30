/**
 * Run: node --test backend/server/journey-report-routes.test.js
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const { createError, ERROR_CODES } = require('./error-handler');
const { createJourneyReportRouter } = require('./journey-report-routes');
const { getJourneyReport } = require('./journey-report-service');
const { MAX_EVENTS } = require('./journey-report-constants');

function createMemoryDb(seed = {}) {
  const store = new Map();
  for (const [path, value] of Object.entries(seed)) {
    store.set(path, structuredClone(value));
  }

  function matchesWhere(data, wheres) {
    return wheres.every(({ field, op, value }) => {
      let left = data[field];
      if (left && typeof left.toDate === 'function') left = left.toDate();
      if (left instanceof Date) left = left.getTime();
      let right = value;
      if (right instanceof Date) right = right.getTime();
      if (op === '>=') return left >= right;
      if (op === '<') return left < right;
      if (op === '==') return left === right;
      return true;
    });
  }

  function collection(name) {
    const prefix = `${name}/`;
    const docs = () =>
      [...store.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => ({
          id: k.slice(prefix.length),
          data: () => structuredClone(v)
        }));

    function buildQuery(wheres = [], order = null, lim = null) {
      return {
        where(field, op, value) {
          return buildQuery([...wheres, { field, op, value }], order, lim);
        },
        orderBy(field, dir = 'asc') {
          return buildQuery(wheres, { field, dir }, lim);
        },
        limit(n) {
          return buildQuery(wheres, order, n);
        },
        async get() {
          let rows = docs().filter((d) => matchesWhere(d.data(), wheres));
          if (order) {
            rows.sort((a, b) => {
              let av = a.data()[order.field];
              let bv = b.data()[order.field];
              if (av && typeof av.toDate === 'function') av = av.toDate();
              if (bv && typeof bv.toDate === 'function') bv = bv.toDate();
              const an = av instanceof Date ? av.getTime() : av;
              const bn = bv instanceof Date ? bv.getTime() : bv;
              return order.dir === 'desc' ? bn - an : an - bn;
            });
          }
          if (lim != null) rows = rows.slice(0, lim);
          return { docs: rows };
        }
      };
    }

    return {
      doc(id) {
        const path = `${name}/${id}`;
        return {
          id,
          async get() {
            if (!store.has(path)) return { exists: false, id, data: () => undefined };
            return { exists: true, id, data: () => structuredClone(store.get(path)) };
          },
          async set(data) {
            store.set(path, structuredClone(data));
          }
        };
      },
      where(field, op, value) {
        return buildQuery([{ field, op, value }]);
      },
      orderBy(field, dir = 'asc') {
        return buildQuery([], { field, dir });
      },
      limit(n) {
        return buildQuery([], null, n);
      },
      async get() {
        return buildQuery().get();
      }
    };
  }

  return { collection, _store: store };
}

function requireAdminFactory(mode) {
  return async function requireAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(
        createError('Authentication required', ERROR_CODES.UNAUTHORIZED, 401, {
          message: 'Admin access requires valid authentication token'
        })
      );
    }
    if (mode === 'forbidden') {
      return next(
        createError('Forbidden', ERROR_CODES.FORBIDDEN, 403, {
          message: 'Admin access required'
        })
      );
    }
    req.adminUser = { email: 'specifysai@gmail.com', uid: 'admin-1' };
    next();
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json());
  app.use('/api/admin/journey', router);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: {
        message: err.message,
        code: err.errorCode || err.code || 'ERROR',
        details: err.details
      }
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

async function request(base, path, { token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, { headers });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

describe('journey-report auth', () => {
  test('unauthenticated gets 401', async () => {
    const router = createJourneyReportRouter({
      requireAdmin: requireAdminFactory('ok'),
      getJourneyReport: async () => ({ success: true })
    });
    await withServer(router, async (base) => {
      const res = await request(base, '/api/admin/journey/report');
      assert.equal(res.status, 401);
      assert.equal(res.json.error.code, ERROR_CODES.UNAUTHORIZED);
    });
  });

  test('non-admin gets 403', async () => {
    const router = createJourneyReportRouter({
      requireAdmin: requireAdminFactory('forbidden'),
      getJourneyReport: async () => ({ success: true })
    });
    await withServer(router, async (base) => {
      const res = await request(base, '/api/admin/journey/report', { token: 'user-token' });
      assert.equal(res.status, 403);
      assert.equal(res.json.error.code, ERROR_CODES.FORBIDDEN);
    });
  });
});

describe('journey-report service via fixtures + truncation', () => {
  test('builds report from memory db and never leaks visitor ids', async () => {
    const seed = {};
    const events = [
      {
        eventId: 'e1',
        step: 'visit',
        occurredAt: new Date('2026-03-15T10:00:00.000Z'),
        visitorId: 'secret-visitor-aaa',
        trafficClass: 'human',
        device: 'mobile',
        source: 'google',
        medium: 'organic',
        campaign: '(none)',
        content: '(none)'
      },
      {
        eventId: 'e2',
        step: 'wizard_started',
        occurredAt: new Date('2026-03-15T11:00:00.000Z'),
        visitorId: 'secret-visitor-aaa',
        trafficClass: 'human',
        device: 'mobile',
        source: 'google',
        medium: 'organic'
      },
      {
        eventId: 'e3',
        step: 'visit',
        occurredAt: new Date('2026-03-15T10:05:00.000Z'),
        visitorId: 'bot-1',
        trafficClass: 'suspected_bot',
        device: 'desktop'
      }
    ];
    events.forEach((e) => {
      seed[`journey_events/${e.eventId}`] = e;
    });
    seed['spec_feedback/f1'] = {
      feedbackId: 'f1',
      occurredAt: new Date('2026-03-15T12:00:00.000Z'),
      visitorId: 'secret-visitor-aaa',
      uid: 'uid-x',
      text: 'פידבק בדיקה',
      specMode: 'preview',
      trafficClass: 'human'
    };

    const db = createMemoryDb(seed);
    const report = await getJourneyReport({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z'),
      db,
      trafficFilter: 'human'
    });

    assert.equal(report.success, true);
    assert.equal(report.traffic.totals.human, 1);
    assert.equal(report.traffic.totals.suspected_bot, 1);
    assert.equal(report.funnel[0].step, 'visit');
    assert.equal(report.funnel[0].count, 1);
    assert.equal(report.feedback[0].text, 'פידבק בדיקה');
    const blob = JSON.stringify(report);
    assert.equal(blob.includes('secret-visitor-aaa'), false);
    assert.equal(blob.includes('uid-x'), false);
    assert.equal(blob.includes('bot-1'), false);
  });

  test('truncation sets meta.truncated when over maxEvents', async () => {
    const seed = {};
    for (let i = 0; i < 5; i += 1) {
      seed[`journey_events/e${i}`] = {
        eventId: `e${i}`,
        step: 'visit',
        occurredAt: new Date(`2026-03-15T10:0${i}:00.000Z`),
        visitorId: `v${i}`,
        trafficClass: 'human',
        device: 'desktop'
      };
    }
    const db = createMemoryDb(seed);
    const report = await getJourneyReport({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z'),
      db,
      maxEvents: 3
    });
    assert.equal(report.meta.truncated, true);
    assert.equal(report.meta.scannedEvents, 3);
    assert.equal(report.meta.maxEvents, 3);
  });

  test('admin route returns fixture-backed report', async () => {
    const router = createJourneyReportRouter({
      requireAdmin: requireAdminFactory('ok'),
      now: () => new Date('2026-03-16T10:00:00.000Z'),
      getJourneyReport: (opts) =>
        getJourneyReport({
          ...opts,
          fixtureEvents: [
            {
              step: 'visit',
              occurredAt: new Date('2026-03-15T10:00:00.000Z'),
              visitorId: 'v1',
              trafficClass: 'human',
              device: 'desktop',
              source: 'direct',
              medium: '(none)'
            }
          ],
          fixtureFeedback: [],
          fixtureFirstDataAt: new Date('2026-03-15T10:00:00.000Z')
        })
    });

    await withServer(router, async (base) => {
      const res = await request(base, '/api/admin/journey/report?range=7', { token: 'admin' });
      assert.equal(res.status, 200);
      assert.equal(res.json.funnel[0].count, 1);
      assert.equal(res.json.meta.empty, false);
    });
  });

  test('MAX_EVENTS constant is bounded', () => {
    assert.ok(MAX_EVENTS <= 15000);
    assert.ok(MAX_EVENTS > 0);
  });
});
