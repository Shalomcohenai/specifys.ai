'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyTraffic,
  detectSuspectedBot,
  isInternalEmail,
  isInternalHost
} = require('./traffic-classify');

describe('Sprint 12 — traffic classification', () => {
  test('admin and mail.grokbot.com are internal', () => {
    assert.equal(isInternalEmail('specifysai@gmail.com'), true);
    assert.equal(isInternalEmail('agent@mail.grokbot.com'), true);
    assert.equal(isInternalEmail('founder@example.com'), false);
  });

  test('localhost and vercel preview hosts are internal', () => {
    assert.equal(isInternalHost('localhost'), true);
    assert.equal(isInternalHost('127.0.0.1:4000'), true);
    assert.equal(isInternalHost('my-app.vercel.app'), true);
    assert.equal(isInternalHost('www.specifys-ai.com'), false);
  });

  test('known bot UA → suspected_bot; unsure → human', () => {
    assert.equal(
      detectSuspectedBot({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }).suspected,
      true
    );
    assert.equal(
      detectSuspectedBot({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/120.0'
      }).suspected,
      false
    );
    // Single automation signal alone is not enough when UA looks human.
    assert.equal(
      detectSuspectedBot({
        userAgent: 'Mozilla/5.0 Chrome/120.0',
        automationSignals: { webdriver: true }
      }).suspected,
      false
    );
    assert.equal(
      detectSuspectedBot({
        userAgent: 'Mozilla/5.0 Chrome/120.0',
        automationSignals: { webdriver: true, headlessHint: true }
      }).suspected,
      true
    );
  });

  test('internal wins over bot; client flag and lemon test mode', () => {
    const botInternal = classifyTraffic({
      userAgent: 'Googlebot',
      email: 'agent@mail.grokbot.com'
    });
    assert.equal(botInternal.trafficClass, 'internal');

    assert.equal(
      classifyTraffic({ clientInternal: true }).trafficClass,
      'internal'
    );
    assert.equal(
      classifyTraffic({ lemonTestMode: true }).trafficClass,
      'internal'
    );
    assert.equal(
      classifyTraffic({
        userAgent: 'Mozilla/5.0 Chrome/120.0',
        host: 'www.specifys-ai.com'
      }).trafficClass,
      'human'
    );
  });

  test('never classifies by country', () => {
    const result = classifyTraffic({
      userAgent: 'Mozilla/5.0 Chrome/120.0',
      host: 'www.specifys-ai.com',
      country: 'CN'
    });
    assert.equal(result.trafficClass, 'human');
  });
});
