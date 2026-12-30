/**
 * Journey report Firestore access + report composition.
 * Inject `db` for tests; production uses firebase-admin.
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

function getDb(dbOverride) {
  if (dbOverride) return dbOverride;
  const { db } = require('./firebase-admin');
  return db;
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
 * Query journey_events in [from, toExclusive). Caps at maxEvents+1 to detect truncation.
 */
async function queryJourneyEvents(db, { from, toExclusive, maxEvents = MAX_EVENTS } = {}) {
  const col = db.collection(COLLECTIONS.journeyEvents);
  let query = col.orderBy('occurredAt', 'asc');

  if (from) {
    query = query.where('occurredAt', '>=', from);
  }
  if (toExclusive) {
    query = query.where('occurredAt', '<', toExclusive);
  }
  query = query.limit(maxEvents + 1);

  const snap = await query.get();
  const docs = snap.docs || [];
  const truncated = docs.length > maxEvents;
  const sliced = truncated ? docs.slice(0, maxEvents) : docs;
  const events = sliced.map(mapJourneyDoc);
  return { events, truncated, scannedEvents: events.length };
}

async function queryEarliestEventAt(db) {
  const snap = await db
    .collection(COLLECTIONS.journeyEvents)
    .orderBy('occurredAt', 'asc')
    .limit(1)
    .get();
  const docs = snap.docs || [];
  if (!docs.length) return null;
  const mapped = mapJourneyDoc(docs[0]);
  return eventOccurredAt(mapped);
}

async function queryFeedback(db, { from, toExclusive, maxFeedback = MAX_FEEDBACK } = {}) {
  let query = db
    .collection(COLLECTIONS.specFeedback)
    .orderBy('occurredAt', 'desc')
    .limit(maxFeedback);

  // Prefer range filter when possible; fall back to post-filter if composite index missing in tests
  if (from && toExclusive) {
    try {
      const snap = await db
        .collection(COLLECTIONS.specFeedback)
        .where('occurredAt', '>=', from)
        .where('occurredAt', '<', toExclusive)
        .orderBy('occurredAt', 'desc')
        .limit(maxFeedback)
        .get();
      return (snap.docs || []).map(mapFeedbackDoc);
    } catch (err) {
      logger.warn(
        { err: err.message },
        '[journey-report] feedback ranged query failed; falling back to recent list'
      );
    }
  }

  const snap = await query.get();
  const items = (snap.docs || []).map(mapFeedbackDoc);
  if (!from && !toExclusive) return items;
  const fromMs = from ? from.getTime() : null;
  const toMs = toExclusive ? toExclusive.getTime() : null;
  return items.filter((item) => {
    const at = toDate(item.occurredAt);
    if (!at) return false;
    const t = at.getTime();
    if (fromMs != null && t < fromMs) return false;
    if (toMs != null && t >= toMs) return false;
    return true;
  });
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
    /** Test hook: skip Firestore and use provided events/feedback */
    fixtureEvents = null,
    fixtureFeedback = null,
    fixtureFirstDataAt = undefined
  } = options;

  const range = resolveJerusalemRange({ preset, from, to, now });
  const db = getDb(dbOverride);

  let events;
  let truncated;
  let scannedEvents;
  let firstDataAt;

  if (Array.isArray(fixtureEvents)) {
    events = fixtureEvents.filter((e) => {
      const at = eventOccurredAt(e);
      if (!at) return false;
      return at.getTime() >= range.from.getTime() && at.getTime() < range.toExclusive.getTime();
    });
    truncated = false;
    scannedEvents = events.length;
    firstDataAt =
      fixtureFirstDataAt !== undefined
        ? fixtureFirstDataAt
        : fixtureEvents.reduce((min, e) => {
            const at = eventOccurredAt(e);
            if (!at) return min;
            if (!min || at < min) return at;
            return min;
          }, null);
  } else {
    const result = await queryJourneyEvents(db, {
      from: range.from,
      toExclusive: range.toExclusive,
      maxEvents
    });
    events = result.events;
    truncated = result.truncated;
    scannedEvents = result.scannedEvents;
    firstDataAt = await queryEarliestEventAt(db);
  }

  let feedback;
  if (Array.isArray(fixtureFeedback)) {
    feedback = fixtureFeedback;
  } else {
    feedback = await queryFeedback(db, {
      from: range.from,
      toExclusive: range.toExclusive,
      maxFeedback
    });
  }

  return buildReport({
    events,
    feedback,
    range,
    trafficFilter: trafficFilter === 'all' ? 'all' : 'human',
    firstDataAt,
    truncated,
    scannedEvents,
    maxEvents,
    now
  });
}

module.exports = {
  getJourneyReport,
  queryJourneyEvents,
  queryFeedback,
  queryEarliestEventAt,
  mapJourneyDoc,
  mapFeedbackDoc
};
