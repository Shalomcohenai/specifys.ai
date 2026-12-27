import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';
const H1 = 'From rough idea to a living product plan — in three steps.';
const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;

const VIEWPORTS = [
  { width: 1440, height: 900, shot: true },
  { width: 1280, height: 800, shot: false },
  { width: 1024, height: 800, shot: false },
  { width: 768, height: 1024, shot: false },
  { width: 390, height: 844, shot: true }
];

function ignoreConsole(text) {
  return /Failed to load resource|ERR_CONNECTION_REFUSED|net::ERR_|\/_vercel\/insights|firebase|googleapis|googletagmanager|ResizeObserver/i.test(
    text
  );
}

test.describe('How It Works — centered control plane', () => {
  for (const viewport of VIEWPORTS) {
    test(`layout + craft @${viewport.width}`, async ({ page }) => {
      const consoleErrors = [];
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        if (ignoreConsole(text)) return;
        consoleErrors.push(text);
      });
      page.on('pageerror', (err) => {
        const text = String(err);
        if (ignoreConsole(text)) return;
        consoleErrors.push(text);
      });

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/pages/how.html');
      await page.waitForSelector('.how-v2');
      await page.waitForSelector('[data-testid="site-header"]');

      const h1 = page.locator('h1');
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(H1);

      const header = page.locator('[data-testid="site-header"]');
      const headerBox = await header.boundingBox();
      expect(headerBox?.height ?? 999).toBeLessThanOrEqual(72);

      const brand = page.locator('[data-testid="site-header"] [data-testid="brand-lockup"]');
      await expect(brand).toHaveAttribute('href', '/');
      await expect(brand.locator('svg.brand-mark')).toBeVisible();

      // Centered shells: |left - right| <= 2px at 1440
      if (viewport.width === 1440) {
        const deltas = await page.evaluate(() => {
          const shells = Array.from(document.querySelectorAll('.how-shell'));
          return shells.map((el) => {
            const rect = el.getBoundingClientRect();
            const left = rect.left;
            const right = window.innerWidth - rect.right;
            return { left, right, delta: Math.abs(left - right) };
          });
        });
        expect(deltas.length).toBeGreaterThan(0);
        for (const d of deltas) {
          expect(d.delta, `shell centering delta ${d.delta}`).toBeLessThanOrEqual(2);
        }
      }

      // No horizontal overflow
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth
        };
      });
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

      // Zero orange in computed styles on page chrome
      const colors = await page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('.how-v2 *, [data-testid="site-header"] *'));
        return nodes.flatMap((el) => {
          const s = getComputedStyle(el);
          return [s.color, s.backgroundColor, s.borderColor];
        });
      });
      for (const value of colors) {
        if (!value) continue;
        expect(value, `unexpected orange: ${value}`).not.toMatch(ORANGE_RE);
      }

      // Zero lowercase Specifys.ai in visible text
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
      expect(badCopy).toEqual([]);

      // Pipeline + stages + FAQ + final CTA present
      await expect(page.locator('.how-pipeline')).toBeVisible();
      await expect(page.locator('.how-pipeline__step')).toHaveCount(3);
      await expect(page.locator('.how-stage')).toHaveCount(3);
      await expect(page.locator('.how-ide-card')).toHaveCount(3);
      await expect(page.locator('.how-faq__item')).toHaveCount(5);
      await expect(page.locator('.how-final')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Create Your Free Spec in 60s' }).first()).toHaveAttribute(
        'href',
        '/pages/new-spec.html'
      );

      if (viewport.shot) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: path.join(ARTIFACTS, `how-it-works-hero-${viewport.width}.png`),
          fullPage: false
        });
        await page.screenshot({
          path: path.join(ARTIFACTS, `how-it-works-full-${viewport.width}.png`),
          fullPage: true
        });
      }

      expect(consoleErrors, `console errors @${viewport.width}`).toEqual([]);
    });
  }
});
