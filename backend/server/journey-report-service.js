/**
 * Journey report Firestore access + report composition.
 *
 * Query plan (GitHub Actions does NOT deploy Firestore indexes):
 * Prefer automatic single-field indexes only.
 *
 * | Query | Fields | Composite needed? |
 * |-------|--------|-------------------|
 * | Range events in window | occurredAt >= from, < toExclusive, orderBy occurredAt asc, limit | NO (single-field occurredAt) |
 * | Earliest event | orderBy occurredAt asc, limit 1 | NO |
 * | Range feedback | occurredAt >= from, < toExclusive, orderBy occurredAt desc, limit | NO (single-field occurredAt) |
 * | Filter by trafficClass | in-memory after fetch | NO |
 * | step + occurredAt (unused) | Track A composite exists if ever needed | YES if used |
 *
 * Do NOT add composite indexes that are only a single field plus __name__ — Firestore
 * creates those automatically and rejects them on deploy ("this index is not necessary").
 *
 * On query/index failure: return dataUnavailable + queryError; never fake empty zeros.
 */

const { logger } = require('./logger');
const {
  COLLECTIONS,
  MAX_EVENTS,
  MAX_FEEDBACK
} = require('./journey-report-constants');
const {
  resolveJerusalemRange,
  buildReport,
  toDate,
  eventOccurredAt
} = require('./journey-report-math');

const QUERY_PLAN = Object.freeze({
  eventsInRange: {
    id: 'eventsInRange',
    description: 'journey_events where occurredAt in [from, toExclusive) orderBy occurredAt asc',
    compositeIndexRequired: false,
    reliesOn: 'automatic single-field index on occurredAt'
  },
  earliestEvent: {
    id: 'earliestEvent',
    description: 'journey_events orderBy occurredAt asc limit 1',
    compositeIndexRequired: false,
    reliesOn: 'automatic single-field index on occurredAt'
  },
  feedbackInRange: {
    id: 'feedbackInRange',
    description: 'spec_feedback where occurredAt in [from, toExclusive) orderBy occurredAt desc',
    compositeIndexRequired: false,
    reliesOn: 'automatic single-field index on occurredAt'
  }
});

function getDb(dbOverride) {
  if (dbOverride) return dbOverride;
  const { db } = require('./firebase-admin');
  return db;
}

function isIndexOrQueryError(err) {
  const msg = String(err?.message || err || '');
  const code = err?.code;
  return (
    code === 9 ||
    code === 'failed-precondition' ||
    /requires an index|FAILED_PRECONDITION|index/i.test(msg)
  );
}

function mapJourneyDoc(doc) {
  const data = typeof doc.data === 'function' ? doc.data() : doc;
  const id = doc.id || data.eventId || null;
  return {
    eventId: data.eventId || id,
    step: data.step,
    occurredAt: data.occurredAt,
    clientAt: data.clientAt || null,
    visitorId: data.visitorId || null,
    sessionId: data.sessionId || null,
    uid: data.uid || null,
    trafficClass: data.trafficClass || 'human',
    classReason: data.classReason || null,
    page: data.page || null,
    device: data.device || null,
    country: data.country || null,
    source: data.source || null,
    medium: data.medium || null,
    campaign: data.campaign || null,
    content: data.content || null,
    referrerHost: data.referrerHost || null,
    meta: data.meta || null
  };
}

function mapFeedbackDoc(doc) {
  const data = typeof doc.data === 'function' ? doc.data() : doc;
  return {
    feedbackId: data.feedbackId || doc.id || null,
    occurredAt: data.occurredAt,
    visitorId: data.visitorId || null,
    uid: data.uid || null,
    trafficClass: data.trafficClass || 'human',
    text: data.text || '',
    specMode: data.specMode || null
  };
}

/**
 * Query journey_events in [from, toExclusive) via single-field occurredAt only.
 */
async function queryJourneyEvents(db, { from, toExclusive, maxEvents = MAX_EVENTS } = {}) {
  let query = db.collection(COLLECTIONS.journeyEvents).orderBy('occurredAt', 'asc');
  if (from) query = query.where('occurredAt', '>=', from);
  if (toExclusive) query = query.where('occurredAt', '<', toExclusive);
  query = query.limit(maxEvents + 1);

  const snap = await query.get();
  const docs = snap.docs || [];
  const truncated = docs.length > maxEvents;
  const sliced = truncated ? docs.slice(0, maxEvents) : docs;
  return {
    events: sliced.map(mapJourneyDoc),
    truncated,
    scannedEvents: sliced.length,
    query: QUERY_PLAN.eventsInRange
  };
}

async function queryEarliestEventAt(db) {
  const snap = await db
    .collection(COLLECTIONS.journeyEvents)
    .orderBy('occurredAt', 'asc')
    .limit(1)
    .get();
  const docs = snap.docs || [];
  if (!docs.length) return { at: null, query: QUERY_PLAN.earliestEvent };
  return { at: eventOccurredAt(mapJourneyDoc(docs[0])), query: QUERY_PLAN.earliestEvent };
}

async function queryFeedback(db, { from, toExclusive, maxFeedback = MAX_FEEDBACK } = {}) {
  let query = db.collection(COLLECTIONS.specFeedback).orderBy('occurredAt', 'desc');
  if (from) query = query.where('occurredAt', '>=', from);
  if (toExclusive) query = query.where('occurredAt', '<', toExclusive);
  query = query.limit(maxFeedback);

  const snap = await query.get();
  return {
    items: (snap.docs || []).map(mapFeedbackDoc),
    query: QUERY_PLAN.feedbackInRange
  };
}

function unavailableReport({ range, trafficFilter, queryError, indexRequired, failedQuery }) {
  return {
    success: false,
    dataUnavailable: true,
    meta: {
      timezone: range?.timezone || 'Asia/Jerusalem',
      range: {
        preset: range?.preset || null,
        fromDay: range?.fromDay || null,
        toDay: range?.toDay || null,
        from: range?.from?.toISOString?.() || null,
        toExclusive: range?.toExclusive?.toISOString?.() || null
      },
      empty: false,
      dataUnavailable: true,
      queryError: queryError || 'query_failed',
      indexRequired: Boolean(indexRequired),
      failedQuery: failedQuery || null,
      queryPlan: QUERY_PLAN,
      trafficFilter,
      // Do not invent zeros — UI must show the error, not an empty funnel.
      firstDataAt: null,
      firstDataDay: null
    },
    traffic: null,
    funnel: null,
    productUsage: null,
    sources: null,
    devices: null,
    daily: null,
    goals: null,
    feedback: null
  };
}

/**
 * Build the full admin journey report for a resolved range.
 */
async function getJourneyReport(options = {}) {
  const {
    preset = '7',
    from,
    to,
    trafficFilter = 'human',
    now = new Date(),
    db: dbOverride = null,
    maxEvents = MAX_EVENTS,
    maxFeedback = MAX_FEEDBACK,
    fixtureEvents = null,
    fixtureFeedback = null,
    fixtureFirstDataAt = undefined
  } = options;

  const range = resolveJerusalemRange({ preset, from, to, now });
  const filter = trafficFilter === 'all' ? 'all' : 'human';

  if (Array.isArray(fixtureEvents)) {
    const events = fixtureEvents.filter((e) => {
      const at = eventOccurredAt(e);
      if (!at) return false;
      return at.getTime() >= range.from.getTime() && at.getTime() < range.toExclusive.getTime();
    });
    const firstDataAt =
      fixtureFirstDataAt !== undefined
        ? fixtureFirstDataAt
        : fixtureEvents.reduce((min, e) => {
            const at = eventOccurredAt(e);
            if (!at) return min;
            if (!min || at < min) return at;
            return min;
          }, null);
    const report = buildReport({
      events,
      feedback: Array.isArray(fixtureFeedback) ? fixtureFeedback : [],
      range,
      trafficFilter: filter,
      firstDataAt,
      truncated: false,
      scannedEvents: events.length,
      maxEvents,
      now
    });
    report.meta.queryPlan = QUERY_PLAN;
    report.meta.dataUnavailable = false;
    return report;
  }

  const db = getDb(dbOverride);
  const queriesUsed = [];

  try {
    const result = await queryJourneyEvents(db, {
      from: range.from,
      toExclusive: range.toExclusive,
      maxEvents
    });
    queriesUsed.push({ ...result.query, ok: true });

    let firstDataAt = null;
    try {
      const earliest = await queryEarliestEventAt(db);
      queriesUsed.push({ ...earliest.query, ok: true });
      firstDataAt = earliest.at;
    } catch (err) {
      queriesUsed.push({
        ...QUERY_PLAN.earliestEvent,
        ok: false,
        error: err.message
      });
      throw err;
    }

    let feedback = [];
    try {
      const fb = await queryFeedback(db, {
        from: range.from,
        toExclusive: range.toExclusive,
        maxFeedback
      });
      queriesUsed.push({ ...fb.query, ok: true });
      feedback = fb.items;
    } catch (err) {
      queriesUsed.push({
        ...QUERY_PLAN.feedbackInRange,
        ok: false,
        error: err.message
      });
      throw err;
    }

    const report = buildReport({
      events: result.events,
      feedback,
      range,
      trafficFilter: filter,
      firstDataAt,
      truncated: result.truncated,
      scannedEvents: result.scannedEvents,
      maxEvents,
      now
    });
    report.meta.queryPlan = QUERY_PLAN;
    report.meta.queriesUsed = queriesUsed;
    report.meta.dataUnavailable = false;
    return report;
  } catch (err) {
    logger.error(
      { err: err.message, stack: err.stack },
      '[journey-report] Firestore query failed'
    );
    const failed =
      queriesUsed.find((q) => q.ok === false) || QUERY_PLAN.eventsInRange;
    return unavailableReport({
      range,
      trafficFilter: filter,
      queryError: err.message || 'Firestore query failed',
      indexRequired: isIndexOrQueryError(err) || Boolean(failed.compositeIndexRequired),
      failedQuery: {
        ...failed,
        compositeIndexRequired: Boolean(failed.compositeIndexRequired),
        note: failed.compositeIndexRequired
          ? 'This query needs a composite index that may not be deployed yet (CI does not deploy indexes).'
          : 'This query is designed for automatic single-field indexes; failure may mean Firestore is unreachable or rules blocked the read.'
      }
    });
  }
}

module.exports = {
  getJourneyReport,
  queryJourneyEvents,
  queryFeedback,
  queryEarliestEventAt,
  mapJourneyDoc,
  mapFeedbackDoc,
  QUERY_PLAN,
  unavailableReport
};
