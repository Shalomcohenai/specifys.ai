/**
 * Pure journey-report aggregation (no I/O).
 * Unit-tested for funnel maths, uniqueness, out-of-order, TZ day edges, filtering.
 */

const { fromZonedTime, toZonedTime } = require('date-fns-tz');
const {
  TIMEZONE,
  TRAFFIC_CLASSES,
  MAIN_PATH_STEPS,
  PRODUCT_USAGE_STEPS,
  INITIAL_GOALS,
  SMALL_SAMPLE_THRESHOLD,
  METHODOLOGY
} = require('./journey-report-constants');

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === 'function') {
    try {
      const d = value.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object' && typeof value._seconds === 'number') {
    return new Date(value._seconds * 1000 + Math.floor((value._nanoseconds || 0) / 1e6));
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function jerusalemDayKey(dateInput) {
  const date = toDate(dateInput);
  if (!date) return null;
  const z = toZonedTime(date, TIMEZONE);
  const y = z.getFullYear();
  const m = String(z.getMonth() + 1).padStart(2, '0');
  const d = String(z.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Start of a Jerusalem calendar day as UTC Date. */
function jerusalemDayStart(dayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    throw new Error(`Invalid day key: ${dayKey}`);
  }
  return fromZonedTime(`${dayKey}T00:00:00.000`, TIMEZONE);
}

/** Exclusive end (= start of next Jerusalem calendar day). */
function jerusalemDayEndExclusive(dayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    throw new Error(`Invalid day key: ${dayKey}`);
  }
  const [y, m, d] = dayKey.split('-').map(Number);
  // Civil calendar +1 day (month lengths handled by Date.UTC)
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return fromZonedTime(`${ny}-${nm}-${nd}T00:00:00.000`, TIMEZONE);
}

/**
 * Resolve a date range in Asia/Jerusalem calendar days.
 * Presets 7/14/30 are inclusive of today (Jerusalem).
 * Custom uses from/to day keys inclusive.
 */
function resolveJerusalemRange({ preset, from, to, now = new Date() } = {}) {
  const todayKey = jerusalemDayKey(now);
  const p = String(preset || '7');

  if (p === 'custom') {
    const fromKey = typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from)
      ? from
      : jerusalemDayKey(from) || todayKey;
    const toKey = typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to)
      ? to
      : jerusalemDayKey(to) || todayKey;
    if (fromKey > toKey) {
      throw new Error('from must be on or before to');
    }
    return {
      preset: 'custom',
      fromDay: fromKey,
      toDay: toKey,
      from: jerusalemDayStart(fromKey),
      toExclusive: jerusalemDayEndExclusive(toKey),
      timezone: TIMEZONE
    };
  }

  const days = p === '14' ? 14 : p === '30' ? 30 : 7;
  const end = jerusalemDayStart(todayKey);
  const z = toZonedTime(end, TIMEZONE);
  z.setDate(z.getDate() - (days - 1));
  const fromKey = `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;

  return {
    preset: String(days),
    fromDay: fromKey,
    toDay: todayKey,
    from: jerusalemDayStart(fromKey),
    toExclusive: jerusalemDayEndExclusive(todayKey),
    timezone: TIMEZONE
  };
}

function eventOccurredAt(event) {
  return toDate(event?.occurredAt) || toDate(event?.clientAt);
}

function normalizeTrafficClass(value) {
  const v = String(value || '').toLowerCase();
  if (TRAFFIC_CLASSES.includes(v)) return v;
  return 'human';
}

function filterEventsByTraffic(events, trafficFilter = 'human') {
  const list = Array.isArray(events) ? events : [];
  if (trafficFilter === 'all') return list.slice();
  const want = normalizeTrafficClass(trafficFilter);
  return list.filter((e) => normalizeTrafficClass(e.trafficClass) === want);
}

function trafficTotals(events) {
  const totals = { human: 0, suspected_bot: 0, internal: 0, raw: 0 };
  const visitors = {
    human: new Set(),
    suspected_bot: new Set(),
    internal: new Set(),
    raw: new Set()
  };
  for (const e of events || []) {
    const cls = normalizeTrafficClass(e.trafficClass);
    const vid = e.visitorId || null;
    if (vid) {
      visitors[cls].add(vid);
      visitors.raw.add(vid);
    } else {
      totals[cls] += 0;
    }
  }
  totals.human = visitors.human.size;
  totals.suspected_bot = visitors.suspected_bot.size;
  totals.internal = visitors.internal.size;
  totals.raw = visitors.raw.size;
  return totals;
}

function uniqueVisitorsForStep(events, step) {
  const set = new Set();
  for (const e of events || []) {
    if (e.step === step && e.visitorId) set.add(e.visitorId);
  }
  return set;
}

function cappedRate(current, previous) {
  if (!previous || previous <= 0) return null;
  const raw = (current / previous) * 100;
  return Math.min(100, Math.round(raw * 10) / 10);
}

function buildMainPathFunnel(events) {
  const counts = {};
  const sets = {};
  for (const step of MAIN_PATH_STEPS) {
    sets[step] = uniqueVisitorsForStep(events, step);
    counts[step] = sets[step].size;
  }

  const steps = MAIN_PATH_STEPS.map((step, index) => {
    const count = counts[step];
    const prevStep = index === 0 ? null : MAIN_PATH_STEPS[index - 1];
    const prevCount = prevStep ? counts[prevStep] : null;
    const rateFromPrevious = index === 0 ? null : cappedRate(count, prevCount);
    const dropOffCount =
      index === 0 || prevCount == null ? null : Math.max(0, prevCount - count);
    const dropOffRate =
      index === 0 || prevCount == null || prevCount <= 0
        ? null
        : Math.min(100, Math.round((dropOffCount / prevCount) * 1000) / 10);

    return {
      step,
      count,
      rateFromPrevious,
      dropOffCount,
      dropOffRate
    };
  });

  return { steps, methodology: METHODOLOGY };
}

function buildProductUsage(events) {
  const visitCount = uniqueVisitorsForStep(events, 'visit').size;
  return PRODUCT_USAGE_STEPS.map((step) => {
    const count = uniqueVisitorsForStep(events, step).size;
    return {
      step,
      count,
      rateFromVisit: cappedRate(count, visitCount)
    };
  });
}

function sourceKey(event) {
  const source = event.source || '(direct)';
  const medium = event.medium || '(none)';
  const campaign = event.campaign || '(none)';
  const content = event.content || '(none)';
  return `${source}\u0000${medium}\u0000${campaign}\u0000${content}`;
}

function buildSourcesTable(events) {
  const buckets = new Map();

  function ensure(key) {
    if (!buckets.has(key)) {
      const [source, medium, campaign, content] = key.split('\u0000');
      buckets.set(key, {
        source,
        medium,
        campaign,
        content,
        visitors: new Set(),
        specs: new Set(),
        signups: new Set(),
        payments: new Set()
      });
    }
    return buckets.get(key);
  }

  // Attribute every visitor's funnel to the source of their first visit in range.
  // Visitors with later steps but no visit fall back to that event's own source fields.
  const firstVisitSource = new Map();
  const ordered = [...(events || [])].sort((a, b) => {
    const at = eventOccurredAt(a)?.getTime() || 0;
    const bt = eventOccurredAt(b)?.getTime() || 0;
    return at - bt;
  });

  for (const e of ordered) {
    if (e.step !== 'visit' || !e.visitorId) continue;
    if (!firstVisitSource.has(e.visitorId)) {
      firstVisitSource.set(e.visitorId, sourceKey(e));
    }
  }

  for (const e of ordered) {
    if (!e.visitorId) continue;
    const key = firstVisitSource.get(e.visitorId) || sourceKey(e);
    const b = ensure(key);
    if (e.step === 'visit') b.visitors.add(e.visitorId);
    if (e.step === 'spec_generated') b.specs.add(e.visitorId);
    if (e.step === 'signup_completed') b.signups.add(e.visitorId);
    if (e.step === 'payment_completed') b.payments.add(e.visitorId);
  }

  return [...buckets.values()]
    .map((b) => ({
      source: b.source,
      medium: b.medium,
      campaign: b.campaign,
      content: b.content,
      visitors: b.visitors.size,
      specs: b.specs.size,
      signups: b.signups.size,
      payments: b.payments.size
    }))
    .filter((r) => r.visitors > 0 || r.specs > 0 || r.signups > 0 || r.payments > 0)
    .sort((a, b) => b.visitors - a.visitors || b.specs - a.specs);
}

function buildDeviceSplit(events) {
  const devices = { mobile: new Set(), desktop: new Set(), tablet: new Set(), unknown: new Set() };
  for (const e of events || []) {
    if (!e.visitorId || e.step !== 'visit') continue;
    const d = String(e.device || 'unknown').toLowerCase();
    if (d === 'mobile' || d === 'desktop' || d === 'tablet') devices[d].add(e.visitorId);
    else devices.unknown.add(e.visitorId);
  }
  return {
    mobile: devices.mobile.size,
    desktop: devices.desktop.size,
    tablet: devices.tablet.size,
    unknown: devices.unknown.size
  };
}

function eachJerusalemDay(fromDay, toDay) {
  const days = [];
  let key = fromDay;
  while (key <= toDay) {
    days.push(key);
    const end = jerusalemDayEndExclusive(key);
    key = jerusalemDayKey(end);
  }
  return days;
}

function buildDailyTrend(events, fromDay, toDay) {
  const dayKeys = eachJerusalemDay(fromDay, toDay);
  const byDay = new Map(
    dayKeys.map((k) => [
      k,
      {
        day: k,
        visitors: new Set(),
        wizard_starts: new Set(),
        specs: new Set(),
        signups: new Set(),
        payments: new Set()
      }
    ])
  );

  for (const e of events || []) {
    if (!e.visitorId) continue;
    const at = eventOccurredAt(e);
    const day = jerusalemDayKey(at);
    if (!day || !byDay.has(day)) continue;
    const bucket = byDay.get(day);
    if (e.step === 'visit') bucket.visitors.add(e.visitorId);
    if (e.step === 'wizard_started') bucket.wizard_starts.add(e.visitorId);
    if (e.step === 'spec_generated') bucket.specs.add(e.visitorId);
    if (e.step === 'signup_completed') bucket.signups.add(e.visitorId);
    if (e.step === 'payment_completed') bucket.payments.add(e.visitorId);
  }

  return dayKeys.map((k) => {
    const b = byDay.get(k);
    return {
      day: k,
      visitors: b.visitors.size,
      wizard_starts: b.wizard_starts.size,
      specs: b.specs.size,
      signups: b.signups.size,
      payments: b.payments.size
    };
  });
}

/**
 * Progress against initial 14-day goals from the first measurement day.
 */
function buildGoalsProgress(allHumanEvents, firstDataAt, now = new Date()) {
  const targets = INITIAL_GOALS.targets;
  if (!firstDataAt) {
    return {
      label: 'initial',
      windowDays: INITIAL_GOALS.windowDays,
      firstDataDay: null,
      windowFromDay: null,
      windowToDay: null,
      targets: { ...targets },
      actual: { visitors: 0, wizard_starts: 0, generated_specs: 0, signups: 0 },
      progress: { visitors: 0, wizard_starts: 0, generated_specs: 0, signups: 0 }
    };
  }

  const firstDay = jerusalemDayKey(firstDataAt);
  const start = jerusalemDayStart(firstDay);
  const z = toZonedTime(start, TIMEZONE);
  z.setDate(z.getDate() + (INITIAL_GOALS.windowDays - 1));
  const windowToDay = `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
  const windowEndExclusive = jerusalemDayEndExclusive(windowToDay);
  const nowMs = (toDate(now) || new Date()).getTime();
  const endMs = Math.min(windowEndExclusive.getTime(), nowMs);

  const inWindow = (allHumanEvents || []).filter((e) => {
    const at = eventOccurredAt(e);
    if (!at) return false;
    const t = at.getTime();
    return t >= start.getTime() && t < endMs;
  });

  const actual = {
    visitors: uniqueVisitorsForStep(inWindow, 'visit').size,
    wizard_starts: uniqueVisitorsForStep(inWindow, 'wizard_started').size,
    generated_specs: uniqueVisitorsForStep(inWindow, 'spec_generated').size,
    signups: uniqueVisitorsForStep(inWindow, 'signup_completed').size
  };

  const progress = {
    visitors: Math.min(100, Math.round((actual.visitors / targets.visitors) * 1000) / 10),
    wizard_starts: Math.min(100, Math.round((actual.wizard_starts / targets.wizard_starts) * 1000) / 10),
    generated_specs: Math.min(100, Math.round((actual.generated_specs / targets.generated_specs) * 1000) / 10),
    signups: Math.min(100, Math.round((actual.signups / targets.signups) * 1000) / 10)
  };

  return {
    label: 'initial',
    windowDays: INITIAL_GOALS.windowDays,
    firstDataDay: firstDay,
    windowFromDay: firstDay,
    windowToDay,
    targets: { ...targets },
    actual,
    progress
  };
}

function sanitizeFeedbackList(items, { limit = 100 } = {}) {
  const list = Array.isArray(items) ? items : [];
  return list.slice(0, limit).map((item) => ({
    occurredAt: toDate(item.occurredAt)?.toISOString() || null,
    text: String(item.text || '').slice(0, 2000),
    specMode: item.specMode ? String(item.specMode) : null
    // intentionally omit feedbackId, visitorId, uid, trafficClass details that identify people
  }));
}

function buildReport({
  events,
  feedback = [],
  range,
  trafficFilter = 'human',
  firstDataAt = null,
  truncated = false,
  scannedEvents = 0,
  maxEvents = 15000,
  now = new Date()
} = {}) {
  const allEvents = Array.isArray(events) ? events : [];
  const totals = trafficTotals(allEvents);
  const filtered = filterEventsByTraffic(allEvents, trafficFilter);
  const visitCount = uniqueVisitorsForStep(filtered, 'visit').size;
  const humanEvents = filterEventsByTraffic(allEvents, 'human');
  const resolvedFirst =
    firstDataAt ||
    allEvents.reduce((min, e) => {
      const at = eventOccurredAt(e);
      if (!at) return min;
      if (!min || at < min) return at;
      return min;
    }, null);

  const funnel = buildMainPathFunnel(filtered);
  const empty = scannedEvents === 0 && filtered.length === 0 && !resolvedFirst;

  return {
    success: true,
    meta: {
      timezone: TIMEZONE,
      range: {
        preset: range?.preset || null,
        fromDay: range?.fromDay || null,
        toDay: range?.toDay || null,
        from: range?.from?.toISOString?.() || null,
        toExclusive: range?.toExclusive?.toISOString?.() || null
      },
      firstDataAt: resolvedFirst ? (toDate(resolvedFirst)?.toISOString() || null) : null,
      firstDataDay: resolvedFirst ? jerusalemDayKey(resolvedFirst) : null,
      truncated: Boolean(truncated),
      scannedEvents,
      maxEvents,
      empty,
      emptyMessage: empty
        ? 'measurement_not_collected'
        : null,
      smallSample: visitCount > 0 && visitCount < SMALL_SAMPLE_THRESHOLD,
      smallSampleThreshold: SMALL_SAMPLE_THRESHOLD,
      methodology: METHODOLOGY,
      trafficFilter
    },
    traffic: {
      activeFilter: trafficFilter,
      totals
    },
    funnel: funnel.steps,
    productUsage: buildProductUsage(filtered),
    sources: buildSourcesTable(filtered),
    devices: buildDeviceSplit(filtered),
    daily: buildDailyTrend(filtered, range?.fromDay, range?.toDay),
    goals: buildGoalsProgress(humanEvents, resolvedFirst, now),
    feedback: sanitizeFeedbackList(feedback)
  };
}

module.exports = {
  toDate,
  jerusalemDayKey,
  jerusalemDayStart,
  jerusalemDayEndExclusive,
  resolveJerusalemRange,
  eventOccurredAt,
  normalizeTrafficClass,
  filterEventsByTraffic,
  trafficTotals,
  uniqueVisitorsForStep,
  cappedRate,
  buildMainPathFunnel,
  buildProductUsage,
  buildSourcesTable,
  buildDeviceSplit,
  buildDailyTrend,
  buildGoalsProgress,
  sanitizeFeedbackList,
  buildReport
};
