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
  filterEventsByTraffic,
  trafficTotals,
  cappedRate,
  buildMainPathFunnel,
  buildProductUsage,
  buildSourcesTable,
  buildDeviceSplit,
  buildDailyTrend,
  buildGoalsProgress,
  sanitizeFeedbackList,
  buildReport
} = require('./journey-report-math');
const { SMALL_SAMPLE_THRESHOLD } = require('./journey-report-constants');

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
    // 2026-03-15 22:30 UTC = 2026-03-16 00:30 IST (UTC+2 in March)
    const utc = new Date('2026-03-15T22:30:00.000Z');
    assert.equal(jerusalemDayKey(utc), '2026-03-16');
  });

  test('day start/end exclusive bracket a full Jerusalem day', () => {
    const start = jerusalemDayStart('2026-03-16');
    const end = jerusalemDayEndExclusive('2026-03-16');
    assert.equal(jerusalemDayKey(start), '2026-03-16');
    assert.equal(jerusalemDayKey(end), '2026-03-17');
    assert.ok(end.getTime() > start.getTime());
    // Instant just before end is still 16th
    assert.equal(jerusalemDayKey(new Date(end.getTime() - 1)), '2026-03-16');
  });

  test('7-day preset is inclusive of today in Jerusalem', () => {
    const now = new Date('2026-03-16T10:00:00.000Z'); // IST afternoon
    const range = resolveJerusalemRange({ preset: '7', now });
    assert.equal(range.toDay, '2026-03-16');
    assert.equal(range.fromDay, '2026-03-10');
    assert.equal(range.preset, '7');
  });

  test('custom range rejects inverted bounds', () => {
    assert.throws(
      () => resolveJerusalemRange({ preset: 'custom', from: '2026-03-20', to: '2026-03-10' }),
      /from must be on or before to/
    );
  });
});

describe('traffic filtering', () => {
  test('defaults to human and exposes class totals', () => {
    const events = [
      ev({ visitorId: 'h1', trafficClass: 'human', step: 'visit' }),
      ev({ visitorId: 'b1', trafficClass: 'suspected_bot', step: 'visit' }),
      ev({ visitorId: 'i1', trafficClass: 'internal', step: 'visit' }),
      ev({ visitorId: 'h2', trafficClass: 'human', step: 'visit' })
    ];
    const totals = trafficTotals(events);
    assert.deepEqual(totals, { human: 2, suspected_bot: 1, internal: 1, raw: 4 });
    assert.equal(filterEventsByTraffic(events, 'human').length, 2);
    assert.equal(filterEventsByTraffic(events, 'all').length, 4);
  });
});

describe('funnel maths + uniqueness + out-of-order', () => {
  test('counts unique visitors per step', () => {
    const events = [
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-10T08:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-10T09:00:00.000Z' }),
      ev({ visitorId: 'b', step: 'visit', occurredAt: '2026-03-10T08:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'wizard_started', occurredAt: '2026-03-10T10:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'spec_generated', occurredAt: '2026-03-10T11:00:00.000Z' }),
      ev({ visitorId: 'c', step: 'signup_completed', occurredAt: '2026-03-10T12:00:00.000Z' })
    ];
    const { steps } = buildMainPathFunnel(events);
    const byStep = Object.fromEntries(steps.map((s) => [s.step, s]));
    assert.equal(byStep.visit.count, 2);
    assert.equal(byStep.wizard_started.count, 1);
    assert.equal(byStep.spec_generated.count, 1);
    assert.equal(byStep.signup_completed.count, 1);
    assert.equal(byStep.payment_completed.count, 0);
    assert.equal(byStep.wizard_started.rateFromPrevious, 50);
    assert.equal(byStep.wizard_started.dropOffCount, 1);
  });

  test('out-of-order later step never produces rate above 100%', () => {
    // wizard without visit → wizard count > visit count
    const events = [
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-10T08:00:00.000Z' }),
      ev({ visitorId: 'b', step: 'wizard_started', occurredAt: '2026-03-10T09:00:00.000Z' }),
      ev({ visitorId: 'c', step: 'wizard_started', occurredAt: '2026-03-10T09:30:00.000Z' })
    ];
    const { steps } = buildMainPathFunnel(events);
    const wizard = steps.find((s) => s.step === 'wizard_started');
    assert.equal(wizard.count, 2);
    assert.equal(steps[0].count, 1);
    assert.equal(wizard.rateFromPrevious, 100);
    assert.equal(wizard.dropOffCount, 0);
    assert.ok(wizard.rateFromPrevious <= 100);
  });

  test('cappedRate never exceeds 100', () => {
    assert.equal(cappedRate(5, 2), 100);
    assert.equal(cappedRate(1, 2), 50);
    assert.equal(cappedRate(1, 0), null);
  });
});

describe('product usage, sources, devices, daily', () => {
  test('product usage is unordered and rates from visit', () => {
    const events = [
      ev({ visitorId: 'a', step: 'visit' }),
      ev({ visitorId: 'b', step: 'visit' }),
      ev({ visitorId: 'a', step: 'ask_ai_used' }),
      ev({ visitorId: 'a', step: 'workspace_opened' })
    ];
    const usage = buildProductUsage(events);
    const ask = usage.find((u) => u.step === 'ask_ai_used');
    assert.equal(ask.count, 1);
    assert.equal(ask.rateFromVisit, 50);
  });

  test('sources table aggregates visitors/specs/signups/payments', () => {
    const events = [
      ev({
        visitorId: 'a',
        step: 'visit',
        source: 'google',
        medium: 'cpc',
        campaign: 'x',
        content: 'y',
        occurredAt: '2026-03-10T08:00:00.000Z'
      }),
      ev({
        visitorId: 'a',
        step: 'spec_generated',
        source: 'google',
        medium: 'cpc',
        campaign: 'x',
        content: 'y',
        occurredAt: '2026-03-10T09:00:00.000Z'
      }),
      ev({
        visitorId: 'b',
        step: 'visit',
        source: 'newsletter',
        medium: 'email',
        campaign: '(none)',
        content: '(none)',
        occurredAt: '2026-03-10T08:00:00.000Z'
      })
    ];
    const sources = buildSourcesTable(events);
    assert.equal(sources.length, 2);
    const google = sources.find((s) => s.source === 'google');
    assert.equal(google.visitors, 1);
    assert.equal(google.specs, 1);
  });

  test('device split counts unique visit visitors', () => {
    const events = [
      ev({ visitorId: 'a', step: 'visit', device: 'mobile' }),
      ev({ visitorId: 'a', step: 'visit', device: 'mobile' }),
      ev({ visitorId: 'b', step: 'visit', device: 'desktop' }),
      ev({ visitorId: 'c', step: 'wizard_started', device: 'tablet' })
    ];
    const devices = buildDeviceSplit(events);
    assert.equal(devices.mobile, 1);
    assert.equal(devices.desktop, 1);
    assert.equal(devices.tablet, 0);
  });

  test('daily trend buckets by Jerusalem day', () => {
    const events = [
      ev({
        visitorId: 'a',
        step: 'visit',
        occurredAt: '2026-03-15T22:30:00.000Z' // → 2026-03-16 Jerusalem
      }),
      ev({
        visitorId: 'b',
        step: 'visit',
        occurredAt: '2026-03-15T10:00:00.000Z' // → 2026-03-15 Jerusalem
      })
    ];
    const daily = buildDailyTrend(events, '2026-03-15', '2026-03-16');
    assert.equal(daily.length, 2);
    assert.equal(daily[0].day, '2026-03-15');
    assert.equal(daily[0].visitors, 1);
    assert.equal(daily[1].day, '2026-03-16');
    assert.equal(daily[1].visitors, 1);
  });
});

describe('goals, feedback sanitize, empty/small-sample', () => {
  test('initial goals progress from first data day', () => {
    const first = new Date('2026-03-01T08:00:00.000Z');
    const events = [
      ev({ visitorId: 'a', step: 'visit', occurredAt: '2026-03-01T08:00:00.000Z' }),
      ev({ visitorId: 'b', step: 'visit', occurredAt: '2026-03-02T08:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'wizard_started', occurredAt: '2026-03-02T09:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'spec_generated', occurredAt: '2026-03-03T09:00:00.000Z' }),
      ev({ visitorId: 'a', step: 'signup_completed', occurredAt: '2026-03-04T09:00:00.000Z' })
    ];
    const goals = buildGoalsProgress(events, first, new Date('2026-03-10T12:00:00.000Z'));
    assert.equal(goals.label, 'initial');
    assert.equal(goals.targets.visitors, 100);
    assert.equal(goals.actual.visitors, 2);
    assert.equal(goals.actual.wizard_starts, 1);
    assert.equal(goals.actual.generated_specs, 1);
    assert.equal(goals.actual.signups, 1);
  });

  test('feedback strips ids and emails', () => {
    const list = sanitizeFeedbackList([
      {
        feedbackId: 'fb1',
        visitorId: 'secret-visitor',
        uid: 'uid-1',
        email: 'person@example.com',
        text: 'אהבתי את המפרט',
        occurredAt: '2026-03-10T12:00:00.000Z',
        specMode: 'preview'
      }
    ]);
    assert.equal(list.length, 1);
    assert.equal(list[0].text, 'אהבתי את המפרט');
    assert.equal(list[0].specMode, 'preview');
    assert.equal(list[0].visitorId, undefined);
    assert.equal(list[0].uid, undefined);
    assert.equal(list[0].email, undefined);
    assert.equal(list[0].feedbackId, undefined);
  });

  test('empty report marks measurement_not_collected', () => {
    const range = resolveJerusalemRange({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z')
    });
    const report = buildReport({
      events: [],
      range,
      scannedEvents: 0,
      firstDataAt: null
    });
    assert.equal(report.meta.empty, true);
    assert.equal(report.meta.emptyMessage, 'measurement_not_collected');
    assert.equal(report.meta.firstDataAt, null);
  });

  test('small-sample caution when visit unique count is low', () => {
    const range = resolveJerusalemRange({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z')
    });
    const events = Array.from({ length: 5 }, (_, i) =>
      ev({
        visitorId: `v${i}`,
        step: 'visit',
        occurredAt: '2026-03-15T10:00:00.000Z'
      })
    );
    const report = buildReport({ events, range, scannedEvents: 5, firstDataAt: events[0].occurredAt });
    assert.equal(report.meta.smallSample, true);
    assert.equal(report.meta.smallSampleThreshold, SMALL_SAMPLE_THRESHOLD);
  });

  test('truncated flag is passed through meta', () => {
    const range = resolveJerusalemRange({
      preset: '7',
      now: new Date('2026-03-16T10:00:00.000Z')
    });
    const report = buildReport({
      events: [ev({ step: 'visit', occurredAt: '2026-03-15T10:00:00.000Z' })],
      range,
      truncated: true,
      scannedEvents: 15000,
      maxEvents: 15000,
      firstDataAt: '2026-03-15T10:00:00.000Z'
    });
    assert.equal(report.meta.truncated, true);
    assert.equal(report.meta.maxEvents, 15000);
  });
});
