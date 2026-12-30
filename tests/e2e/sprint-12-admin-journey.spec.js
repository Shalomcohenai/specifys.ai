/**
 * Sprint 12 Track B — Admin journey report (fixtures / empty / error).
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;

async function assertNoOrangeOrUnderline(page) {
  const result = await page.evaluate(() => {
    const root = document.body;
    const nodes = [root, ...root.querySelectorAll('*')];
    const orange = [];
    const underlined = [];
    const ORANGE =
      /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;
    for (const el of nodes) {
      const styles = getComputedStyle(el);
      for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor']) {
        const value = styles[prop];
        if (value && ORANGE.test(value)) orange.push(`${el.tagName}:${prop}=${value}`);
      }
      if (styles.textDecorationLine && styles.textDecorationLine.includes('underline')) {
        underlined.push(el.tagName + (el.getAttribute('data-testid') || ''));
      }
    }
    return { orange, underlined };
  });
  expect(result.orange, `unexpected orange: ${result.orange.join(', ')}`).toEqual([]);
  expect(result.underlined, `unexpected underline: ${result.underlined.join(', ')}`).toEqual([]);
}

test.describe('Sprint 12 Track B — admin journey report', () => {
  test('fixtures sample renders funnel, goals, feedback and brand', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/admin-journey.html?fixtures=sample', {
      waitUntil: 'networkidle'
    });

    await expect(page.getByTestId('brand')).toContainText('Specifys');
    await expect(page.getByTestId('brand')).toContainText('.AI');
    await expect(page.getByTestId('fixture-banner')).toBeVisible();
    await expect(page.getByTestId('fixture-banner')).toContainText(/test fixtures/i);
    await expect(page.getByTestId('main-funnel')).toBeVisible();
    await expect(page.getByTestId('funnel-count-visit')).toHaveText('18');
    await expect(page.getByTestId('funnel-total-signup_completed')).toContainText('7');
    await expect(page.getByTestId('funnel-count-signup_completed')).toHaveText('2');
    await expect(page.getByTestId('funnel-rate-wizard_started')).toContainText('50%');
    await expect(page.getByTestId('product-usage')).toBeVisible();
    await expect(page.getByTestId('sources-table')).toBeVisible();
    await expect(page.getByTestId('sources-table')).toContainText('unlinked');
    await expect(page.getByTestId('device-split')).toBeVisible();
    await expect(page.getByTestId('daily-trend')).toBeVisible();
    await expect(page.getByTestId('initial-goals')).toBeVisible();
    await expect(page.getByTestId('goal-visitors')).toContainText('18 / 100');
    await expect(page.getByTestId('feedback-list')).toContainText('המפרט עזר לי');
    await expect(page.getByTestId('total-human')).toHaveText('18');
    await expect(page.getByTestId('total-bot')).toHaveText('4');
    await expect(page.getByTestId('total-internal')).toHaveText('2');
    await expect(page.getByTestId('total-unlinked')).toHaveText('1');
    await expect(page.getByTestId('small-sample')).toBeVisible();
    await expect(page.getByTestId('methodology')).toContainText(/קבוצה|uid|לא-מקושר/);
    await assertNoOrangeOrUnderline(page);

    const overflowX = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth > doc.clientWidth + 1;
    });
    expect(overflowX).toBe(false);

    const outDir = path.join(process.cwd(), 'test-results', 'sprint-12-journey');
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({
      path: path.join(outDir, 'admin-journey-desktop-1440.png'),
      fullPage: true
    });
  });

  test('mobile 390px has no horizontal page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pages/admin-journey.html?fixtures=sample', {
      waitUntil: 'networkidle'
    });
    await expect(page.getByTestId('main-funnel')).toBeVisible();
    const overflowX = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth > doc.clientWidth + 1;
    });
    expect(overflowX).toBe(false);
    await assertNoOrangeOrUnderline(page);

    const outDir = path.join(process.cwd(), 'test-results', 'sprint-12-journey');
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({
      path: path.join(outDir, 'admin-journey-mobile-390.png'),
      fullPage: true
    });
  });

  test('empty fixture shows honest empty state', async ({ page }) => {
    await page.goto('/pages/admin-journey.html?fixtures=empty', {
      waitUntil: 'networkidle'
    });
    await expect(page.getByTestId('fixture-banner')).toBeVisible();
    await expect(page.getByTestId('journey-empty')).toBeVisible();
    await expect(page.getByTestId('journey-empty')).toContainText(/לא אספה נתונים|measurement/i);
    await expect(page.getByTestId('main-funnel')).toHaveCount(0);
  });

  test('error fixture shows error state', async ({ page }) => {
    await page.goto('/pages/admin-journey.html?fixtures=error', {
      waitUntil: 'networkidle'
    });
    await expect(page.getByTestId('journey-error')).toBeVisible();
  });

  test('dataUnavailable payload shows query error, not zeros', async ({ page }) => {
    await page.goto('/pages/admin-journey.html?fixtures=empty', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { renderReport } = await import('/assets/js/pages/admin-journey-render.js');
      const root = document.getElementById('journey-report-root');
      document.getElementById('journey-main').hidden = false;
      document.getElementById('journey-auth-gate').hidden = true;
      renderReport(root, {
        success: false,
        dataUnavailable: true,
        meta: {
          dataUnavailable: true,
          indexRequired: true,
          queryError: 'The query requires an index',
          empty: false
        },
        funnel: null
      });
    });
    await expect(page.getByTestId('journey-query-error')).toBeVisible();
    await expect(page.getByTestId('journey-query-error')).toContainText(/אינדקס|index/i);
    await expect(page.getByTestId('main-funnel')).toHaveCount(0);
  });

  test('page is noindex and Specifys.AI branded', async ({ page }) => {
    await page.goto('/pages/admin-journey.html?fixtures=empty', {
      waitUntil: 'domcontentloaded'
    });
    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toMatch(/noindex/i);
    await expect(page.getByTestId('brand')).toContainText('Specifys');
  });

  test('non-fixture path calls configured backend origin with bearer and renders', async ({
    page
  }) => {
    const BEARER = 'e2e-journey-bearer-token';
    const observed = { url: null, authorization: null };

    await page.addInitScript((token) => {
      window.__JOURNEY_E2E_AUTH__ = {
        email: 'specifysai@gmail.com',
        getIdToken: async () => token
      };
    }, BEARER);

    const samplePath = path.join(
      process.cwd(),
      'assets/fixtures/journey-report/sample-report.json'
    );
    const sample = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
    if (sample.meta) delete sample.meta.fixture;

    await page.route(/\/api\/admin\/journey\/report/, async (route) => {
      const req = route.request();
      observed.url = req.url();
      observed.authorization = req.headers().authorization || null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sample)
      });
    });

    await page.goto('/pages/admin-journey.html', { waitUntil: 'networkidle' });

    const configuredBase = await page.evaluate(() => {
      if (typeof window.getApiBaseUrl === 'function') {
        return window.getApiBaseUrl();
      }
      return window.API_BASE_URL || window.BACKEND_URL || '';
    });
    expect(configuredBase).toBe('http://localhost:10000');

    await expect(page.getByTestId('main-funnel')).toBeVisible();
    await expect(page.getByTestId('funnel-count-visit')).toHaveText('18');
    await expect(page.getByTestId('funnel-total-signup_completed')).toContainText('7');
    await expect(page.getByTestId('fixture-banner')).toHaveCount(0);

    expect(observed.url, 'report request URL should be captured').toBeTruthy();
    const requested = new URL(observed.url);
    expect(requested.origin).toBe(configuredBase);
    expect(requested.pathname).toBe('/api/admin/journey/report');
    expect(requested.searchParams.get('range')).toBe('7');
    expect(observed.authorization).toBe(`Bearer ${BEARER}`);

    const outDir = path.join(process.cwd(), 'test-results', 'sprint-12-journey');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'non-fixture-request-url.txt'), observed.url, 'utf8');
    // Exact URL for CI/agent report
    console.log(`NON_FIXTURE_REQUEST_URL=${observed.url}`);
  });

  test('non-fixture dataUnavailable shows error and no zeros', async ({ page }) => {
    const BEARER = 'e2e-journey-bearer-token';

    await page.addInitScript((token) => {
      window.__JOURNEY_E2E_AUTH__ = {
        email: 'specifysai@gmail.com',
        getIdToken: async () => token
      };
    }, BEARER);

    await page.route(/\/api\/admin\/journey\/report/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          dataUnavailable: true,
          meta: {
            dataUnavailable: true,
            indexRequired: true,
            queryError: 'The query requires an index',
            empty: false
          },
          funnel: null
        })
      });
    });

    await page.goto('/pages/admin-journey.html', { waitUntil: 'networkidle' });

    await expect(page.getByTestId('journey-query-error')).toBeVisible();
    await expect(page.getByTestId('journey-query-error')).toContainText(/אינדקס|index/i);
    await expect(page.getByTestId('main-funnel')).toHaveCount(0);
    await expect(page.getByTestId('funnel-count-visit')).toHaveCount(0);
    await expect(page.getByTestId('total-human')).toHaveCount(0);
  });
});
