import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';
const H1 = 'Turn your app idea into a living product spec in 60 seconds.';
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;

const TEMPLATE_IDS = [
  'saas-crm',
  'habit-tracker-mobile',
  'ai-support-agent',
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool'
];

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

async function waitForDemo(page) {
  await page.waitForSelector('.hv-demo-shell', { timeout: 10000 });
  await page.waitForSelector('[data-demo-template-select]', { timeout: 10000 });
}

test.describe('Homepage App Development Control Plane', () => {
  for (const viewport of VIEWPORTS) {
    for (const mode of ['signed-out', 'signed-in']) {
      test(`structure + craft @${viewport.width} ${mode}`, async ({ page }) => {
        const consoleErrors = [];
        const ignoreConsole = (text) =>
          /Failed to load resource|ERR_CONNECTION_REFUSED|net::ERR_|\/_vercel\/insights|firebase|googleapis|googletagmanager|ResizeObserver/i.test(
            text
          );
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

        await page.setViewportSize(viewport);
        await page.goto('/');
        await page.waitForSelector('[data-testid="site-header"]');
        if (mode === 'signed-in') await injectSignedInHeader(page);

        const h1 = page.locator('h1');
        await expect(h1).toHaveCount(1);
        await expect(h1).toHaveText(H1);
        await expect(h1).not.toContainText(/Spec 2\.0|Workspace v2|MCP|Mission Control/i);

        if (viewport.width === 1440 || viewport.width === 390) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: path.join(ARTIFACTS, `home-control-plane-${mode}-${viewport.width}.png`),
            fullPage: false
          });
          if (viewport.width === 1440 && mode === 'signed-out') {
            await page.waitForSelector('[data-bd-tasks] .hv-bd-task');
            await page.screenshot({
              path: path.join(ARTIFACTS, 'home-breakdown-in-motion-1440.png'),
              fullPage: false
            });
            await page.locator('#demo').scrollIntoViewIfNeeded();
            await page.screenshot({
              path: path.join(ARTIFACTS, 'home-demo-section-1440.png'),
              fullPage: false
            });
            await page.screenshot({
              path: path.join(ARTIFACTS, 'home-full-page-1440.png'),
              fullPage: true
            });
          }
          if (viewport.width === 390 && mode === 'signed-out') {
            await page.waitForSelector('[data-bd-tasks] .hv-bd-task');
            await page.screenshot({
              path: path.join(ARTIFACTS, 'home-breakdown-mobile-390.png'),
              fullPage: false
            });
          }
        }

        const sections = page.locator('[data-home-section]');
        await expect(sections).toHaveCount(7);
        const order = await sections.evaluateAll((nodes) =>
          nodes.map((n) => n.getAttribute('data-home-section'))
        );
        expect(order).toEqual(['1', '2', '3', '4', '5', '6', '7']);

        const header = page.locator('[data-testid="site-header"]');
        const box = await header.boundingBox();
        expect(box?.height ?? 999).toBeLessThanOrEqual(72);

        const brand = page.locator('[data-testid="site-header"] [data-testid="brand-lockup"]');
        await expect(brand.locator('svg.brand-mark')).toBeVisible();
        await expect(brand).toHaveAttribute('href', '/');

        await expect(page.locator('.header-right >> text=Pricing')).toHaveCount(0);

        const plane = page.locator('[data-control-plane]');
        await expect(plane).toBeVisible();
        await expect(plane.locator('.hv-bd-sub')).toHaveCount(4);
        await expect(plane.locator('[data-bd-node="idea"]')).toContainText('Your App Idea');
        await expect(plane.locator('[data-bd-node="idea"]')).toContainText('Habitide');
        await expect(plane.locator('code').filter({ hasText: 'REQ-001 → REQ-012' })).toBeVisible();
        await expect(plane.locator('code').filter({ hasText: 'SCR-001 → SCR-008' })).toBeVisible();
        await expect(plane.locator('code').filter({ hasText: 'TASK-001 → TASK-021' })).toBeVisible();
        await expect(plane.locator('[data-bd-node="ide"]')).toContainText('Synced to AI Agents');
        await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Cursor' })).toBeVisible();
        await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Claude Code' })).toBeVisible();
        await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Codex' })).toBeVisible();
        await expect(plane.locator('[data-bd-detail]')).toBeVisible();
        await expect(plane.locator('[data-bd-tasks] .hv-bd-task')).toHaveCount(3);
        await expect(plane.locator('[data-bd-highlights] li')).toHaveCount(3);
        // Autoplay advances every 6s; pin stage 1 before asserting its copy so slower runs stay deterministic.
        await plane.locator('[data-bd-sub="1"]').click();
        await expect(plane.locator('[data-bd-sub="1"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(plane.locator('[data-bd-tasks]')).toContainText('REQ-001');
        await expect(plane.locator('[data-bd-highlights]')).toContainText('Every requirement gets a stable REQ ID');
        await expect(plane.locator('.hv-bd-pulse')).toHaveCount(0);
        await expect(plane.locator('[data-bd-phase]')).toHaveCount(4);
        await expect(plane.locator('[data-bd-toggle]')).toHaveCount(0);
        await expect(plane.getByRole('button', { name: 'Pause' })).toHaveCount(0);
        await expect(plane.locator('[data-bd-sub][role="tab"]')).toHaveCount(0);
        await expect(plane.locator('[data-bd-phase][role="tab"]')).toHaveCount(0);

        await plane.locator('[data-bd-sub="2"]').click();
        await expect(plane.locator('[data-bd-tasks]')).toContainText('SCR-001');
        await expect(plane.locator('[data-bd-tasks]')).toContainText('Onboarding');
        await expect(plane.locator('[data-bd-highlights]')).toContainText('Every screen maps');
        await expect(plane.locator('[data-bd-sub="2"]')).toHaveClass(/is-active/);
        await expect(plane.locator('[data-bd-sub="2"]')).toHaveAttribute('aria-pressed', 'true');

        const h1Align = await h1.evaluate((el) => getComputedStyle(el).textAlign);
        expect(h1Align).toBe('center');
        const h1Font = await h1.evaluate((el) => getComputedStyle(el).fontFamily);
        expect(h1Font.toLowerCase()).toContain('ibm plex sans');
        const ledeFont = await page.locator('.hv-hero__lede p').first().evaluate((el) => getComputedStyle(el).fontFamily);
        expect(ledeFont.toLowerCase()).toContain('ibm plex sans');

        await expect(page.locator('.hv-hero .hv-btn--primary')).toHaveAttribute('href', '/pages/new-spec.html');
        await expect(page.locator('.hv-hero .hv-btn--secondary')).toHaveAttribute('href', '/pages/spec-v2.html');

        await waitForDemo(page);
        const templateSelect = page.locator('[data-demo-template-select]');
        await expect(templateSelect).toBeVisible();
        await expect(page.locator('[data-demo-template]')).toHaveCount(6);
        await expect(page.locator('.hv-demo-tab')).toHaveCount(5);

        const traceTexts = [];
        for (const id of TEMPLATE_IDS) {
          await templateSelect.selectOption(id);
          await expect(templateSelect).toHaveValue(id);
          await page.locator('[data-demo-tab="traceability"]').click();
          const matrix = page.locator('.hv-matrix tbody');
          await expect(matrix.locator('tr')).toHaveCount(4);
          traceTexts.push((await matrix.innerText()).trim());
        }
        expect(new Set(traceTexts).size).toBe(6);

        await page.locator('[data-demo-tab="brief"]').click();
        const openLinks = page.locator('.hv-demo-open a');
        await expect(openLinks.first()).toBeVisible();
        const href = await openLinks.first().getAttribute('href');
        expect(href).toMatch(/\/pages\/(spec-v2|workspace)\.html\?demo=1&id=/);

        const stackCopy = await page.locator('.hv-stack-card').evaluateAll((cards) =>
          cards.map((card) => (card.textContent || '').replace(/\s+/g, ' ').trim())
        );
        expect(stackCopy).toHaveLength(3);
        expect(new Set(stackCopy).size).toBe(3);
        expect(stackCopy[0]).toMatch(/Remote MCP/);
        expect(stackCopy[1]).toMatch(/Claude Code|compiled task prompts/i);
        expect(stackCopy[2]).toMatch(/TASK-xxx|Codex/i);

        const scrollBtn = page.locator('#scrollToTop');
        if (await scrollBtn.count()) {
          const scrollPos = await scrollBtn.evaluate((el) => {
            const s = getComputedStyle(el);
            return { left: s.left, right: s.right };
          });
          expect(scrollPos.left === 'auto' || Number.parseFloat(scrollPos.left) > 200 || scrollPos.right !== 'auto').toBeTruthy();
        }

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

        const colors = await page.evaluate(() => {
          const nodes = Array.from(document.querySelectorAll('.home-v2 *, .thematic-header *'));
          return nodes.flatMap((el) => {
            const s = getComputedStyle(el);
            return [s.color, s.backgroundColor, s.borderColor];
          });
        });
        for (const value of colors) {
          if (!value) continue;
          expect(value, `unexpected orange: ${value}`).not.toMatch(ORANGE_RE);
        }

        const overflow = await page.evaluate(() => {
          const doc = document.documentElement;
          return {
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth
          };
        });
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

        if (viewport.width === 390) {
          const clipped = await page.evaluate(() => {
            const vw = 390;
            const root = document.querySelector('[data-control-plane] .hv-breakdown__stage')
              || document.querySelector('[data-control-plane]');
            if (!root) return [{ missing: true }];
            const hits = [];
            const walk = (el) => {
              const style = getComputedStyle(el);
              if (style.display === 'none' || style.visibility === 'hidden') return;
              const rect = el.getBoundingClientRect();
              if (rect.width < 1 || rect.height < 1) return;
              if (rect.left < -0.5 || rect.right > vw + 0.5) {
                hits.push({
                  cls: String(el.className || '').slice(0, 80),
                  left: Math.round(rect.left),
                  right: Math.round(rect.right)
                });
              }
              for (const child of el.children) walk(child);
            };
            walk(root);
            return hits;
          });
          expect(clipped).toEqual([]);
        }

        expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
      });
    }
  }

  test('demo CTAs resolve with 200', async ({ page, request, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await waitForDemo(page);

    const paths = new Set([
      '/pages/new-spec.html',
      '/pages/workspace.html?demo=1',
      '/pages/spec-v2.html',
      '/pages/spec-v2.html?demo=1',
      '/pages/how.html'
    ]);
    for (const id of TEMPLATE_IDS) {
      paths.add(`/pages/spec-v2.html?demo=1&id=${id}`);
      paths.add(`/pages/workspace.html?demo=1&id=${id}`);
    }

    for (const rel of paths) {
      const res = await request.get(`${baseURL}${rel}`);
      expect(res.status(), rel).toBeLessThan(400);
    }
  });
});
