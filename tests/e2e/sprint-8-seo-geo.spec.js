import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const ARTIFACTS = '/opt/cursor/artifacts';

const PAGES = [
  {
    path: '/pages/ai-app-spec-founders.html',
    testId: 'seo-landing-founders',
    h1: 'AI App Specification Workspace for Non-Technical Founders',
    shot: 'seo-founders-1440',
    schemaTypes: ['SoftwareApplication', 'BreadcrumbList', 'FAQPage']
  },
  {
    path: '/pages/cursor-claude-spec-workspace.html',
    testId: 'seo-landing-ide',
    h1: 'Living Specification Workspace for Cursor, Claude Code & Codex',
    shot: 'seo-ide-workspace-1440',
    schemaTypes: ['SoftwareApplication', 'BreadcrumbList', 'FAQPage']
  },
  {
    path: '/pages/spec-examples.html',
    testId: 'seo-landing-examples',
    h1: 'Interactive App Specification Examples (Spec 2.0)',
    shot: 'seo-examples-1440',
    schemaTypes: ['CollectionPage', 'ItemList', 'BreadcrumbList']
  }
];

const NEW_SITEMAP_URLS = [
  'https://www.specifys-ai.com/pages/ai-app-spec-founders.html',
  'https://www.specifys-ai.com/pages/cursor-claude-spec-workspace.html',
  'https://www.specifys-ai.com/pages/spec-examples.html',
  'https://www.specifys-ai.com/pages/new-spec.html'
];

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551|fbbf24|f59e0b)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115|251\s*,\s*191)/i;

const VIEWPORTS = [
  { width: 1440, height: 900, shot: true },
  { width: 390, height: 844, shot: false }
];

function ignoreConsole(text) {
  return /Failed to load resource|ERR_CONNECTION_REFUSED|net::ERR_|\/_vercel\/insights|firebase|googleapis|googletagmanager|ResizeObserver|fonts\.gstatic|cdnjs\.cloudflare/i.test(
    text
  );
}

function collectSchemaTypes(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, out);
    return out;
  }
  if (typeof node['@type'] === 'string') out.add(node['@type']);
  if (Array.isArray(node['@type'])) {
    for (const t of node['@type']) out.add(t);
  }
  if (node['@graph']) collectSchemaTypes(node['@graph'], out);
  return out;
}

test.describe('Sprint 8 Wave 4 — SEO/GEO landing pages', () => {
  for (const pageMeta of PAGES) {
    for (const viewport of VIEWPORTS) {
      test(`${pageMeta.path} @${viewport.width}×${viewport.height}`, async ({ page }) => {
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
        await page.goto(pageMeta.path, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(`[data-testid="${pageMeta.testId}"]`);
        await page.waitForSelector('[data-testid="site-header"]');

        const h1 = page.locator('h1');
        await expect(h1).toHaveCount(1);
        await expect(h1).toHaveText(pageMeta.h1);

        // Canonical
        const canonical = page.locator('link[rel="canonical"]');
        await expect(canonical).toHaveAttribute('href', `https://www.specifys-ai.com${pageMeta.path}`);

        // Brand lockup → /
        const brand = page.locator('[data-testid="site-header"] [data-testid="brand-lockup"]');
        await expect(brand).toHaveAttribute('href', '/');
        await expect(brand.locator('svg.brand-mark')).toBeVisible();
        await expect(brand.locator('.brand-wordmark')).toContainText('Specifys');
        await expect(brand.locator('.brand-ai')).toHaveText('.AI');

        // Primary CTAs present
        await expect(page.getByTestId('cta-live-spec')).toHaveAttribute('href', '/pages/spec-v2.html');
        await expect(page.getByTestId('cta-new-spec')).toHaveAttribute('href', '/pages/new-spec.html');

        // Header height (desktop single-row budget)
        if (viewport.width >= 1024) {
          const headerBox = await page.locator('[data-testid="site-header"]').boundingBox();
          expect(headerBox?.height ?? 999).toBeLessThanOrEqual(72);
        }

        // JSON-LD parses with required types
        const ldBlocks = await page.locator('script[type="application/ld+json"]').allTextContents();
        expect(ldBlocks.length, 'expected at least one JSON-LD block').toBeGreaterThan(0);
        const types = new Set();
        for (const raw of ldBlocks) {
          let parsed;
          expect(() => {
            parsed = JSON.parse(raw);
          }, `JSON-LD parse error on ${pageMeta.path}`).not.toThrow();
          collectSchemaTypes(parsed, types);
        }
        for (const needed of pageMeta.schemaTypes) {
          expect(types.has(needed), `missing schema type ${needed} on ${pageMeta.path}`).toBe(true);
        }

        // No orange/amber in computed styles of landing content
        const colors = await page.evaluate(() => {
          const root = document.querySelector('.seo-landing');
          if (!root) return [];
          const nodes = [root, ...root.querySelectorAll('*')];
          return nodes.flatMap((el) => {
            const s = getComputedStyle(el);
            return [s.color, s.backgroundColor, s.borderColor];
          });
        });
        for (const value of colors) {
          if (!value) continue;
          expect(value, `unexpected orange/amber: ${value}`).not.toMatch(ORANGE_RE);
        }

        // Zero underlines at rest and on hover for landing links
        const underlineIssues = await page.evaluate(async () => {
          const links = Array.from(document.querySelectorAll('.seo-landing a'));
          const issues = [];
          for (const a of links) {
            const rest = getComputedStyle(a).textDecorationLine;
            if (rest && rest !== 'none') {
              issues.push({ href: a.getAttribute('href'), state: 'rest', value: rest });
            }
            a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            const hover = getComputedStyle(a).textDecorationLine;
            if (hover && hover !== 'none') {
              issues.push({ href: a.getAttribute('href'), state: 'hover', value: hover });
            }
          }
          return issues;
        });
        expect(underlineIssues, `underline issues on ${pageMeta.path}`).toEqual([]);

        // No horizontal overflow
        const overflow = await page.evaluate(() => {
          const doc = document.documentElement;
          return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
        });
        expect(overflow.scrollWidth, `horizontal overflow on ${pageMeta.path}`).toBeLessThanOrEqual(
          overflow.clientWidth + 1
        );

        // Specifys.AI casing (not Specifys.ai)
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
        expect(badCopy, `Specifys.ai casing on ${pageMeta.path}`).toEqual([]);

        expect(consoleErrors, `console errors on ${pageMeta.path}`).toEqual([]);

        if (viewport.shot && viewport.width === 1440) {
          fs.mkdirSync(ARTIFACTS, { recursive: true });
          await page.screenshot({
            path: path.join(ARTIFACTS, `${pageMeta.shot}.png`),
            fullPage: false
          });
        }
      });
    }
  }

  test('clicking Specifys.AI logo navigates home from founders page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/ai-app-spec-founders.html');
    await page.click('[data-testid="site-header"] [data-testid="brand-lockup"]');
    await expect(page).toHaveURL(/\/$/);
  });

  test('spec-examples gallery lists 10 examples', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/spec-examples.html');
    await expect(page.locator('.seo-example')).toHaveCount(10);
    await expect(page.getByRole('heading', { name: 'Pipeflow CRM' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Habitide' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ReviewerMCP' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'LoyalCart' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'GlowDesk' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'MathTrack' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ClientSprint' })).toBeVisible();
  });

  test('FAQ accordion opens on founders page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/ai-app-spec-founders.html');
    const first = page.locator('.seo-faq__item').first();
    await expect(first).not.toHaveAttribute('open', '');
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');
  });

  test('sitemap.xml is valid XML and contains existing + 4 new URLs', async () => {
    const xmlPath = path.join(REPO_ROOT, 'sitemap.xml');
    const xml = fs.readFileSync(xmlPath, 'utf8');
    expect(xml.startsWith('<?xml')).toBe(true);

    const parser = new XMLParser({
      ignoreAttributes: false,
      removeNSPrefix: true
    });
    let parsed;
    expect(() => {
      parsed = parser.parse(xml);
    }).not.toThrow();

    const urls = parsed?.urlset?.url;
    expect(Array.isArray(urls), 'sitemap url entries should be an array').toBe(true);
    expect(urls.length).toBeGreaterThan(50);

    const locs = urls.map((u) => u.loc);
    // Preserve existing high-value URLs
    expect(locs).toContain('https://www.specifys-ai.com/');
    expect(locs).toContain('https://www.specifys-ai.com/pages/spec-v2.html');
    expect(locs).toContain('https://www.specifys-ai.com/pages/workspace.html');
    expect(locs).toContain('https://www.specifys-ai.com/pages/how.html');

    for (const loc of NEW_SITEMAP_URLS) {
      expect(locs, `missing sitemap URL ${loc}`).toContain(loc);
      const entry = urls.find((u) => u.loc === loc);
      expect(String(entry.lastmod)).toBe('2026-12-25');
    }
  });

  test('llms.txt references new SEO pages and pricing', async () => {
    const txt = fs.readFileSync(path.join(REPO_ROOT, 'llms.txt'), 'utf8');
    expect(txt).toMatch(/Free \$0/i);
    expect(txt).toMatch(/\$1\.99\/mo/i);
    expect(txt).toContain('/pages/ai-app-spec-founders.html');
    expect(txt).toContain('/pages/cursor-claude-spec-workspace.html');
    expect(txt).toContain('/pages/spec-examples.html');
    expect(txt).toContain('/pages/new-spec.html');
    expect(txt).toMatch(/60-Second Idea Wizard/i);
    expect(txt).toMatch(/non-technical founders/i);
    expect(txt).toMatch(/Cursor/i);
    expect(txt).toMatch(/Claude Code/i);
    expect(txt).toMatch(/Codex/i);
  });
});
