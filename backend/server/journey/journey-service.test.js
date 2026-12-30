'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  recordJourneyEvent,
  recordSpecFeedback,
  recordPaymentCompleted
} = require('./journey-service');
const {
  sanitizeJourneyMeta,
  isAllowedJourneyStep,
  JOURNEY_STEPS
} = require('./journey-contract');
const { createMemoryDb } = require('../spec-v2/test-helpers');

describe('Sprint 12 — journey contract + service', () => {
  test('allowlist covers the shared contract steps', () => {
    for (const step of JOURNEY_STEPS) {
      assert.equal(isAllowedJourneyStep(step), true, step);
    }
    assert.equal(isAllowedJourneyStep('wizard_completed'), false);
    assert.equal(isAllowedJourneyStep('pro_upgrade_clicked'), false);
  });

  test('sanitizeJourneyMeta drops free text and emails', () => {
    const clean = sanitizeJourneyMeta(
      {
        persisted: true,
        mode: 'preview',
        idea: 'build a CRM for dentists',
        email: 'a@b.com',
        surface: 'new-spec'
      },
      'spec_generated'
    );
    assert.equal(clean.persisted, true);
    assert.equal(clean.surface, 'new-spec');
    assert.equal(clean.idea, undefined);
    assert.equal(clean.email, undefined);
  });

  test('recordJourneyEvent is idempotent on eventId', async () => {
    const db = createMemoryDb();
    const payload = {
      eventId: 'e_testid_00123456',
      step: 'wizard_started',
      visitorId: 'v_testid_00123456',
      sessionId: 's_testid_00123456',
      page: '/pages/new-spec.html',
      device: 'desktop',
      meta: { surface: 'new-spec' }
    };
    const first = await recordJourneyEvent(payload, { db });
    const second = await recordJourneyEvent(payload, { db });
    assert.equal(first.stored, true);
    assert.equal(second.duplicate, true);
    assert.equal(second.stored, false);
    const docs = [...db._store.keys()].filter((k) => k.startsWith('journey_events/'));
    assert.equal(docs.length, 1);
  });

  test('clients cannot emit payment_completed', async () => {
    await assert.rejects(
      () =>
        recordJourneyEvent(
          {
            eventId: 'e_pay_block_001',
            step: 'payment_completed',
            visitorId: 'v_testid_00123456',
            sessionId: 's_testid_00123456',
            page: '/pages/pricing.html'
          },
          { db: null }
        ),
      /server-only/
    );
  });

  test('recordPaymentCompleted marks lemon test mode internal', async () => {
    const db = createMemoryDb();
    const result = await recordPaymentCompleted(
      { orderId: 'ord_12345', uid: 'user-a', testMode: true, productKey: 'pro' },
      { db }
    );
    assert.equal(result.ok, true);
    assert.equal(result.trafficClass, 'internal');
    const doc = db._store.get('journey_events/pay_ord_12345');
    assert.equal(doc.step, 'payment_completed');
    assert.equal(doc.trafficClass, 'internal');
    assert.equal(doc.meta.testMode, true);
  });

  test('duplicate payment order id does not create a second record', async () => {
    const db = createMemoryDb();
    await recordPaymentCompleted({ orderId: 'ord_dup_1', uid: 'u1' }, { db });
    await recordPaymentCompleted({ orderId: 'ord_dup_1', uid: 'u1' }, { db });
    const docs = [...db._store.keys()].filter((k) => k.startsWith('journey_events/'));
    assert.equal(docs.length, 1);
  });

  test('spec_feedback stores plain text without HTML tags', async () => {
    const db = createMemoryDb();
    const result = await recordSpecFeedback(
      {
        feedbackId: 'f_testid_00123456',
        visitorId: 'v_testid_00123456',
        text: 'Need <script>alert(1)</script> clearer pricing',
        specMode: 'preview'
      },
      { db }
    );
    assert.equal(result.stored, true);
    const doc = db._store.get('spec_feedback/f_testid_00123456');
    assert.equal(doc.text.includes('<'), false);
    assert.equal(doc.text.includes('>'), false);
    assert.match(doc.text, /clearer pricing/);
  });

  test('automation traffic classified as suspected_bot and still stored', async () => {
    const db = createMemoryDb();
    const result = await recordJourneyEvent(
      {
        eventId: 'e_bot_0012345678',
        step: 'visit',
        visitorId: 'v_bot_0012345678',
        sessionId: 's_bot_0012345678',
        page: '/',
        userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)'
      },
      { db }
    );
    assert.equal(result.stored, true);
    assert.equal(result.trafficClass, 'suspected_bot');

    const webdriverOnly = await recordJourneyEvent(
      {
        eventId: 'e_wd_00123456789',
        step: 'visit',
        visitorId: 'v_wd_00123456789',
        sessionId: 's_wd_00123456789',
        page: '/',
        userAgent: 'Mozilla/5.0 Chrome/120.0',
        automationSignals: { webdriver: true }
      },
      { db: createMemoryDb() }
    );
    assert.equal(webdriverOnly.stored, true);
    assert.equal(webdriverOnly.trafficClass, 'suspected_bot');
  });

  test('never stores idea/spec/email in journey meta', async () => {
    const db = createMemoryDb();
    await recordJourneyEvent(
      {
        eventId: 'e_priv_001234567',
        step: 'spec_generated',
        visitorId: 'v_priv_001234567',
        sessionId: 's_priv_001234567',
        page: '/pages/new-spec.html',
        meta: {
          persisted: true,
          idea: 'secret app idea',
          email: 'leak@example.com',
          token: 'Bearer abc'
        }
      },
      { db }
    );
    const doc = db._store.get('journey_events/e_priv_001234567');
    assert.equal(doc.meta.persisted, true);
    assert.equal(doc.meta.idea, undefined);
    assert.equal(doc.meta.email, undefined);
    assert.equal(doc.meta.token, undefined);
    assert.equal(doc.email, undefined);
  });
});
