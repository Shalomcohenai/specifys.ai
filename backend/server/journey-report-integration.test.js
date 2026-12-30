/**
 * Integration: Track A writers → Track B report.
 * Run: node --test backend/server/journey-report-integration.test.js
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  recordJourneyEvent,
  recordSpecFeedback,
  recordPaymentCompleted
} = require('./journey/journey-service');
const { getJourneyReport, QUERY_PLAN } = require('./journey-report-service');

function toMillis(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value === 'object' && typeof value._seconds === 'number') {
    return value._seconds * 1000;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/**
 * Memory Firestore that supports occurredAt range + orderBy (single-field shape).
 */
function createRangeMemoryDb(seed = {}) {
  const store = new Map();
  for (const [path, value] of Object.entries(seed)) {
    store.set(path, structuredClone(value));
  }

  function matches(data, wheres) {
    return wheres.every(({ field, op, value }) => {
      const left = toMillis(data[field]) ?? data[field];
      const right = toMillis(value) ?? value;
      if (op === '>=') return left >= right;
      if (op === '>') return left > right;
      if (op === '<=') return left <= right;
      if (op === '<') return left < right;
      if (op === '==') return left === right;
      return true;
    });
  }

  function collection(name) {
    const prefix = `${name}/`;
    const docs = () =>
      [...store.entries()]
        .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
        .map(([k, v]) => ({
          id: k.slice(prefix.length),
          exists: true,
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
          let rows = docs().filter((d) => matches(d.data(), wheres));
          if (order) {
            rows.sort((a, b) => {
              const an = toMillis(a.data()[order.field]) ?? 0;
              const bn = toMillis(b.data()[order.field]) ?? 0;
              return order.dir === 'desc' ? bn - an : an - bn;
            });
          }
          if (lim != null) rows = rows.slice(0, lim);
          return { docs: rows, empty: rows.length === 0, size: rows.length };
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
          },
          async create(data) {
            if (store.has(path)) {
              const err = new Error('already exists');
              err.code = 6;
              throw err;
            }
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

describe('journey report integration with Track A writers', () => {
  test('QUERY_PLAN documents single-field queries (no composite required)', () => {
    assert.equal(QUERY_PLAN.eventsInRange.compositeIndexRequired, false);
    assert.equal(QUERY_PLAN.earliestEvent.compositeIndexRequired, false);
    assert.equal(QUERY_PLAN.feedbackInRange.compositeIndexRequired, false);
  });

  test('recordJourneyEvent + feedback + payment_completed → report via uid join', async () => {
    const db = createRangeMemoryDb();
    const now = new Date('2026-03-16T12:00:00.000Z');

    await recordJourneyEvent(
      {
        eventId: 'e_visit_aaaa',
        step: 'visit',
        visitorId: 'v_client01',
        sessionId: 's_client01',
        clientAt: '2026-03-15T08:00:00.000Z',
        page: '/',
        device: 'mobile',
        source: 'newsletter',
        medium: 'email',
        campaign: 'weekly',
        content: 'hero'
      },
      { db, now: () => new Date('2026-03-15T08:00:00.000Z') }
    );

    await recordJourneyEvent(
      {
        eventId: 'e_wiz_aaaaaa',
        step: 'wizard_started',
        visitorId: 'v_client01',
        sessionId: 's_client01',
        clientAt: '2026-03-15T09:00:00.000Z',
        page: '/pages/new-spec.html',
        device: 'mobile',
        source: 'newsletter',
        medium: 'email'
      },
      { db, now: () => new Date('2026-03-15T09:00:00.000Z') }
    );

    await recordJourneyEvent(
      {
        eventId: 'e_spec_aaaaa',
        step: 'spec_generated',
        visitorId: 'v_client01',
        sessionId: 's_client01',
        uid: 'user_buyer_1',
        clientAt: '2026-03-15T10:00:00.000Z',
        page: '/pages/spec-v2.html',
        device: 'mobile',
        meta: { persisted: true }
      },
      { db, now: () => new Date('2026-03-15T10:00:00.000Z') }
    );

    await recordJourneyEvent(
      {
        eventId: 'e_signup_aaa',
        step: 'signup_completed',
        visitorId: 'v_client01',
        sessionId: 's_client01',
        uid: 'user_buyer_1',
        clientAt: '2026-03-15T11:00:00.000Z',
        page: '/pages/auth.html',
        device: 'mobile'
      },
      { db, now: () => new Date('2026-03-15T11:00:00.000Z') }
    );

    const pay = await recordPaymentCompleted(
      {
        orderId: 'ord_abc99',
        uid: 'user_buyer_1',
        testMode: false,
        productKey: 'pro',
        page: '/pages/pricing.html'
      },
      { db, now: () => new Date('2026-03-15T12:00:00.000Z') }
    );
    assert.equal(pay.ok, true);
    const payDoc = db._store.get('journey_events/pay_ord_abc99');
    assert.ok(payDoc);
    assert.equal(payDoc.step, 'payment_completed');
    assert.equal(payDoc.visitorId, 'srv_ord_abc99');
    assert.equal(payDoc.uid, 'user_buyer_1');
    assert.equal(payDoc.trafficClass, 'human');
    assert.equal(payDoc.source, null);

    await recordSpecFeedback(
      {
        feedbackId: 'f_feedback1',
        visitorId: 'v_client01',
        uid: 'user_buyer_1',
        text: 'המפרט היה ברור',
        specMode: 'preview'
      },
      { db, now: () => new Date('2026-03-15T13:00:00.000Z') }
    );

    // Unlinked payment (no matching uid journey)
    await recordPaymentCompleted(
      {
        orderId: 'ord_orphan1',
        uid: 'nobody_here',
        testMode: false
      },
      { db, now: () => new Date('2026-03-15T14:00:00.000Z') }
    );

    const report = await getJourneyReport({
      preset: '7',
      now,
      db,
      trafficFilter: 'human'
    });

    assert.equal(report.success, true);
    assert.equal(report.meta.dataUnavailable, false);
    assert.equal(report.meta.queryPlan.eventsInRange.compositeIndexRequired, false);

    const blob = JSON.stringify(report);
    assert.equal(blob.includes('v_client01'), false);
    assert.equal(blob.includes('user_buyer_1'), false);
    assert.equal(blob.includes('srv_ord'), false);

    const visit = report.funnel.find((s) => s.step === 'visit');
    const payStep = report.funnel.find((s) => s.step === 'payment_completed');
    assert.equal(visit.cohort, 1);
    assert.equal(payStep.cohort, 1);
    assert.equal(payStep.total, 1);

    assert.equal(report.traffic.totals.unlinkedPayments, 1);
    const unlinkedRow = report.sources.find((s) => s.source === 'unlinked');
    assert.equal(unlinkedRow.payments, 1);

    const newsletter = report.sources.find((s) => s.source === 'newsletter');
    assert.ok(newsletter);
    assert.equal(newsletter.payments, 1);
    assert.equal(newsletter.visitors, 1);

    assert.equal(report.devices.mobile, 1);
    assert.equal(report.feedback.length, 1);
    assert.equal(report.feedback[0].text, 'המפרט היה ברור');
    assert.equal(report.feedback[0].specMode, 'preview');
  });

  test('query failure returns dataUnavailable — not zeroed funnel', async () => {
    const brokenDb = {
      collection() {
        return {
          orderBy() {
            return this;
          },
          where() {
            return this;
          },
          limit() {
            return this;
          },
          async get() {
            const err = new Error(
              'The query requires an index. You can create it here: https://console.firebase.google.com'
            );
            err.code = 9;
            throw err;
          }
        };
      }
    };

    const report = await getJourneyReport({
      preset: '7',
      now: new Date('2026-03-16T12:00:00.000Z'),
      db: brokenDb
    });

    assert.equal(report.success, false);
    assert.equal(report.dataUnavailable, true);
    assert.equal(report.meta.dataUnavailable, true);
    assert.equal(report.meta.indexRequired, true);
    assert.equal(report.funnel, null);
    assert.equal(report.traffic, null);
    assert.match(report.meta.queryError, /index|requires/i);
  });
});
