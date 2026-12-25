import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551|ffc107|fbbf24)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115|255\s*,\s*193)/i;

const WAVE3_PAGES = [
  { url: '/pages/workspace.html?demo=1', brand: 'workspace-brand', shot: 'wave3-workspace-1440' },
  { url: '/pages/pricing.html', brand: 'brand-lockup', shot: 'wave3-pricing-1440' },
  { url: '/pages/profile.html?demo=1', brand: 'brand-lockup', shot: 'wave3-profile-1440' },
  { url: '/pages/auth.html', brand: 'brand-lockup', shot: 'wave3-auth-1440' }
];

async function collectColors(page) {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('body *'));
    return nodes.flatMap((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderColor, s.outlineColor];
    });
  });
}

async function assertNoUnderlinesOnHover(page) {
  const bad = await page.evaluate(async () => {
    const candidates = Array.from(
      document.querySelectorAll('a, button, [role="tab"], .ws-nav__item, .auth-tab, .header-nav-link')
    ).slice(0, 80);
    const hits = [];
    for (const el of candidates) {
      if (!(el instanceof HTMLElement)) continue;
      const before = getComputedStyle(el).textDecorationLine || getComputedStyle(el).textDecoration;
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      el.focus({ preventScroll: true });
      const after = getComputedStyle(el).textDecorationLine || getComputedStyle(el).textDecoration;
      const underlined =
        String(after).includes('underline') || String(before).includes('underline');
      if (underlined) {
        hits.push({
          tag: el.tagName,
          className: String(el.className || '').slice(0, 80),
          text: (el.textContent || '').trim().slice(0, 40),
          before: String(before),
          after: String(after)
        });
      }
      el.blur();
    }
    return hits;
  });
  expect(bad, `underlined controls: ${JSON.stringify(bad.slice(0, 5))}`).toEqual([]);
}

async function assertNoConsoleErrors(page, run) {
  const errors = [];
  const onError = (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  };
  const onPageError = (err) => errors.push(String(err?.message || err));
  page.on('console', onError);
  page.on('pageerror', onPageError);
  try {
    await run();
  } finally {
    page.off('console', onError);
    page.off('pageerror', onPageError);
  }
  const filtered = errors.filter(
    (e) =>
      !/favicon|gtag|googletagmanager|lemon|net::ERR_|Failed to load resource/i.test(e)
  );
  expect(filtered, `console errors: ${filtered.join(' | ')}`).toEqual([]);
}

test.describe('Sprint 8 Wave 3 — Workspace / Pricing / Profile / Auth SaaS UX', () => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 }
  ]) {
    test(`no orange, no hover underlines, logo→/, no console errors @${viewport.width}x${viewport.height}`, async ({
      page
    }) => {
      await page.setViewportSize(viewport);

      for (const entry of WAVE3_PAGES) {
        await assertNoConsoleErrors(page, async () => {
          await page.goto(entry.url, { waitUntil: 'domcontentloaded' });
          if (entry.url.includes('workspace')) {
            await page.waitForSelector('[data-testid="workspace-brand"]', { timeout: 20000 });
          } else if (entry.url.includes('auth')) {
            await page.waitForSelector('[data-testid="brand-lockup"]', { timeout: 15000 });
          } else {
            await page.waitForSelector('[data-testid="site-header"] [data-testid="brand-lockup"], [data-testid="brand-lockup"]', {
              timeout: 15000
            });
          }

          const brand = entry.url.includes('workspace')
            ? page.locator('[data-testid="workspace-brand"]').first()
            : page.locator('[data-testid="brand-lockup"]').first();
          await expect(brand).toBeVisible();
          await expect(brand).toHaveAttribute('href', '/');
          await expect(brand.locator('svg.brand-mark')).toBeVisible();

          const colors = await collectColors(page);
          for (const value of colors) {
            if (!value) continue;
            expect(value, `orange on ${entry.url}: ${value}`).not.toMatch(ORANGE_RE);
          }

          await assertNoUnderlinesOnHover(page);

          // Overflow / overlap smoke: no horizontal document scroll from layout
          const overflowX = await page.evaluate(() => {
            const doc = document.documentElement;
            return doc.scrollWidth - doc.clientWidth;
          });
          expect(overflowX, `horizontal overflow on ${entry.url}`).toBeLessThanOrEqual(2);
        });
      }
    });
  }

  test('workspace 2-click IDE sync copies AGENTS.md with toast', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/workspace.html?demo=1');
    await page.waitForSelector('[data-testid="two-click-ide-sync"]', { timeout: 20000 });
    await expect(page.getByTestId('connect-ide-btn')).toContainText(/Connect Your AI Coder/i);
    await expect(page.getByTestId('two-click-step-1')).toContainText(/AGENTS\.md/i);
    await expect(page.getByTestId('two-click-step-2')).toContainText(/Paste into your AI coding tool/i);

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByTestId('copy-agents-md-btn').click();
    await expect(page.locator('#ws-toast')).toContainText(/AGENTS\.md copied/i);

    await page.getByTestId('copy-paste-guide-btn').click();
    await expect(page.locator('#ws-toast')).toContainText(/Paste instructions copied/i);
  });

  test('pricing Free/Pro cards + founder FAQ', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/pricing.html');
    await expect(page.getByTestId('plan-card-free')).toContainText(/\$0/);
    await expect(page.getByTestId('plan-card-free')).toContainText(/1 full living spec/i);
    await expect(page.getByTestId('plan-card-pro')).toContainText(/\$1\.99/);
    await expect(page.getByTestId('plan-card-pro')).toContainText(/Unlimited specs/i);
    await expect(page.getByRole('heading', { name: /Do I need to know how to code\?/i })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /How does it connect to Cursor or Claude Code\?/i })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Can I cancel anytime\?/i })).toBeVisible();
    await expect(page.locator('[data-product-key="pro_monthly"]').first()).toBeVisible();
  });

  test('auth brand lockup uses SVG and links home', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/auth.html');
    const brand = page.locator('[data-testid="brand-lockup"]').first();
    await expect(brand).toHaveAttribute('href', '/');
    await expect(brand.locator('svg.brand-mark')).toBeVisible();
    await expect(brand).toContainText('Specifys');
    await expect(brand).toContainText('.AI');
    await brand.click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('capture Wave 3 screenshots at 1440×900', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const entry of WAVE3_PAGES) {
      await page.goto(entry.url, { waitUntil: 'domcontentloaded' });

      if (entry.url.includes('workspace')) {
        await page.waitForSelector('[data-testid="workspace-root"]', { timeout: 20000 });
        await page.waitForSelector('[data-testid="two-click-ide-sync"]', { timeout: 20000 });
      } else if (entry.url.includes('auth')) {
        await page.waitForSelector('[data-testid="brand-lockup"]');
      } else if (entry.url.includes('profile')) {
        await page.waitForSelector('.profile-container', { timeout: 15000 });
        await page.waitForTimeout(800);
        await page.evaluate(() => {
          if (!/\/pages\/profile\.html/.test(window.location.pathname)) return;
          const name = document.getElementById('user-name');
          const email = document.getElementById('user-email');
          const initial = document.getElementById('avatar-initial');
          if (name && (!name.textContent || /loading/i.test(name.textContent))) {
            name.textContent = 'Alex Founder';
          }
          if (email && (!email.textContent || /loading/i.test(email.textContent))) {
            email.textContent = 'alex@example.com';
          }
          if (initial) initial.textContent = 'A';
          const banner = document.getElementById('profile-upgrade-banner');
          if (banner) {
            banner.hidden = false;
            banner.removeAttribute('hidden');
          }
          const specs = document.getElementById('specs-count');
          const remaining = document.getElementById('specs-remaining-count');
          const tools = document.getElementById('saved-tools-count');
          if (specs) specs.textContent = '1';
          if (remaining) remaining.textContent = '0';
          if (tools) tools.textContent = '0';
          const container = document.getElementById('workspace-container');
          if (container) {
            container.innerHTML = `
              <div class="workspace-item new-spec" data-item-id="demo-spec">
                <div class="workspace-item-header">
                  <div class="workspace-item-title-row">
                    <h4 class="workspace-item-title">Habitide — habit tracker</h4>
                  </div>
                  <p class="workspace-item-description">Living Specifys.AI plan ready for your AI coder.</p>
                </div>
                <div class="workspace-item-footer">
                  <div class="workspace-item-dates"><small>Created: Dec 25, 2026</small></div>
                  <div class="workspace-item-actions">
                    <a href="/pages/spec-v2.html?demo=1" class="workspace-view-btn">Open Spec</a>
                    <a href="/pages/workspace.html?demo=1" class="workspace-view-btn workspace-view-btn--secondary">Open Workspace</a>
                  </div>
                </div>
              </div>`;
          }
        });
      } else {
        await page.waitForSelector('[data-testid="site-header"], [data-testid="brand-lockup"]');
      }

      await page.screenshot({
        path: path.join(ARTIFACTS, `${entry.shot}.png`),
        fullPage: false
      });
    }
  });
});


