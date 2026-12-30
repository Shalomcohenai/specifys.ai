/**
 * Run: node --test backend/server/journey-report-math.test.js
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  jerusalemDayKey,
  jerusalemDayStart,
  jerusalemDayEndExclusive,
  resolveJerusalemRange,
  resolvePersons,
  trafficTotals,
  roundRate,
  buildMainPathFunnel,
  buildProductUsage,
  buildSourcesTable,
  buildDeviceSplit,
  buildDailyTrend,
  buildGoalsProgress,
  sanitizeFeedbackList,
  buildReport,
  filterPeopleByTraffic
} = require('./journey-report-math');
const { SMALL_SAMPLE_THRESHOLD, METHODOLOGY_HE } = require('./journey-report-constants');

function ev(partial) {
  return {
    visitorId: 'v1',
    trafficClass: 'human',
    device: 'desktop',
    source: 'google',
    medium: 'cpc',
    campaign: 'brand',
    content: 'ad1',
    ...partial
  };
}

describe('Jerusalem day edges', () => {
  test('day key uses Asia/Jerusalem across UTC midnight', () => {
    const utc = new Date('2026-03-15T22:30:00.000Z');
    assert.equal(jerusalemDayKey(utc), '2026-03-16');
  });

  test('day start/end exclusive bracket a full Jerusalem day', () => {
    const start = jerusalemDayStart('2026-03-16');
    const end = jerusalemDayEndExclusive('2026-03-16');
    assert.equal(jerusalemDayKey(start), '2026-03-16');
    assert.equal(jerusalemDayKey(end), '2026-03-17');
    assert.ok(end.getTime() > start.getTime());
    assert.equal(jerusalemDayKey(new Date(end.getTime() - 1)), '2026-03-16');
  });

  test('7-day preset is inclusive of today in Jerusalem', () => {
    const now = new Date('2026-03-16T10:00:00.000Z');
    const range = resolveJerusalemRange({ preset: '7', now });
    assert.equal(range.toDay, '2026-03-16');
    assert.equal(range.fromDay, '2026-03-10');
  });

  test('custom range rejects inverted bounds', () => {
    assert.throws(
      () => resolveJerusalemRange({ preset: 'custom', from: '2026-03-20', to: '2026-03-10' }),
      /from must be on or before to/
    );
  });
});

describe('person resolution — payments via uid', () => {
  test('payment srv_* joins visitor via uid and inherits source/device/traffic', () => {
    const events = [
      ev({
        visitorId: 'client_abc',
        uid: null,
        step: 'visit',
        source: 'newsletter',
        medium: 'email',
        campaign: 'weekly',
        content: 'c1',
        device: 'mobile',
        trafficClass: 'human',
        occurredAt: '2026-03-10T08:00:00.000Z'
      }),
      ev({
        visitorId: 'client_abc',
        uid: 'user_1',
        step: 'signup_completed',
        source: 'newsletter',
        medium: 'email',
        device: 'mobile',
        trafficClass: 'human',
        occurredAt: '2026-03-10T09:00:00.000Z'
      }),
      ev({
        visitorId: 'srv_order99',
        uid: 'user_1',
        step: 'payment_completed',
        source: null,
        medium: null,
        campaign: null,
        content: null,
        device: 'desktop',
        trafficClass: 'human',
        occurredAt: '2026-03-10T10:00:00.000Z'
      })
    ];

    const { people, unlinkedPayments } = resolvePersons(events);
    assert.equal(unlinkedPayments.length, 0);
    assert.equal(people.length, 1);
    const person = people[0];
    assert.equal(person.uid, 'user_1');
    assert.ok(person.steps.has('visit'));
    assert.ok(person.steps.has('payment_completed'));
    assert.equal(person.source, 'newsletter');
    assert.equal(person.medium, 'email');
    assert.equal(person.device, 'mobile');
    assert.equal(person.trafficClass, 'human');

    const totals = trafficTotals(events);
    assert.equal(totals.raw, 1);
    assert.equal(totals.unlinkedPayments, 0);

    const sources = buildSourcesTable(people, unlinkedPayments);
    const row = sources.find((s) => s.source === 'newsletter');
    assert.equal(row.visitors, 1);
    assert.equal(row.payments, 1);
    assert.equal(sources.some((s) => s.source === 'unlinked'), false);
  });

  test('unlinked payment is never a new visitor', () => {
    const events = [
      ev({
        visitorId: 'client_x',
        step: 'visit',
        occurredAt: '2026-03-10T08:00:00.000Z'
      }),
      ev({
        visitorId: 'srv_orphan',
        uid: 'unknown_uid',
        step: 'payment_completed',
        source: null,
        medium: null,
        device: 'desktop',
        trafficClass: 'human',
        occurredAt: '2026-03-10T11:00:00.000Z'
      })
    ];

    const { people, unlinkedPayments } = resolvePersons(events);
    assert.equal(people.length, 1);
    assert.equal(people[0].steps.has('payment_completed'), false);
    assert.equal(unlinkedPayments.length, 1);

    const totals = trafficTotals(events);
    assert.equal(totals.raw, 1);
    assert.equal(totals.unlinkedPayments, 1);

    const sources = buildSourcesTable(people, unlinkedPayments);
    assert.equal(sources.find((s) => s.source === 'unlinked').payments, 1);
    assert.equal(
      sources.filter((s) => s.source !== 'unlinked').reduce((n, r) => n + r.payments, 0),
      0
    );
  });

  test('internal uid makes linked payment internal', () => {
    const events = [
      ev({
        visitorId: 'client_int',
        uid: 'admin_uid',
        step: 'visit',
        trafficClass: 'internal',
        device: 'desktop',
        source: 'direct',
        medium: '(none)',
        occurredAt: '2026-03-10T08:00:00.000Z'
      }),
      ev({
        visitorId: 'srv_pay1',
        uid: 'admin_uid',
        step: 'payment_completed',
        trafficClass: 'human',
        occurredAt: '2026-03-10T09:00:00.000Z'
      })
    ];
    const { people } = resolvePersons(events);
    assert.equal(people.length, 1);
    assert.equal(people[0].trafficClass, 'internal');
    assert.ok(people[0].steps.has('payment_completed'));

    const humans = filterPeopleByTraffic(people, 'human');
    assert.equal(humans.length, 0);
  });
});

describe('cohort main path (no rate cap)', () => {
  test('direct signups inflate total but not cohort rate', () => {
    // Old bug: 2 wizard starts + 5 direct signups → independent sets showed "100%".
    // Cohort: rate uses people who completed every earlier step; totals show side paths.
    const events = [];
    for (let i = 0; i < 2; i += 1) {
      events.push(
        ev({
          visitorId: `w${i}`,
          uid: `uw${i}`,
          step: 'visit',
          occurredAt: '2026-03-10T08:00:00.000Z'
        }),
        ev({
          visitorId: `w${i}`,
          uid: `uw${i}`,
          step: 'wizard_started',
          occurredAt: '2026-03-10T09:00:00.000Z'
        }),
        ev({
          visitorId: `w${i}`,
          uid: `uw${i}`,
          step: 'spec_generated',
          occurredAt: '2026-03-10T09:30:00.000Z'
        }),
        ev({
          visitorId: `w${i}`,
          uid: `uw${i}`,
          step: 'signup_completed',
          occurredAt: '2026-03-10T10:00:00.000Z'
        })
      );
    }
    for (let i = 0; i < 5; i += 1) {
      events.push(
        ev({
          visitorId: `s${i}`,
          uid: `u_s${i}`,
          step: 'signup_completed',
          occurredAt: '2026-03-10T10:00:00.000Z',
          source: 'direct',
          medium: '(none)'
        })
      );
    }

    const { people } = resolvePersons(events);
    const { steps } = buildMainPathFunnel(people);
    const byStep = Object.fromEntries(steps.map((s) => [s.step, s]));

    assert.equal(byStep.wizard_started.cohort, 2);
    assert.equal(byStep.wizard_started.total, 2);

    // Cohort signup = 2 (full path); total = 7 (2 path + 5 direct)
    assert.equal(byStep.signup_completed.cohort, 2);
    assert.equal(byStep.signup_completed.total, 7);
    // Rate from previous cohort (spec=2) → 2/2 = 100, NOT 7/2
    assert.equal(byStep.signup_completed.rateFromPrevious, 100);
    assert.ok(byStep.signup_completed.rateFromPrevious <= 100);

    // Pure direct-signup-only case: cohort 0, total 5, rate null when prev cohort is 0
    const onlyDirect = [];
    for (let i = 0; i < 5; i += 1) {
      onlyDirect.push(
        ev({
          visitorId: `d${i}`,
          uid: `ud${i}`,
          step: 'signup_completed',
          occurredAt: '2026-03-10T10:00:00.000Z'
        })
      );
    }
    onlyDirect.push(
      ev({ visitorId: 'wonly', step: 'visit', occurredAt: '2026-03-10T08:00:00.000Z' }),
      ev({ visitorId: 'wonly', step: 'wizard_started', occurredAt: '2026-03-10T09:00:00.000Z' })
    );
    const directPeople = resolvePersons(onlyDirect).people;
    const directFunnel = buildMainPathFunnel(directPeople).steps;
    const signup = directFunnel.find((s) => s.step === 'signup_completed');
    assert.equal(signup.total, 5);
    assert.equal(signup.cohort, 0);
    // Previous cohort step is spec_generated (=0) → rate is null, never a fake 100%
    assert.equal(signup.rateFromPrevious, null);
  });

  test('cohort requires all earlier steps; order of arrival does not matter', () => {
    const events = [
      ev({ visitorId: 'a', step: 'wizard_started', occurredAt: '2026-03-10T09:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-10T10:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'spec_generated', occurredAt: '2026-03-10T11:00:00.000Z' }),
      ev({ visitorId: 'a', uid: 'ua', step: 'signup_completed', occurredAt: '2026-03-10T12:00:00.000Z' }),
      ev({
        visitorId: 'srv_1',
        uid: 'ua',
        step: 'payment_completed',
        occurredAt: '2026-03-10T13:00:00.000Z'
      })
    ];
    const { people } = resolvePersons(events);
    const { steps } = buildMainPathFunnel(people);
    const pay = steps.find((s) => s.step === 'payment_completed');
    assert.equal(pay.cohort, 1);
    assert.equal(pay.total, 1);
    assert.equal(pay.rateFromPrevious, 100);
  });

  test('roundRate does not artificially cap below true ratio when cohort-safe', () => {
    assert.equal(roundRate(1, 2), 50);
    assert.equal(roundRate(0, 2), 0);
    assert.equal(roundRate(2, 2), 100);
  });
});

describe('product usage, sources, devices, daily, goals', () => {
  test('product usage counts people and rates from visit', () => {
    const events = [
      ev({ visitorId: 'a', step: 'visit' }),
      ev({ visitorId: 'b', step: 'visit' }),
      ev({ visitorId: 'a', step: 'ask_ai_used' })
    ];
    const { people } = resolvePersons(events);
    const usage = buildProductUsage(people);
    const ask = usage.find((u) => u.step === 'ask_ai_used');
    assert.equal(ask.count, 1);
    assert.equal(ask.rateFromVisit, 50);
  });

  test('device split uses resolved first-touch device', () => {
    const events = [
      ev({ visitorId: 'a', step: 'visit', device: 'mobile' }),
      ev({ visitorId: 'b', step: 'visit', device: 'desktop' })
    ];
    const { people } = resolvePersons(events);
    const devices = buildDeviceSplit(people);
    assert.equal(devices.mobile, 1);
    assert.equal(devices.desktop, 1);
  });

  test('daily trend buckets by Jerusalem day using people', () => {
    const events = [
      ev({
        visitorId: 'a',
        step: 'visit',
        occurredAt: '2026-03-15T22:30:00.000Z'
      }),
      ev({
        visitorId: 'b',
        step: 'visit',
        occurredAt: '2026-03-15T10:00:00.000Z'
      })
    ];
    const { people } = resolvePersons(events);
    const daily = buildDailyTrend(people, '2026-03-15', '2026-03-16');
    assert.equal(daily[0].visitors, 1);
    assert.equal(daily[1].visitors, 1);
  });

  test('goals progress from first data day', () => {
    const first = new Date('2026-03-01T08:00:00.000Z');
    const events = [
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-01T08:00:00.000Z' }),
      ev({ visitorId: 'b', step: 'visit', occurredAt: '2026-03-02T08:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'wizard_started', occurredAt: '2026-03-02T09:00:00.000Z' })
    ];
    const { people } = resolvePersons(events);
    const goals = buildGoalsProgress(people, first, new Date('2026-03-10T12:00:00.000Z'));
    assert.equal(goals.label, 'initial');
    assert.equal(goals.actual.visitors, 2);
    assert.equal(goals.actual.wizard_starts, 1);
  });

  test('feedback strips ids', () => {
    const list = sanitizeFeedbackList([
      {
        feedbackId: 'fb1',
        visitorId: 'secret',
        uid: 'uid-1',
        text: 'אהבתי',
        occurredAt: '2026-03-10T12:00:00.000Z',
        specMode: 'preview'
      }
    ]);
    assert.equal(list[0].text, 'אהבתי');
    assert.equal(list[0].visitorId, undefined);
  });

  test('empty report + small sample + Hebrew methodology', () => {
    const range = resolveJerusalemRange({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z')
    });
    const empty = buildReport({
      events: [],
      range,
      scannedEvents: 0,
      firstDataAt: null
    });
    assert.equal(empty.meta.empty, true);
    assert.match(empty.meta.methodologyHe || METHODOLOGY_HE, /קבוצה/);

    const events = Array.from({ length: 5 }, (_, i) =>
      ev({
        visitorId: `v${i}`,
        step: 'visit',
        occurredAt: '2026-03-15T10:00:00.000Z'
      })
    );
    const report = buildReport({
      events,
      range,
      scannedEvents: 5,
      firstDataAt: events[0].occurredAt
    });
    assert.equal(report.meta.smallSample, true);
    assert.equal(report.meta.smallSampleThreshold, SMALL_SAMPLE_THRESHOLD);
    assert.equal(report.funnel[0].cohort, 5);
    assert.equal(report.funnel[0].total, 5);
  });
});
