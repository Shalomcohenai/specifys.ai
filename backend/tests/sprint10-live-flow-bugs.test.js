'use strict';

/**
 * Sprint 10 live E2E flow bugs — GTM source/channels, screen naming, wireframe rows.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildDeterministicSpecV2,
  buildBuyerPersona,
  featureVerbPhrase,
  featureScreenName,
  pickAcquisitionChannels,
  sampleTableRows
} = require('../server/spec-v2/founder-spec-generator');

describe('Sprint 10 live-flow — GTM generated source + distinct channels', () => {
  test('wizard GTM source is always generated (never demo)', () => {
    const spec = buildDeterministicSpecV2({
      appName: 'FlowMat',
      ideaSummary: 'Yoga class booking for boutique studios',
      targetUsers: 'Yoga students and boutique studios',
      mustHaveFeatures: ['Class search', 'Bookings/Calendar', 'User Accounts'],
      selectedIntegrations: ['stripe', 'whatsapp'],
      launchGoal: 'Fill 2 studios in 30 days'
    });
    assert.equal(spec.gtm.source, 'generated');
    assert.equal(spec.goToMarket.source, 'generated');
    assert.notEqual(spec.gtm.source, 'demo');
  });

  test('buyer persona is natural English (no “A X buyer who”, no audience echo)', () => {
    const persona = buildBuyerPersona(
      'Yoga students and boutique studios',
      'Yoga class booking and monthly studio passes'
    );
    assert.match(persona, /Yoga students and boutique studios looking for a simpler way to handle/i);
    assert.doesNotMatch(persona, /^A Yoga students/i);
    assert.doesNotMatch(persona, /buyer who feels the pain in:/i);
    assert.doesNotMatch(persona, /who feel the pain of an app for yoga students/i);
  });

  test('booking channels are distinct across organic / communities / partnerships', () => {
    const channels = pickAcquisitionChannels(
      'booking',
      'Yoga students and boutique studios',
      'FlowMat'
    );
    assert.equal(channels.length, 3);
    assert.equal(new Set(channels.map((c) => c.toLowerCase())).size, 3);
    assert.ok(channels.some((c) => /instagram/i.test(c)));
    assert.ok(channels.some((c) => /facebook|discord|communit/i.test(c)));
    assert.ok(channels.some((c) => /partner|instructor/i.test(c)));
    // WhatsApp must not appear in two channel slots.
    const whatsappHits = channels.filter((c) => /whatsapp/i.test(c));
    assert.ok(whatsappHits.length <= 1);
  });
});

describe('Sprint 10 live-flow — screen names + requirement phrasing + wireframe rows', () => {
  test('featureScreenName does not duplicate trailing words', () => {
    assert.equal(featureScreenName('Bookings/Calendar', 'booking', 1), 'Bookings/Calendar');
    assert.doesNotMatch(featureScreenName('Bookings/Calendar', 'booking', 1), /Calendar Calendar/i);
    assert.equal(featureScreenName('Notifications', 'booking', 2), 'Notifications');
    assert.doesNotMatch(featureScreenName('Notifications', 'booking', 2), /Studio View/i);
  });

  test('featureVerbPhrase avoids “lets users user Accounts”', () => {
    assert.equal(featureVerbPhrase('User Accounts'), 'manage their accounts');
    assert.match(
      `FlowMat lets users ${featureVerbPhrase('User Accounts')}`,
      /FlowMat lets users manage their accounts/
    );
  });

  test('non-CRM sample rows never include Acme deal / Beta lead', () => {
    const yogaRows = sampleTableRows('Class Schedule', 'Book a yoga class');
    const blob = JSON.stringify(yogaRows);
    assert.doesNotMatch(blob, /Acme deal/);
    assert.doesNotMatch(blob, /Beta lead/);
    assert.ok(yogaRows.some((r) => /Yoga|Flow/i.test(r[0])));

    const crmRows = sampleTableRows('Deal Pipeline Board', 'Move deals across stages');
    assert.ok(crmRows.some((r) => /Acme deal/i.test(r[0])));
  });
});
