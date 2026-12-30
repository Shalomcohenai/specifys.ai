/**
 * Sprint 12 Track A — client journey telemetry unit tests.
 * Human path uses mocks only — never production writes.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = memoryStorage();
}
if (typeof globalThis.sessionStorage === 'undefined') {
  globalThis.sessionStorage = memoryStorage();
}

const {
  isAllowedJourneyStep,
  sanitizeJourneyMeta,
  JOURNEY_STEPS,
  GA4_CONVERSION_STEPS,
  GA4_MEASUREMENT_ID_PRIMARY,
  GA4_MEASUREMENT_ID_SECONDARY,
  isGa4ConversionStep
} = await import('./journey-contract.js');
const {
  getOrCaptureAttribution,
  markBrowserInternal,
  clearBrowserInternal,
  isBrowserInternal,
  shouldSuppressThirdPartyAnalytics,
  createEventId
} = await import('./journey-ids.js');
const {
  trackJourneyStep,
  trackProCtaJourney,
  resolveJourneyApiBase
} = await import('./journey-telemetry.js');
const {
  buildGa4ConversionParams,
  mirrorJourneyConversionToGa4,
  ensureGtagQueue
} = await import('./journey-ga4.js');

/** Node 18 CI has no global navigator; browsers and newer Node do. */
function stubWebdriver(value) {
  const hadNavigator = typeof globalThis.navigator !== 'undefined' && globalThis.navigator != null;
  if (!hadNavigator) {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: { userAgent: 'Mozilla/5.0', language: 'en', webdriver: value }
    });
    return () => {
      delete globalThis.navigator;
    };
  }
  const prev = Object.getOwnPropertyDescriptor(globalThis.navigator, 'webdriver');
  Object.defineProperty(globalThis.navigator, 'webdriver', {
    configurable: true,
    get: () => value
  });
  return () => {
    if (prev) {
      Object.defineProperty(globalThis.navigator, 'webdriver', prev);
    } else {
      delete globalThis.navigator.webdriver;
    }
  };
}

describe('Sprint 12 client journey contract', () => {
  test('steps match the shared contract', () => {
    assert.ok(JOURNEY_STEPS.includes('spec_generated'));
    assert.ok(JOURNEY_STEPS.includes('checkout_started'));
    assert.equal(isAllowedJourneyStep('wizard_completed'), false);
    assert.equal(isAllowedJourneyStep('pro_upgrade_clicked'), false);
  });

  test('both GA4 IDs are retained pending ownership review', () => {
    assert.equal(GA4_MEASUREMENT_ID_PRIMARY, 'G-4YR9LK63MR');
    assert.equal(GA4_MEASUREMENT_ID_SECONDARY, 'G-RWBT69JCM7');
  });

  test('GA4 conversion steps exclude payment_completed and visit', () => {
    assert.deepEqual([...GA4_CONVERSION_STEPS], [
      'wizard_started',
      'spec_generated',
      'signup_completed',
      'checkout_started'
    ]);
    assert.equal(isGa4ConversionStep('payment_completed'), false);
    assert.equal(isGa4ConversionStep('visit'), false);
  });

  test('meta never keeps idea / email / free text', () => {
    const clean = sanitizeJourneyMeta(
      {
        persisted: true,
        mode: 'saved',
        idea: 'a dental CRM',
        email: 'x@y.com',
        feedback: 'long free text'
      },
      'spec_viewed'
    );
    assert.equal(clean.persisted, true);
    assert.equal(clean.mode, 'saved');
    assert.equal(clean.idea, undefined);
    assert.equal(clean.email, undefined);
    assert.equal(clean.feedback, undefined);
  });
});

describe('Sprint 12 client ids + attribution', () => {
  test('first-touch UTM is captured from search', () => {
    clearBrowserInternal();
    // Clear prior attribution by writing empty then recapturing via search override.
    try {
      localStorage.removeItem('specifys_journey_attribution');
    } catch {
      /* ignore */
    }
    const attr = getOrCaptureAttribution({
      search: '?utm_source=newsletter&utm_medium=email&utm_campaign=launch&utm_content=hero',
      referrer: 'https://news.example.com/post'
    });
    assert.equal(attr.source, 'newsletter');
    assert.equal(attr.medium, 'email');
    assert.equal(attr.campaign, 'launch');
    assert.equal(attr.content, 'hero');
    assert.equal(attr.referrerHost, 'news.example.com');

    const again = getOrCaptureAttribution({
      search: '?utm_source=other',
      referrer: 'https://other.example.com'
    });
    assert.equal(again.source, 'newsletter', 'first touch must stick');
  });

  test('internal flag suppresses third-party analytics', () => {
    markBrowserInternal();
    assert.equal(isBrowserInternal(), true);
    assert.equal(shouldSuppressThirdPartyAnalytics(), true);
    clearBrowserInternal();
  });

  test('webdriver alone suppresses third-party analytics', async () => {
    const { isAutomationWebdriver } = await import('./journey-ids.js');
    const prevWindow = globalThis.window;
    const restoreWebdriver = stubWebdriver(true);
    globalThis.window = {
      location: { hostname: 'www.specifys-ai.com' },
      __SPECIFYS_JOURNEY_TEST__: { publicHost: true }
    };
    try {
      clearBrowserInternal();
      assert.equal(isAutomationWebdriver(), true);
      assert.equal(shouldSuppressThirdPartyAnalytics(), true);
    } finally {
      restoreWebdriver();
      globalThis.window = prevWindow;
    }
  });
});

describe('Sprint 12 trackJourneyStep', () => {
  test('posts allowlisted step with keepalive and never throws', async () => {
    const calls = [];
    const result = await trackJourneyStep('wizard_started', {
      baseUrl: 'http://journey.test',
      eventId: createEventId(),
      skipDedupe: true,
      preferBeacon: false,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return {
          ok: true,
          status: 202,
          json: async () => ({ ok: true, stored: true, markInternal: false })
        };
      }
    });
    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/v2\/telemetry\/journey$/);
    assert.equal(calls[0].init.keepalive, true);
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.step, 'wizard_started');
    assert.ok(body.visitorId);
    assert.ok(body.sessionId);
    assert.equal(body.uid, undefined);
  });

  test('webdriver visit is not posted as clientInternal so the server can classify suspected_bot', async () => {
    const prevWindow = globalThis.window;
    const restoreWebdriver = stubWebdriver(true);
    globalThis.window = {
      location: { hostname: 'www.specifys-ai.com', pathname: '/pages/new-spec.html' },
      __SPECIFYS_JOURNEY_TEST__: { publicHost: true }
    };
    clearBrowserInternal();
    const calls = [];
    try {
      await trackJourneyStep('visit', {
        baseUrl: 'http://journey.test',
        eventId: createEventId(),
        skipDedupe: true,
        preferBeacon: false,
        fetchImpl: async (_url, init) => {
          calls.push(JSON.parse(init.body));
          return {
            ok: true,
            status: 202,
            json: async () => ({ ok: true, stored: true, markInternal: false })
          };
        }
      });
    } finally {
      restoreWebdriver();
      globalThis.window = prevWindow;
    }
    assert.equal(calls.length, 1);
    assert.equal(calls[0].clientInternal, false);
    assert.equal(calls[0].automationSignals.webdriver, true);
  });

  test('skips payment_completed and unknown steps', async () => {
    const resultPay = await trackJourneyStep('payment_completed', {
      preferBeacon: false,
      fetchImpl: async () => {
        throw new Error('should not fetch');
      }
    });
    assert.equal(resultPay.skipped, true);

    const resultBad = await trackJourneyStep('not_real', {
      preferBeacon: false,
      fetchImpl: async () => {
        throw new Error('should not fetch');
      }
    });
    assert.equal(resultBad.skipped, true);
  });

  test('swallows network errors so the product is never blocked', async () => {
    const result = await trackJourneyStep('visit', {
      skipDedupe: true,
      preferBeacon: false,
      fetchImpl: async () => {
        throw new Error('offline');
      }
    });
    assert.equal(result.ok, false);
  });

  test('trackProCtaJourney fires only pro_cta_clicked', async () => {
    const bodies = [];
    const fetchImpl = async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 202,
        json: async () => ({ ok: true })
      };
    };
    trackProCtaJourney({
      surface: 'wizard',
      preferBeacon: false,
      fetchImpl,
      baseUrl: 'http://journey.test'
    });
    // Allow the async fire-and-forget to settle.
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].step, 'pro_cta_clicked');
  });

  test('resolveJourneyApiBase strips trailing slash', () => {
    assert.equal(resolveJourneyApiBase('https://example.com/'), 'https://example.com');
  });
});

describe('Sprint 12 GA4 conversion mirror', () => {
  function withHumanHost(fn) {
    return async () => {
      const prevWindow = globalThis.window;
      const restoreWebdriver = stubWebdriver(false);
      globalThis.window = {
        location: { hostname: 'www.specifys-ai.com', pathname: '/pages/new-spec.html' },
        __SPECIFYS_JOURNEY_TEST__: { webdriver: false, publicHost: true },
        dataLayer: []
      };
      clearBrowserInternal();
      try {
        await fn();
      } finally {
        restoreWebdriver();
        globalThis.window = prevWindow;
        clearBrowserInternal();
      }
    };
  }

  test(
    'human path mirrors conversion steps to GA4 with allowlisted params',
    withHumanHost(async () => {
      const gtagCalls = [];
      const gtagImpl = (...args) => {
        gtagCalls.push(args);
      };
      await trackJourneyStep('spec_generated', {
        baseUrl: 'http://journey.test',
        eventId: createEventId(),
        skipDedupe: true,
        preferBeacon: false,
        device: 'mobile',
        meta: {
          persisted: true,
          mode: 'preview',
          method: 'email',
          productKey: 'pro_monthly',
          idea: 'never send this',
          email: 'x@y.com',
          surface: 'new-spec'
        },
        gtagImpl,
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true, stored: true, markInternal: false })
        })
      });
      assert.equal(gtagCalls.length, 1);
      assert.equal(gtagCalls[0][0], 'event');
      assert.equal(gtagCalls[0][1], 'spec_generated');
      assert.equal(gtagCalls[0][2].send_to, GA4_MEASUREMENT_ID_PRIMARY);
      assert.equal(gtagCalls[0][2].persisted, true);
      assert.equal(gtagCalls[0][2].mode, 'preview');
      assert.equal(gtagCalls[0][2].method, 'email');
      assert.equal(gtagCalls[0][2].productKey, 'pro_monthly');
      assert.equal(gtagCalls[0][2].device, 'mobile');
      assert.equal(gtagCalls[0][2].idea, undefined);
      assert.equal(gtagCalls[0][2].email, undefined);
      assert.equal(gtagCalls[0][2].surface, undefined);
    })
  );

  test(
    'internal traffic does not send GA4 conversions',
    withHumanHost(async () => {
      markBrowserInternal();
      const gtagCalls = [];
      await trackJourneyStep('wizard_started', {
        baseUrl: 'http://journey.test',
        eventId: createEventId(),
        skipDedupe: true,
        preferBeacon: false,
        gtagImpl: (...args) => gtagCalls.push(args),
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true })
        })
      });
      assert.equal(gtagCalls.length, 0);
    })
  );

  test('webdriver traffic does not send GA4 conversions', async () => {
    const prevWindow = globalThis.window;
    const restoreWebdriver = stubWebdriver(true);
    globalThis.window = {
      location: { hostname: 'www.specifys-ai.com', pathname: '/' },
      __SPECIFYS_JOURNEY_TEST__: { publicHost: true }
    };
    clearBrowserInternal();
    const gtagCalls = [];
    try {
      await trackJourneyStep('checkout_started', {
        baseUrl: 'http://journey.test',
        eventId: createEventId(),
        skipDedupe: true,
        preferBeacon: false,
        gtagImpl: (...args) => gtagCalls.push(args),
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true })
        })
      });
    } finally {
      restoreWebdriver();
      globalThis.window = prevWindow;
      clearBrowserInternal();
    }
    assert.equal(gtagCalls.length, 0);
  });

  test(
    'repeated action with the same dedupeKey sends GA4 once',
    withHumanHost(async () => {
      try {
        sessionStorage.removeItem('specifys_journey_dedupe:wizard_started:ga4_unit');
      } catch {
        /* ignore */
      }
      const gtagCalls = [];
      const gtagImpl = (...args) => gtagCalls.push(args);
      const fetchImpl = async () => ({
        ok: true,
        status: 202,
        json: async () => ({ ok: true })
      });
      const shared = {
        baseUrl: 'http://journey.test',
        dedupeKey: 'ga4_unit',
        preferBeacon: false,
        gtagImpl,
        fetchImpl
      };
      await trackJourneyStep('wizard_started', shared);
      await trackJourneyStep('wizard_started', shared);
      assert.equal(gtagCalls.length, 1);
      assert.equal(gtagCalls[0][1], 'wizard_started');
    })
  );

  test(
    'ensureGtagQueue keeps events when the script is not loaded yet',
    withHumanHost(async () => {
      const gtag = ensureGtagQueue();
      assert.equal(typeof gtag, 'function');
      gtag('event', 'signup_completed', { send_to: GA4_MEASUREMENT_ID_PRIMARY, method: 'google' });
      assert.ok(Array.isArray(globalThis.window.dataLayer));
      assert.ok(globalThis.window.dataLayer.length >= 1);
      const mirrored = mirrorJourneyConversionToGa4('signup_completed', {
        meta: { method: 'google' },
        device: 'desktop'
      });
      assert.equal(mirrored.ok, true);
    })
  );

  test('buildGa4ConversionParams drops non-allowlisted keys', () => {
    const params = buildGa4ConversionParams(
      {
        mode: 'saved',
        persisted: false,
        method: 'email',
        productKey: 'pro',
        idea: 'secret',
        visitorId: 'v_x',
        uid: 'u_x'
      },
      'tablet'
    );
    assert.equal(params.mode, 'saved');
    assert.equal(params.persisted, false);
    assert.equal(params.method, 'email');
    assert.equal(params.productKey, 'pro');
    assert.equal(params.device, 'tablet');
    assert.equal(params.idea, undefined);
    assert.equal(params.visitorId, undefined);
    assert.equal(params.uid, undefined);
  });

  test(
    'visit and payment_completed never mirror to GA4',
    withHumanHost(async () => {
      const gtagCalls = [];
      const gtagImpl = (...args) => gtagCalls.push(args);
      await trackJourneyStep('visit', {
        baseUrl: 'http://journey.test',
        skipDedupe: true,
        preferBeacon: false,
        gtagImpl,
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true })
        })
      });
      const pay = await trackJourneyStep('payment_completed', {
        preferBeacon: false,
        gtagImpl,
        fetchImpl: async () => {
          throw new Error('should not fetch');
        }
      });
      assert.equal(pay.skipped, true);
      assert.equal(gtagCalls.length, 0);
    })
  );
});
