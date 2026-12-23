import { test, expect } from '@playwright/test';

const SPEC_TEMPLATES = [
  'saas-crm',
  'habit-tracker-mobile',
  'ai-support-agent',
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool'
];

test.describe('Sprint 7C production gaps', () => {
  test('homepage demo fits fully at 390px with no clipped shell descendants', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseURL}/`);
    await page.waitForSelector('.hv-demo-shell', { timeout: 10000 });
    const shell = page.locator('.hv-demo-shell');
    await expect(shell).toBeVisible();

    // Exercise every stage so overflow cannot hide behind an inactive panel.
    const tabs = page.locator('.hv-demo-tab');
    await expect(tabs).toHaveCount(5);
    for (let i = 0; i < 5; i += 1) {
      await tabs.nth(i).click();
      const report = await page.evaluate(() => {
        const vw = 390;
        const root = document.querySelector('.hv-demo-shell');
        if (!root) return { missing: true, clipped: [] };
        const clipped = [];
        const inScrollRail = (el) =>
          Boolean(el.closest('.hv-demo-tabs, .hv-demo-templates, .hv-demo-select'));
        const walk = (el) => {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return;
          const rect = el.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1) return;
          // Horizontal scroll-snap rails are intentional; page overflow is checked separately.
          if (!inScrollRail(el) && (rect.left < -0.5 || rect.right > vw + 0.5)) {
            clipped.push({
              tag: el.tagName,
              cls: String(el.className || '').slice(0, 80),
              text: String(el.textContent || '').trim().slice(0, 40),
              left: Math.round(rect.left),
              right: Math.round(rect.right)
            });
          }
          for (const child of el.children) walk(child);
        };
        walk(root);
        return { missing: false, clipped };
      });
      expect(report.missing, 'demo shell missing').toBeFalsy();
      expect(report.clipped, `clipped at stage ${i}: ${JSON.stringify(report.clipped)}`).toEqual([]);
    }

    // Template switcher + Screens panel stay on-page; tab rail may scroll horizontally.
    await expect(page.locator('[data-demo-template-select]')).toBeVisible();
    await expect(page.locator('[data-demo-template]')).toHaveCount(6);
    await page.getByRole('tab', { name: 'Screens' }).click();
    await expect(tabs).toHaveCount(5);
    await expect(page.getByRole('heading', { name: 'Screen map' })).toBeVisible();
    const screenMap = page.locator('.hv-screen-grid, .hv-screen-map').first();
    await expect(screenMap).toBeVisible();
    const mapBox = await screenMap.boundingBox();
    expect(mapBox).toBeTruthy();
    expect(mapBox.x).toBeGreaterThanOrEqual(-0.5);
    expect(mapBox.x + mapBox.width).toBeLessThanOrEqual(390.5);

    const pageOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(pageOverflow.scrollWidth).toBeLessThanOrEqual(pageOverflow.clientWidth + 1);
  });

  test('System Graph has zero label↔label and label↔node overlaps across all 6 templates', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();

    for (const id of SPEC_TEMPLATES) {
      await page.getByTestId('example-switcher-picker-toggle').click();
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(new RegExp(id));
      await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
      await expect(page.locator('.s2-arch-canvas')).toBeVisible();

      const collisions = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('.s2-arch-node')].map((n) =>
          n.getBoundingClientRect()
        );
        const labels = [...document.querySelectorAll('.s2-arch-edge-label-bg')].map((n) =>
          n.getBoundingClientRect()
        );
        const labelVsNode = [];
        const labelVsLabel = [];
        for (let i = 0; i < labels.length; i += 1) {
          for (const node of nodes) {
            const a = labels[i];
            const overlap = !(
              a.right <= node.left ||
              a.left >= node.right ||
              a.bottom <= node.top ||
              a.top >= node.bottom
            );
            if (overlap) {
              labelVsNode.push({
                i,
                label: { l: a.left, r: a.right, t: a.top, b: a.bottom },
                node: { l: node.left, r: node.right, t: node.top, b: node.bottom }
              });
            }
          }
          for (let j = i + 1; j < labels.length; j += 1) {
            const a = labels[i];
            const b = labels[j];
            const overlap = !(
              a.right <= b.left ||
              a.left >= b.right ||
              a.bottom <= b.top ||
              a.top >= b.bottom
            );
            if (overlap) {
              labelVsLabel.push({
                i,
                j,
                a: { l: a.left, r: a.right, t: a.top, b: a.bottom },
                b: { l: b.left, r: b.right, t: b.top, b: b.bottom }
              });
            }
          }
        }
        return { labelVsNode, labelVsLabel, labelCount: labels.length };
      });

      expect(
        collisions.labelVsNode,
        `${id} label↔node: ${JSON.stringify(collisions.labelVsNode)}`
      ).toEqual([]);
      expect(
        collisions.labelVsLabel,
        `${id} label↔label: ${JSON.stringify(collisions.labelVsLabel)}`
      ).toEqual([]);
      expect(collisions.labelCount).toBeGreaterThan(0);
    }
  });

  for (const width of [1440, 1280]) {
    test(`Traceability Matrix fits without horizontal scroll at ${width}px`, async ({
      page,
      baseURL
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
      await expect(page.getByTestId('mission-control')).toBeVisible();

      const wrap = page.locator('[data-testid="mission-control"] .ws-table-wrap').first();
      await expect(wrap).toBeVisible();
      const fit = await wrap.evaluate((el) => ({
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        overflowX: getComputedStyle(el).overflowX
      }));
      expect(
        fit.scrollWidth,
        `matrix scrollWidth ${fit.scrollWidth} > clientWidth ${fit.clientWidth}`
      ).toBeLessThanOrEqual(fit.clientWidth + 1);

      const headers = page.locator('[data-testid="traceability-matrix"] thead th');
      await expect(headers).toHaveCount(5);
      const visibility = await page.evaluate(() => {
        const wrapEl = document.querySelector('[data-testid="mission-control"] .ws-table-wrap');
        const wrapRect = wrapEl.getBoundingClientRect();
        const cells = [
          ...document.querySelectorAll('[data-testid="traceability-matrix"] thead th'),
          ...document.querySelectorAll('[data-testid="traceability-matrix"] tbody tr:first-child td')
        ];
        return cells.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: String(el.textContent || '').trim().slice(0, 24),
            left: r.left,
            right: r.right,
            inside:
              r.left >= wrapRect.left - 1 &&
              r.right <= wrapRect.right + 1 &&
              r.width > 0
          };
        });
      });
      for (const cell of visibility) {
        expect(cell.inside, `cell not fully visible: ${JSON.stringify(cell)}`).toBe(true);
      }

      await expect(headers.nth(3)).toHaveText(/Tasks/i);
      await expect(headers.nth(4)).toHaveText(/Coverage/i);
    });
  }

  test('theme-color is single #0F7A6C; mask-icon present on key pages', async ({
    page,
    baseURL
  }) => {
    const pages = ['/', '/pages/spec-v2.html?demo=1', '/pages/workspace.html?demo=1'];
    for (const path of pages) {
      await page.goto(`${baseURL}${path}`);
      const meta = await page.evaluate(() => {
        const themes = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
          m.getAttribute('content')
        );
        const mask = document.querySelector('link[rel="mask-icon"]');
        return {
          themes,
          maskHref: mask?.getAttribute('href') || '',
          maskColor: mask?.getAttribute('color') || ''
        };
      });
      expect(meta.themes, `theme-color on ${path}`).toEqual(['#0F7A6C']);
      expect(meta.maskColor, `mask-icon color on ${path}`).toBe('#0F7A6C');
      expect(meta.maskHref).toMatch(/favicon\.svg/);
    }
  });
});
