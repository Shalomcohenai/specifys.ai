import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS = '/opt/cursor/artifacts';

const MARKETING_PAGES = [
  '/',
  '/pages/how.html',
  '/pages/why.html',
  '/pages/example-specs.html',
  '/pages/pricing.html',
  '/pages/mcp.html',
  '/pages/about.html',
  '/pages/contact.html',
  '/pages/compare.html',
  '/pages/integrations.html',
  '/blog/',
  '/academy.html',
  '/pages/spec-v2.html?demo=1&id=saas-crm',
  '/pages/workspace.html?demo=1'
];

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;

const DESKTOP_WIDTHS = [1440, 1280, 1024];

async function injectSignedInHeader(page) {
  await page.evaluate(() => {
    const authButtons = document.getElementById('auth-buttons');
    if (authButtons) {
      authButtons.innerHTML = `
        <a href="/pages/profile.html" class="user-info" data-testid="header-user-pill" aria-label="Account: specifys-ai">
          <div class="user-avatar" aria-hidden="true">S</div>
          <span>specifys-ai</span>
        </a>
      `;
    }
    const credits = document.getElementById('credits-display');
    if (credits) {
      credits.classList.add('hidden');
      credits.setAttribute('hidden', '');
      credits.style.display = 'none';
    }
  });
}

async function injectSignedInAppToolbar(page) {
  await page.evaluate(() => {
    const slots = document.querySelectorAll('[data-role="auth-slot"], .s2-auth-slot, .ws-auth-slot');
    slots.forEach((slot) => {
      slot.innerHTML = `
        <span class="s2-auth-badge ws-auth-badge" data-testid="auth-user-badge" title="specifys-ai">
          <span class="s2-auth-avatar" aria-hidden="true">S</span>
          <span class="s2-auth-name">specifys-ai</span>
        </span>
        <button type="button" class="s2-btn s2-btn-ghost ws-btn ws-btn--ghost" data-action="sign-out" data-testid="auth-sign-out">Sign Out</button>
      `;
    });
  });
}

function assertNoOrangeInComputed(styles) {
  for (const value of styles) {
    if (!value) continue;
    expect(value, `unexpected orange color: ${value}`).not.toMatch(ORANGE_RE);
  }
}

test.describe('SaaS brand foundation', () => {
  test('marketing header is single-row at desktop (signed-out and signed-in)', async ({ page }) => {
    for (const width of DESKTOP_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.waitForSelector('[data-testid="site-header"]');

      for (const mode of ['signed-out', 'signed-in']) {
        if (mode === 'signed-in') await injectSignedInHeader(page);

        const header = page.locator('[data-testid="site-header"]');
        const box = await header.boundingBox();
        expect(box?.height ?? 999, `${mode} header height @${width}`).toBeLessThanOrEqual(72);

        const tops = await page.evaluate(() => {
          const headerEl = document.querySelector('[data-testid="site-header"]');
          const items = [
            headerEl.querySelector('[data-testid="brand-lockup"]'),
            ...headerEl.querySelectorAll('.header-nav-link'),
            headerEl.querySelector('.header-nav-cta'),
            headerEl.querySelector('.auth-btn, .user-info, [data-testid="header-user-pill"]')
          ].filter(Boolean);
          return items.map((el) => el.getBoundingClientRect().top);
        });
        expect(Math.max(...tops) - Math.min(...tops), `${mode} row delta @${width}`).toBeLessThan(20);

        const pricingButtons = page.locator('.header-right >> text=Pricing');
        await expect(pricingButtons).toHaveCount(0);

        const brand = page.locator('[data-testid="site-header"] [data-testid="brand-lockup"]');
        await expect(brand.locator('svg.brand-mark')).toBeVisible();
        await expect(brand).toHaveAttribute('href', '/');

        const colors = await page.evaluate(() => {
          const nodes = Array.from(document.querySelectorAll('.thematic-header *'));
          return nodes.flatMap((el) => {
            const s = getComputedStyle(el);
            return [s.color, s.backgroundColor, s.borderColor];
          });
        });
        assertNoOrangeInComputed(colors);
      }
    }
  });

  test('brand lockups link home across all 14 pages + footer', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const url of MARKETING_PAGES) {
      await page.goto(url);
      const isApp = url.includes('spec-v2') || url.includes('workspace');

      if (isApp) {
        const brandTestId = url.includes('workspace') ? 'workspace-brand' : 'spec-v2-brand';
        const homeTestId = url.includes('workspace') ? 'workspace-home-link' : 'spec-v2-home-link';
        await page.waitForSelector(`[data-testid="${brandTestId}"]`, { timeout: 20000 });
        const brand = page.locator(`[data-testid="${brandTestId}"]`).first();
        await expect(brand).toHaveAttribute('href', '/');
        await expect(brand).toHaveAttribute('aria-label', 'Specifys.AI — Back to Home');
        await expect(brand.locator('svg.brand-mark')).toBeVisible();
        const home = page.locator(`[data-testid="${homeTestId}"]`).first();
        await expect(home).toBeVisible();
        await expect(home).toHaveAttribute('href', '/');
        await expect(home).toContainText('Home');
      } else {
        await page.waitForSelector('[data-testid="brand-lockup"]');
        const headerBrand = page.locator('[data-testid="site-header"] [data-testid="brand-lockup"]').first();
        await expect(headerBrand).toHaveAttribute('href', '/');
        await expect(headerBrand.locator('svg.brand-mark')).toBeVisible();

        const footerBrand = page.locator('footer.site-footer [data-testid="brand-lockup"]').first();
        await expect(footerBrand).toHaveAttribute('href', '/');
      }

      // No visible lowercase Specifys.ai (exclude URLs/domains in href/src)
      const badCopy = await page.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const hits = [];
        let node;
        while ((node = walker.nextNode())) {
          const text = node.textContent || '';
          if (/Specifys\.ai/.test(text)) hits.push(text.trim().slice(0, 80));
        }
        return hits;
      });
      expect(badCopy, `Specifys.ai casing on ${url}`).toEqual([]);
    }
  });

  test('clicking header brand navigates to /', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/pages/how.html');
    await page.click('[data-testid="site-header"] [data-testid="brand-lockup"]');
    await expect(page).toHaveURL(/\/$/);
  });

  test('clicking Spec 2.0 and Workspace brands navigates to /', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm');
    await page.waitForSelector('[data-testid="spec-v2-brand"]');
    await expect(page.locator('[data-testid="spec-v2-brand"]')).toHaveAttribute(
      'aria-label',
      'Specifys.AI — Back to Home'
    );
    await page.click('[data-testid="spec-v2-brand"]');
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/pages/workspace.html?demo=1');
    await page.waitForSelector('[data-testid="workspace-brand"]');
    await expect(page.locator('[data-testid="workspace-brand"]')).toHaveAttribute(
      'aria-label',
      'Specifys.AI — Back to Home'
    );
    await page.click('[data-testid="workspace-brand"]');
    await expect(page).toHaveURL(/\/$/);
  });

  test('explicit Home links on Spec 2.0 and Workspace navigate to /', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm');
    await page.waitForSelector('[data-testid="spec-v2-home-link"]', { timeout: 20000 });
    const specHome = page.locator('[data-testid="spec-v2-home-link"]');
    await expect(specHome).toBeVisible();
    await expect(specHome).toHaveAttribute('href', '/');
    await expect(specHome).toContainText('Home');
    await specHome.click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/pages/workspace.html?demo=1');
    await page.waitForSelector('[data-testid="workspace-home-link"]', { timeout: 20000 });
    const wsHome = page.locator('[data-testid="workspace-home-link"]');
    await expect(wsHome).toBeVisible();
    await expect(wsHome).toHaveAttribute('href', '/');
    await expect(wsHome).toContainText('Home');
    await wsHome.click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('app toolbars are cohesive (signed-out and signed-in) with screenshots', async ({ page }) => {
    for (const [url, brandId, homeId, shotPrefix] of [
      ['/pages/spec-v2.html?demo=1&id=saas-crm', 'spec-v2-brand', 'spec-v2-home-link', 'spec-v2-toolbar'],
      ['/pages/workspace.html?demo=1', 'workspace-brand', 'workspace-home-link', 'workspace-toolbar']
    ]) {
      for (const { width, height } of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 }
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        await page.waitForSelector(`[data-testid="${brandId}"]`, { timeout: 20000 });
        await page.waitForSelector(`[data-testid="${homeId}"]`, { timeout: 20000 });

        for (const mode of ['signed-out', 'signed-in']) {
          if (mode === 'signed-in') await injectSignedInAppToolbar(page);

          const topbar = page.locator('.s2-topbar, .ws-topbar').first();
          await expect(topbar).toBeVisible();
          await expect(page.locator(`[data-testid="${brandId}"] svg.brand-mark`)).toBeVisible();
          await expect(page.locator(`[data-testid="${homeId}"]`)).toBeVisible();
          await expect(page.locator(`[data-testid="${homeId}"]`)).toHaveAttribute('href', '/');

          // No mono slug pill cluttering the Spec 2.0 action row
          if (url.includes('spec-v2')) {
            await expect(page.locator('.s2-topbar-meta [data-testid="spec-id"]')).toHaveCount(0);
            const demo = page.locator('[data-testid="spec-source"]');
            if (await demo.count()) {
              const font = await demo.evaluate((el) => getComputedStyle(el).fontFamily);
              expect(font.toLowerCase()).toContain('plex sans');
            }
          }

          const btnFonts = await page.evaluate(() => {
            const btns = Array.from(
              document.querySelectorAll(
                '.s2-topbar .s2-btn, .ws-topbar .ws-btn, .s2-topbar .s2-home-link, .ws-topbar .ws-home-link'
              )
            );
            return btns.map((el) => {
              const s = getComputedStyle(el);
              return {
                fontFamily: s.fontFamily,
                fontWeight: s.fontWeight,
                height: Math.round(parseFloat(s.height)),
                radius: s.borderRadius,
                color: s.color
              };
            });
          });
          for (const b of btnFonts) {
            expect(b.fontFamily.toLowerCase()).toContain('plex sans');
            expect(b.height).toBeGreaterThanOrEqual(30);
            expect(b.height).toBeLessThanOrEqual(40);
            expect(b.radius).toMatch(/^8px/);
            const weight = Number(b.fontWeight);
            expect(weight === 500 || weight === 600 || b.fontWeight === '500' || b.fontWeight === '600').toBeTruthy();
            expect(b.color).not.toMatch(ORANGE_RE);
          }

          await page.screenshot({
            path: path.join(ARTIFACTS, `${shotPrefix}-${mode}-${width}.png`),
            fullPage: false
          });
        }
      }
    }
  });

  test('homepage header screenshots signed-out and signed-in', async ({ page }) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto('/');
      await page.waitForSelector('[data-testid="site-header"]');

      await page.screenshot({
        path: path.join(ARTIFACTS, `home-header-signed-out-${width}.png`),
        fullPage: false
      });

      if (width >= 1024) {
        await injectSignedInHeader(page);
        await page.screenshot({
          path: path.join(ARTIFACTS, `home-header-signed-in-${width}.png`),
          fullPage: false
        });
      }
    }
  });
});
