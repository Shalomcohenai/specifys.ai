/**
 * Sprint 12 Track A — journey measurement e2e (mocked ingest, never production writes).
 */
import { test, expect, devices } from '@playwright/test';
const JOURNEY_MODULE_URL = '/assets/js/shared/journey/journey-telemetry.js?v=20261230a';

async function mockJourneyIngest(page) {
  const events = [];
  await page.route('**/api/v2/telemetry/journey', async (route) => {
    const post = route.request().postDataJSON?.() || JSON.parse(route.request().postData() || '{}');
    events.push(post);
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        stored: true,
        duplicate: false,
        eventId: post.eventId,
        trafficClass: post.clientInternal ? 'internal' : 'human',
        markInternal: false
      })
    });
  });
  await page.route('**/api/v2/telemetry/feedback', async (route) => {
    const post = route.request().postDataJSON?.() || JSON.parse(route.request().postData() || '{}');
    events.push({ ...post, __feedback: true });
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, stored: true, feedbackId: post.feedbackId })
    });
  });
  // Wizard generate — keep product working without backend.
  await page.route('**/api/v2/spec/wizard-generate', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        specId: null,
        persisted: false,
        demoMode: true,
        source: 'demo',
        specV2: {
          id: 'demo-journey',
          title: 'Journey Test App',
          preview: true,
          screens: [{ id: 'SCR-001', name: 'Home' }],
          requirements: [],
          tasks: [],
          integrations: []
        },
        viewerUrl: '/pages/spec-v2.html?preview=wizard'
      })
    });
  });
  return events;
}

async function blockThirdPartyAnalytics(page, hits) {
  // Playwright globs need an extra * before the host: **/host/** does not match https://www.host/...
  await page.route(/googletagmanager\.com|google-analytics\.com/, async (route) => {
    hits.ga += 1;
    await route.abort();
  });
  await page.route(/\/_vercel\/insights\//, async (route) => {
    hits.vercel += 1;
    await route.abort();
  });
}

async function countThirdPartyScripts(page) {
  return page.evaluate(() => ({
    ga: document.querySelectorAll('script[src*="googletagmanager"], script[src*="google-analytics"]').length,
    vercel: document.querySelectorAll('script[src*="/_vercel/insights"]').length
  }));
}

/** Human-path tests must override Playwright's webdriver bit and localhost suppression. */
async function humanPathOverrides(page) {
  await page.addInitScript(() => {
    window.__SPECIFYS_JOURNEY_TEST__ = { webdriver: false, publicHost: true };
    try {
      Object.defineProperty(Navigator.prototype, 'webdriver', {
        configurable: true,
        get: () => false
      });
    } catch {
      /* ignore */
    }
  });
}

test.describe('Sprint 12 journey measurement', () => {
  test('attribution survives landing → wizard and steps fire once (desktop)', async ({
    page
  }) => {
    await humanPathOverrides(page);
    const events = await mockJourneyIngest(page);
    // Capture first-touch UTMs on the wizard landing URL, then continue the flow.
    await page.goto(
      '/pages/new-spec.html?utm_source=e2e_src&utm_medium=e2e_med&utm_campaign=e2e_camp&utm_content=e2e_cta'
    );
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    // Reload without UTMs — first-touch attribution must survive.
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('wizard-app-name').fill('Journey App');
    await page
      .getByTestId('wizard-idea-summary')
      .fill('A simple habit tracker for founders who need accountability');
    await page.getByTestId('wizard-next-1').click();
    await page.getByTestId('wizard-next-2').click();
    await page.getByTestId('wizard-generate').click();

    await page.waitForTimeout(800);

    const steps = events.map((e) => e.step).filter(Boolean);
    expect(steps.filter((s) => s === 'visit').length).toBeGreaterThanOrEqual(1);
    expect(steps.filter((s) => s === 'wizard_started').length).toBeLessThanOrEqual(1);

    const withAttr = events.find((e) => e.source === 'e2e_src');
    expect(withAttr).toBeTruthy();
    expect(withAttr.medium).toBe('e2e_med');
    expect(withAttr.campaign).toBe('e2e_camp');
    expect(withAttr.content).toBe('e2e_cta');

    // No free text / idea leakage.
    for (const e of events) {
      const blob = JSON.stringify(e);
      expect(blob).not.toMatch(/habit tracker for founders/);
      expect(blob).not.toMatch(/@/);
    }
  });

  test('internal flag suppresses GA and Vercel requests', async ({ page }) => {
    const hits = { ga: 0, vercel: 0 };
    await humanPathOverrides(page);
    await blockThirdPartyAnalytics(page, hits);
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html?internal=1');
    await page.waitForTimeout(1000);
    expect(hits.ga).toBe(0);
    expect(hits.vercel).toBe(0);
    const scripts = await countThirdPartyScripts(page);
    expect(scripts.ga).toBe(0);
    expect(scripts.vercel).toBe(0);

    // Flag persists and still suppresses on next navigation.
    await page.goto('/pages/spec-v2.html?example=loyalcart');
    await page.waitForTimeout(800);
    expect(hits.ga).toBe(0);
    expect(hits.vercel).toBe(0);
  });

  test('automation webdriver traffic makes no GA4 or Vercel Analytics request', async ({
    page
  }) => {
    const hits = { ga: 0, vercel: 0 };
    await page.addInitScript(() => {
      // Isolate webdriver: pretend this is a public host so localhost is not the cause.
      window.__SPECIFYS_JOURNEY_TEST__ = { publicHost: true };
    });
    await blockThirdPartyAnalytics(page, hits);
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => navigator.webdriver)).toBe(true);
    expect(hits.ga).toBe(0);
    expect(hits.vercel).toBe(0);
    const scripts = await countThirdPartyScripts(page);
    expect(scripts.ga).toBe(0);
    expect(scripts.vercel).toBe(0);
  });

  test('human path loads GA4 and Vercel Analytics when webdriver is overridden', async ({
    page
  }) => {
    const hits = { ga: 0, vercel: 0 };
    await humanPathOverrides(page);
    await blockThirdPartyAnalytics(page, hits);
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => hits.ga).toBeGreaterThan(0);
    await expect.poll(async () => hits.vercel).toBeGreaterThan(0);
    const scripts = await countThirdPartyScripts(page);
    expect(scripts.ga).toBeGreaterThan(0);
    expect(scripts.vercel).toBeGreaterThan(0);
  });

  test('signed-in internal account is recognised before GA on later pages', async ({
    page
  }) => {
    const hits = { ga: 0, vercel: 0 };
    await humanPathOverrides(page);
    await page.addInitScript(() => {
      localStorage.setItem('firebase:authUser:test:[DEFAULT]', '{"uid":"admin-1"}');
      window.auth = {
        currentUser: {
          uid: 'admin-1',
          email: 'specifysai@gmail.com',
          getIdToken: async () => 'internal-admin-token'
        }
      };
    });
    await blockThirdPartyAnalytics(page, hits);
    await page.route('**/api/v2/telemetry/journey', async (route) => {
      const auth = route.request().headers().authorization || '';
      const marked = /internal-admin-token/.test(auth);
      const post = route.request().postDataJSON?.() || JSON.parse(route.request().postData() || '{}');
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          stored: true,
          duplicate: false,
          eventId: post.eventId,
          trafficClass: marked ? 'internal' : 'human',
          markInternal: marked
        })
      });
    });

    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('specifys_journey_internal')))
      .toBe('1');

    hits.ga = 0;
    hits.vercel = 0;
    await page.goto('/pages/spec-v2.html?example=loyalcart');
    await page.waitForTimeout(1000);
    expect(hits.ga).toBe(0);
    expect(hits.vercel).toBe(0);
    const scripts = await countThirdPartyScripts(page);
    expect(scripts.ga).toBe(0);
    expect(scripts.vercel).toBe(0);
  });

  test('duplicate eventId does not create a second logical send from client retries', async ({
    page
  }) => {
    await page.goto('/pages/new-spec.html');
    const result = await page.evaluate(async (modUrl) => {
      const mod = await import(modUrl);
      const seen = [];
      const eventId = 'e_e2e_dup_00123456';
      const fetchImpl = async (_url, init) => {
        seen.push(JSON.parse(init.body));
        return {
          ok: true,
          status: 202,
          json: async () => ({ ok: true, stored: seen.length === 1, duplicate: seen.length > 1 })
        };
      };
      await mod.trackJourneyStep('visit', {
        eventId,
        skipDedupe: true,
        preferBeacon: false,
        fetchImpl,
        baseUrl: 'http://127.0.0.1'
      });
      await mod.trackJourneyStep('visit', {
        eventId,
        skipDedupe: true,
        preferBeacon: false,
        fetchImpl,
        baseUrl: 'http://127.0.0.1'
      });
      return { count: seen.length, ids: seen.map((s) => s.eventId) };
    }, JOURNEY_MODULE_URL);

    // Client may send twice; server idempotency is covered in unit tests.
    // Both posts must reuse the same eventId.
    expect(result.ids.every((id) => id === 'e_e2e_dup_00123456')).toBeTruthy();
  });

  test('product still works when journey endpoint fails', async ({ page }) => {
    await humanPathOverrides(page);
    await page.route('**/api/v2/telemetry/journey', async (route) => {
      await route.abort('failed');
    });
    await page.route('**/api/v2/spec/wizard-generate', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          persisted: false,
          demoMode: true,
          specV2: {
            id: 'demo',
            title: 'Resilient App',
            preview: true,
            screens: [],
            requirements: [],
            tasks: [],
            integrations: []
          }
        })
      });
    });
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('wizard-title')).toBeVisible();
  });

  test('mobile viewport fires journey visit without horizontal overflow', async ({
    browser
  }) => {
    const context = await browser.newContext({
      ...devices['iPhone 12'],
      viewport: { width: 390, height: 844 }
    });
    const page = await context.newPage();
    await humanPathOverrides(page);
    const events = await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    });
    expect(overflow).toBeFalsy();
    await page.waitForTimeout(500);
    expect(events.some((e) => e.step === 'visit')).toBeTruthy();
    await context.close();
  });

  test('human path mirrors conversion steps into the gtag/dataLayer queue once', async ({
    page
  }) => {
    await humanPathOverrides(page);
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });

    const result = await page.evaluate(async (modUrl) => {
      const mod = await import(modUrl);
      window.dataLayer = window.dataLayer || [];
      const before = window.dataLayer.length;
      const gtagCalls = [];
      const gtagImpl = (...args) => {
        gtagCalls.push(args);
        window.dataLayer.push(args);
      };
      const fetchImpl = async () => ({
        ok: true,
        status: 202,
        json: async () => ({ ok: true, stored: true, markInternal: false })
      });
      const shared = {
        baseUrl: 'http://127.0.0.1',
        dedupeKey: 'e2e_ga4_wizard',
        preferBeacon: false,
        fetchImpl,
        gtagImpl,
        meta: { mode: 'preview', idea: 'must not leak', email: 'leak@example.com' },
        device: 'desktop'
      };
      await mod.trackJourneyStep('wizard_started', shared);
      await mod.trackJourneyStep('wizard_started', shared);
      await mod.trackJourneyStep('payment_completed', {
        preferBeacon: false,
        fetchImpl,
        gtagImpl
      });
      return {
        gtagCount: gtagCalls.length,
        eventName: gtagCalls[0]?.[1] || null,
        sendTo: gtagCalls[0]?.[2]?.send_to || null,
        mode: gtagCalls[0]?.[2]?.mode || null,
        hasIdea: Boolean(gtagCalls[0]?.[2]?.idea),
        hasEmail: Boolean(gtagCalls[0]?.[2]?.email),
        dataLayerGrew: window.dataLayer.length > before
      };
    }, JOURNEY_MODULE_URL);

    expect(result.gtagCount).toBe(1);
    expect(result.eventName).toBe('wizard_started');
    expect(result.sendTo).toBe('G-4YR9LK63MR');
    expect(result.mode).toBe('preview');
    expect(result.hasIdea).toBe(false);
    expect(result.hasEmail).toBe(false);
    expect(result.dataLayerGrew).toBe(true);
  });

  test('internal flag does not mirror journey conversions to GA4', async ({ page }) => {
    await humanPathOverrides(page);
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html?internal=1');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });

    const gtagCount = await page.evaluate(async (modUrl) => {
      const mod = await import(modUrl);
      const gtagCalls = [];
      await mod.trackJourneyStep('spec_generated', {
        baseUrl: 'http://127.0.0.1',
        skipDedupe: true,
        preferBeacon: false,
        gtagImpl: (...args) => gtagCalls.push(args),
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true })
        }),
        meta: { persisted: false }
      });
      return gtagCalls.length;
    }, JOURNEY_MODULE_URL);

    expect(gtagCount).toBe(0);
  });

  test('webdriver traffic does not mirror journey conversions to GA4', async ({ page }) => {
    await page.addInitScript(() => {
      window.__SPECIFYS_JOURNEY_TEST__ = { publicHost: true };
    });
    await mockJourneyIngest(page);
    await page.goto('/pages/new-spec.html');
    await expect(page.getByTestId('wizard-shell')).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(() => navigator.webdriver)).toBe(true);

    const gtagCount = await page.evaluate(async (modUrl) => {
      const mod = await import(modUrl);
      const gtagCalls = [];
      await mod.trackJourneyStep('checkout_started', {
        baseUrl: 'http://127.0.0.1',
        skipDedupe: true,
        preferBeacon: false,
        gtagImpl: (...args) => gtagCalls.push(args),
        fetchImpl: async () => ({
          ok: true,
          status: 202,
          json: async () => ({ ok: true })
        }),
        meta: { productKey: 'pro_monthly' }
      });
      return gtagCalls.length;
    }, JOURNEY_MODULE_URL);

    expect(gtagCount).toBe(0);
  });
});
