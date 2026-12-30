/**
 * Pure journey-report aggregation (no I/O).
 * Person resolution via uid + cohort main-path funnel.
 */

const { fromZonedTime, toZonedTime } = require('date-fns-tz');
const {
  TIMEZONE,
  TRAFFIC_CLASSES,
  MAIN_PATH_STEPS,
  PRODUCT_USAGE_STEPS,
  INITIAL_GOALS,
  SMALL_SAMPLE_THRESHOLD,
  METHODOLOGY,
  METHODOLOGY_HE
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

function jerusalemDayStart(dayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    throw new Error(`Invalid day key: ${dayKey}`);
  }
  return fromZonedTime(`${dayKey}T00:00:00.000`, TIMEZONE);
}

function jerusalemDayEndExclusive(dayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    throw new Error(`Invalid day key: ${dayKey}`);
  }
  const [y, m, d] = dayKey.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return fromZonedTime(`${ny}-${nm}-${nd}T00:00:00.000`, TIMEZONE);
}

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

function isServerVisitorId(visitorId) {
  return typeof visitorId === 'string' && visitorId.startsWith('srv_');
}

function trafficClassRank(cls) {
  if (cls === 'internal') return 3;
  if (cls === 'suspected_bot') return 2;
  return 1;
}

function mergeTrafficClass(a, b) {
  return trafficClassRank(a) >= trafficClassRank(b) ? a : b;
}

function sourceKeyFromFields(fields) {
  const source = fields?.source || '(direct)';
  const medium = fields?.medium || '(none)';
  const campaign = fields?.campaign || '(none)';
  const content = fields?.content || '(none)';
  return `${source}\u0000${medium}\u0000${campaign}\u0000${content}`;
}

function parseSourceKey(key) {
  const [source, medium, campaign, content] = String(key).split('\u0000');
  return { source, medium, campaign, content };
}

function roundRate(current, previous) {
  if (!previous || previous <= 0) return null;
  return Math.round((current / previous) * 1000) / 10;
}

/** Union-find helpers */
function ufFind(parent, x) {
  if (parent.get(x) !== x) parent.set(x, ufFind(parent, parent.get(x)));
  return parent.get(x);
}

function ufUnion(parent, a, b) {
  const ra = ufFind(parent, a);
  const rb = ufFind(parent, b);
  if (ra !== rb) parent.set(rb, ra);
}

/**
 * Resolve raw events into people (uid-joined visitorIds) and unlinked payments.
 *
 * A payment is linked only when its uid appears on at least one non-server visitorId
 * (client journey). Otherwise it is unlinked — never a new visitor.
 */
function resolvePersons(events) {
  const list = Array.isArray(events) ? events : [];
  const parent = new Map();

  function ensureNode(id) {
    if (!parent.has(id)) parent.set(id, id);
  }

  const uidToVids = new Map();
  const vidMeta = new Map(); // visitorId → { hasClientVid, uids: Set, events: [] }

  for (const e of list) {
    const vid = e.visitorId ? String(e.visitorId) : null;
    if (!vid) continue;
    ensureNode(vid);
    if (!vidMeta.has(vid)) {
      vidMeta.set(vid, { client: !isServerVisitorId(vid), uids: new Set(), events: [] });
    }
    const meta = vidMeta.get(vid);
    meta.events.push(e);
    if (!isServerVisitorId(vid)) meta.client = true;

    const uid = e.uid ? String(e.uid).trim() : null;
    if (uid) {
      meta.uids.add(uid);
      if (!uidToVids.has(uid)) uidToVids.set(uid, new Set());
      uidToVids.get(uid).add(vid);
    }
  }

  // Union visitorIds that share a uid
  for (const vids of uidToVids.values()) {
    const arr = [...vids];
    for (let i = 1; i < arr.length; i += 1) {
      ufUnion(parent, arr[0], arr[i]);
    }
  }

  // Group visitorIds by root
  const clusters = new Map();
  for (const vid of parent.keys()) {
    const root = ufFind(parent, vid);
    if (!clusters.has(root)) clusters.set(root, new Set());
    clusters.get(root).add(vid);
  }

  const people = [];
  const unlinkedPayments = [];

  for (const vids of clusters.values()) {
    const clusterEvents = [];
    let hasClientVisitor = false;
    const uids = new Set();
    for (const vid of vids) {
      const meta = vidMeta.get(vid);
      if (!meta) continue;
      if (meta.client) hasClientVisitor = true;
      for (const u of meta.uids) uids.add(u);
      clusterEvents.push(...meta.events);
    }

    const paymentOnly =
      clusterEvents.length > 0 &&
      clusterEvents.every((e) => e.step === 'payment_completed');

    // Unlinked: payment cluster with no client visitorId in the uid join
    if (!hasClientVisitor && paymentOnly) {
      for (const e of clusterEvents) {
        if (e.step !== 'payment_completed') continue;
        unlinkedPayments.push({
          occurredAt: eventOccurredAt(e),
          trafficClass: normalizeTrafficClass(e.trafficClass),
          uid: e.uid ? String(e.uid) : null
        });
      }
      continue;
    }

    if (!hasClientVisitor && !clusterEvents.some((e) => e.step !== 'payment_completed')) {
      // Defensive: no client journey → treat payment events as unlinked
      for (const e of clusterEvents) {
        if (e.step === 'payment_completed') {
          unlinkedPayments.push({
            occurredAt: eventOccurredAt(e),
            trafficClass: normalizeTrafficClass(e.trafficClass),
            uid: e.uid ? String(e.uid) : null
          });
        }
      }
      continue;
    }

    const steps = new Set();
    const stepDays = new Map(); // step → Set of jerusalem day keys
    let trafficClass = 'human';
    let firstTouch = null;

    const ordered = [...clusterEvents].sort((a, b) => {
      const at = eventOccurredAt(a)?.getTime() || 0;
      const bt = eventOccurredAt(b)?.getTime() || 0;
      return at - bt;
    });

    for (const e of ordered) {
      trafficClass = mergeTrafficClass(trafficClass, normalizeTrafficClass(e.trafficClass));
      if (e.step) {
        steps.add(e.step);
        const day = jerusalemDayKey(eventOccurredAt(e));
        if (day) {
          if (!stepDays.has(e.step)) stepDays.set(e.step, new Set());
          stepDays.get(e.step).add(day);
        }
      }
    }

    // First-touch: earliest client visit; else earliest non-srv event
    const clientEvents = ordered.filter((e) => e.visitorId && !isServerVisitorId(e.visitorId));
    const firstVisit = clientEvents.find((e) => e.step === 'visit') || null;
    const firstClient = firstVisit || clientEvents[0] || null;
    if (firstClient) {
      firstTouch = {
        source: firstClient.source || null,
        medium: firstClient.medium || null,
        campaign: firstClient.campaign || null,
        content: firstClient.content || null,
        device: firstClient.device || null,
        fromStep: firstClient.step || null
      };
    }
    const uid = uids.size ? [...uids][0] : null;
    const canonicalVid = [...vids].find((v) => !isServerVisitorId(v)) || [...vids][0];
    const personId = uid ? `uid:${uid}` : `vid:${canonicalVid}`;

    people.push({
      personId,
      uid,
      visitorIds: [...vids],
      steps,
      stepDays,
      trafficClass,
      source: firstTouch?.source || null,
      medium: firstTouch?.medium || null,
      campaign: firstTouch?.campaign || null,
      content: firstTouch?.content || null,
      device: firstTouch?.device || null
    });
  }

  return { people, unlinkedPayments };
}

function filterPeopleByTraffic(people, trafficFilter = 'human') {
  if (trafficFilter === 'all') return people.slice();
  const want = normalizeTrafficClass(trafficFilter);
  return people.filter((p) => normalizeTrafficClass(p.trafficClass) === want);
}

function filterUnlinkedByTraffic(unlinked, trafficFilter = 'human') {
  if (trafficFilter === 'all') return unlinked.slice();
  const want = normalizeTrafficClass(trafficFilter);
  return unlinked.filter((p) => normalizeTrafficClass(p.trafficClass) === want);
}

function trafficTotalsFromPeople(people, unlinkedPayments) {
  const totals = {
    human: 0,
    suspected_bot: 0,
    internal: 0,
    raw: people.length,
    unlinkedPayments: unlinkedPayments.length
  };
  for (const p of people) {
    const cls = normalizeTrafficClass(p.trafficClass);
    totals[cls] += 1;
  }
  return totals;
}

function peopleWithStep(people, step) {
  return people.filter((p) => p.steps.has(step));
}

/**
 * Cohort: person must have every main-path step up to and including `stepIndex`.
 */
function peopleInCohortThrough(people, stepIndex) {
  const required = MAIN_PATH_STEPS.slice(0, stepIndex + 1);
  return people.filter((p) => required.every((s) => p.steps.has(s)));
}

function buildMainPathFunnel(people) {
  const steps = MAIN_PATH_STEPS.map((step, index) => {
    const cohortPeople = peopleInCohortThrough(people, index);
    const totalPeople = peopleWithStep(people, step);
    const cohort = cohortPeople.length;
    const total = totalPeople.length;
    const prevCohort =
      index === 0 ? null : peopleInCohortThrough(people, index - 1).length;
    const rateFromPrevious = index === 0 ? null : roundRate(cohort, prevCohort);
    const dropOffCount =
      index === 0 || prevCohort == null ? null : Math.max(0, prevCohort - cohort);
    const dropOffRate =
      index === 0 || prevCohort == null ? null : roundRate(dropOffCount, prevCohort);

    return {
      step,
      cohort,
      total,
      /** @deprecated use cohort — kept for older fixtures during transition */
      count: cohort,
      rateFromPrevious,
      dropOffCount,
      dropOffRate
    };
  });

  return { steps, methodology: METHODOLOGY };
}

function buildProductUsage(people) {
  const visitCount = peopleWithStep(people, 'visit').length;
  return PRODUCT_USAGE_STEPS.map((step) => {
    const count = peopleWithStep(people, step).length;
    return {
      step,
      count,
      rateFromVisit: roundRate(count, visitCount)
    };
  });
}

function buildSourcesTable(people, unlinkedPayments = []) {
  const buckets = new Map();

  function ensure(key) {
    if (!buckets.has(key)) {
      const parsed = parseSourceKey(key);
      buckets.set(key, {
        ...parsed,
        visitors: new Set(),
        specs: new Set(),
        signups: new Set(),
        payments: new Set()
      });
    }
    return buckets.get(key);
  }

  for (const p of people) {
    const key = sourceKeyFromFields(p);
    const b = ensure(key);
    if (p.steps.has('visit')) b.visitors.add(p.personId);
    if (p.steps.has('spec_generated')) b.specs.add(p.personId);
    if (p.steps.has('signup_completed')) b.signups.add(p.personId);
    if (p.steps.has('payment_completed')) b.payments.add(p.personId);
  }

  const rows = [...buckets.values()]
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

  if (unlinkedPayments.length) {
    rows.push({
      source: 'unlinked',
      medium: '(none)',
      campaign: '(none)',
      content: '(none)',
      visitors: 0,
      specs: 0,
      signups: 0,
      payments: unlinkedPayments.length
    });
  }

  return rows;
}

function buildDeviceSplit(people) {
  const devices = { mobile: new Set(), desktop: new Set(), tablet: new Set(), unknown: new Set() };
  for (const p of people) {
    if (!p.steps.has('visit')) continue;
    const d = String(p.device || 'unknown').toLowerCase();
    if (d === 'mobile' || d === 'desktop' || d === 'tablet') devices[d].add(p.personId);
    else devices.unknown.add(p.personId);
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

function buildDailyTrend(people, fromDay, toDay) {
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

  const stepMap = {
    visit: 'visitors',
    wizard_started: 'wizard_starts',
    spec_generated: 'specs',
    signup_completed: 'signups',
    payment_completed: 'payments'
  };

  for (const p of people) {
    for (const [step, field] of Object.entries(stepMap)) {
      const days = p.stepDays?.get(step);
      if (!days) continue;
      for (const day of days) {
        if (!byDay.has(day)) continue;
        byDay.get(day)[field].add(p.personId);
      }
    }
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

function buildGoalsProgress(people, firstDataAt, now = new Date()) {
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
  const endDay = jerusalemDayKey(new Date(endMs - 1));

  const dayInWindow = (day) => day && day >= firstDay && day <= (endDay || windowToDay);

  // Goals use human people only (caller typically passes human-filtered list)
  const humanPeople = people.filter((p) => normalizeTrafficClass(p.trafficClass) === 'human');

  function countStepInWindow(step) {
    let n = 0;
    for (const p of humanPeople) {
      const days = p.stepDays?.get(step);
      if (!days) continue;
      for (const d of days) {
        if (dayInWindow(d)) {
          n += 1;
          break;
        }
      }
    }
    return n;
  }

  const actual = {
    visitors: countStepInWindow('visit'),
    wizard_starts: countStepInWindow('wizard_started'),
    generated_specs: countStepInWindow('spec_generated'),
    signups: countStepInWindow('signup_completed')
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
  const resolved = resolvePersons(allEvents);
  const totals = trafficTotalsFromPeople(resolved.people, resolved.unlinkedPayments);
  const filteredPeople = filterPeopleByTraffic(resolved.people, trafficFilter);
  const filteredUnlinked = filterUnlinkedByTraffic(resolved.unlinkedPayments, trafficFilter);

  const visitCount = peopleWithStep(filteredPeople, 'visit').length;
  const humanPeople = filterPeopleByTraffic(resolved.people, 'human');

  const resolvedFirst =
    firstDataAt ||
    allEvents.reduce((min, e) => {
      const at = eventOccurredAt(e);
      if (!at) return min;
      if (!min || at < min) return at;
      return min;
    }, null);

  const funnel = buildMainPathFunnel(filteredPeople);
  const empty =
    scannedEvents === 0 &&
    filteredPeople.length === 0 &&
    filteredUnlinked.length === 0 &&
    !resolvedFirst;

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
      firstDataAt: resolvedFirst ? toDate(resolvedFirst)?.toISOString() || null : null,
      firstDataDay: resolvedFirst ? jerusalemDayKey(resolvedFirst) : null,
      truncated: Boolean(truncated),
      scannedEvents,
      maxEvents,
      empty,
      emptyMessage: empty ? 'measurement_not_collected' : null,
      smallSample: visitCount > 0 && visitCount < SMALL_SAMPLE_THRESHOLD,
      smallSampleThreshold: SMALL_SAMPLE_THRESHOLD,
      methodology: METHODOLOGY,
      methodologyHe: METHODOLOGY_HE,
      trafficFilter,
      unlinkedPayments: filteredUnlinked.length
    },
    traffic: {
      activeFilter: trafficFilter,
      totals
    },
    funnel: funnel.steps,
    productUsage: buildProductUsage(filteredPeople),
    sources: buildSourcesTable(filteredPeople, filteredUnlinked),
    devices: buildDeviceSplit(filteredPeople),
    daily: buildDailyTrend(filteredPeople, range?.fromDay, range?.toDay),
    goals: buildGoalsProgress(humanPeople, resolvedFirst, now),
    feedback: sanitizeFeedbackList(feedback)
  };
}

// Legacy helpers kept for tests that still pass raw events through thin wrappers
function filterEventsByTraffic(events, trafficFilter = 'human') {
  const list = Array.isArray(events) ? events : [];
  if (trafficFilter === 'all') return list.slice();
  const want = normalizeTrafficClass(trafficFilter);
  return list.filter((e) => normalizeTrafficClass(e.trafficClass) === want);
}

function uniqueVisitorsForStep(events, step) {
  const { people } = resolvePersons(events);
  return new Set(peopleWithStep(people, step).map((p) => p.personId));
}

function cappedRate(current, previous) {
  if (!previous || previous <= 0) return null;
  const raw = (current / previous) * 100;
  return Math.min(100, Math.round(raw * 10) / 10);
}

function trafficTotals(events) {
  const { people, unlinkedPayments } = resolvePersons(events);
  return trafficTotalsFromPeople(people, unlinkedPayments);
}

module.exports = {
  toDate,
  jerusalemDayKey,
  jerusalemDayStart,
  jerusalemDayEndExclusive,
  resolveJerusalemRange,
  eventOccurredAt,
  normalizeTrafficClass,
  isServerVisitorId,
  resolvePersons,
  filterPeopleByTraffic,
  filterEventsByTraffic,
  trafficTotals,
  trafficTotalsFromPeople,
  uniqueVisitorsForStep,
  peopleWithStep,
  peopleInCohortThrough,
  cappedRate,
  roundRate,
  buildMainPathFunnel,
  buildProductUsage,
  buildSourcesTable,
  buildDeviceSplit,
  buildDailyTrend,
  buildGoalsProgress,
  sanitizeFeedbackList,
  buildReport
};
