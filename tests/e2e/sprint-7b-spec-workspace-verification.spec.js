import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '390x844', width: 390, height: 844 }
];

const COLOR_SCHEMES = ['light', 'dark'];

const SPEC_TEMPLATES = [
  'saas-crm',
  'habit-tracker-mobile',
  'ai-support-agent',
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool'
];

async function assertNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    overflow.scrollWidth,
    `horizontal overflow: scrollWidth ${overflow.scrollWidth} > innerWidth ${overflow.innerWidth}`
  ).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

/**
 * Assert interactive chrome + brief cards are genuinely inside the viewport
 * (rect.right), not merely masked by overflow-x: hidden.
 * Skips intentionally scrollable canvases/tables.
 */
async function assertViewportContainment(page, selectors) {
  const report = await page.evaluate((sels) => {
    const vw = window.innerWidth;
    const slack = 2;
    const skipClosest = '.s2-map-canvas, .s2-arch-canvas, .ws-table-wrap, [data-pan-root]';
    const out = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.closest(skipClosest)) continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        if (rect.right > vw + slack) {
          out.push({
            sel,
            testid: el.getAttribute('data-testid') || '',
            text: String(el.textContent || '').trim().slice(0, 48),
            right: Math.round(rect.right),
            vw
          });
        }
      }
    }
    return out;
  }, selectors);
  expect(report, `clipped elements: ${JSON.stringify(report)}`).toEqual([]);
}

async function assertLightCanvas(page) {
  const probe = await page.evaluate(() => {
    const body = document.body;
    const cs = getComputedStyle(body);
    const bgImage = cs.backgroundImage || '';
    const bgColor = cs.backgroundColor || '';
    return { bgImage, bgColor, colorScheme: cs.colorScheme };
  });
  expect(probe.colorScheme === 'light' || probe.colorScheme === 'normal' || probe.colorScheme === '').toBeTruthy();
  expect(probe.bgImage).not.toMatch(/#0f141a|rgb\(\s*15\s*,\s*20\s*,\s*26\s*\)/i);
}

for (const scheme of COLOR_SCHEMES) {
  for (const vp of VIEWPORTS) {
    test.describe(`Sprint 7B ${scheme} ${vp.name}`, () => {
      test.use({
        colorScheme: scheme,
        viewport: { width: vp.width, height: vp.height }
      });

      test(`Spec 2.0 canvas + data integrity (${scheme}/${vp.name})`, async ({ page, baseURL }) => {
        await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&demo=1`);
        await expect(page.getByTestId('spec-v2-app')).toBeVisible();
        await assertLightCanvas(page);
        await assertNoHorizontalOverflow(page);

        await expect(page.getByRole('heading', { name: 'What we are building' })).toBeVisible();
        await expect(page.locator('[data-brief-key="problem"]')).toContainText(/Problem/i);
        await expect(page.locator('[data-brief-key="coreGoals"]')).toBeVisible();
        await expect(page.locator('[data-brief-key="nonGoals"]')).toContainText(/Non-Goals/i);

        if (vp.width <= 768 && vp.width > 390) {
          await assertViewportContainment(page, [
            '.s2-app',
            '.s2-tab',
            '.s2-btn',
            '[data-testid="example-switcher-picker-toggle"]',
            '.s2-brief-card',
            '.s2-brief-text',
            '[data-testid="top-open-workspace"]',
            '[data-testid="spec-not-found-banner"]'
          ]);
          const tabCount = await page.locator('.s2-tab').count();
          expect(tabCount).toBe(6);
          for (const name of [
            /Overview/i,
            /App Screens/i,
            /How It Works/i,
            /Build Plan/i,
            /Launch & Marketing/i,
            /Ask AI/i
          ]) {
            const tab = page.getByRole('tab', { name });
            await expect(tab).toBeVisible();
            const box = await tab.boundingBox();
            expect(box).toBeTruthy();
            expect(box.x).toBeGreaterThanOrEqual(-2);
            expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 2);
          }
        }

        if (vp.width <= 390) {
          await assertNoHorizontalOverflow(page);
          await assertViewportContainment(page, [
            '.s2-app',
            '.s2-btn',
            '[data-testid="example-switcher-picker-toggle"]',
            '.s2-brief-card',
            '.s2-brief-text',
            '[data-testid="top-open-workspace"]',
            '[data-testid="spec-not-found-banner"]'
          ]);
          const tabs = page.getByTestId('spec-tabs');
          const shell = page.getByTestId('spec-tabs-shell');
          await expect(tabs).toBeVisible();
          const startState = await page.evaluate(() => {
            const nav = document.querySelector('[data-testid="spec-tabs"]');
            const wrap = document.querySelector('[data-testid="spec-tabs-shell"]');
            return {
              overflowX: getComputedStyle(nav).overflowX,
              canScroll: nav.scrollWidth > nav.clientWidth + 2,
              atEnd: wrap.classList.contains('is-at-end'),
              fadeAfter: getComputedStyle(wrap, '::after').opacity
            };
          });
          expect(['auto', 'scroll', 'overlay']).toContain(startState.overflowX);
          expect(startState.canScroll).toBe(true);
          expect(startState.atEnd).toBe(false);
          expect(Number(startState.fadeAfter)).toBeGreaterThan(0.5);

          const askTab = page.getByRole('tab', { name: /Ask AI/i });
          await askTab.scrollIntoViewIfNeeded();
          await expect(askTab).toBeVisible();
          await askTab.click();
          await expect(askTab).toHaveAttribute('aria-selected', 'true');
          const afterAsk = await page.evaluate(() => {
            const nav = document.querySelector('[data-testid="spec-tabs"]');
            const wrap = document.querySelector('[data-testid="spec-tabs-shell"]');
            const ask = nav.querySelector('[data-tab="ask"]');
            const navBox = nav.getBoundingClientRect();
            const askBox = ask.getBoundingClientRect();
            return {
              askInView: askBox.left >= navBox.left - 2 && askBox.right <= navBox.right + 2,
              atEnd: wrap.classList.contains('is-at-end'),
              fadeAfter: getComputedStyle(wrap, '::after').opacity,
              pageOverflow:
                document.documentElement.scrollWidth > window.innerWidth + 1
            };
          });
          expect(afterAsk.askInView).toBe(true);
          expect(afterAsk.atEnd).toBe(true);
          expect(Number(afterAsk.fadeAfter)).toBeLessThan(0.1);
          expect(afterAsk.pageOverflow).toBe(false);
          await page.getByRole('tab', { name: /Overview/i }).click();
        }

        await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
        // Field lists live in a closed Technical details section; open it before asserting.
        const techDetails = page.getByTestId('architecture-tech-details');
        if (await techDetails.count()) {
          await techDetails.locator('summary').click();
          await expect(techDetails).toHaveAttribute('open', '');
        }
        const entityCards = page.locator('.s2-entity-card');
        await expect(entityCards.first()).toBeVisible();
        const blankFields = await page.locator('.s2-entity-fields li code').evaluateAll((nodes) =>
          nodes.filter((n) => !String(n.textContent || '').trim()).length
        );
        expect(blankFields).toBe(0);
        const emptyRelations = await page.locator('.s2-entity-relations li').evaluateAll((nodes) =>
          nodes.filter((n) => /^→\s*\(\)|^\s*→\s*\(\s*\)\s*$/.test(String(n.textContent || '').trim())).length
        );
        expect(emptyRelations).toBe(0);

        const labelCollisions = await page.evaluate(() => {
          const nodes = [...document.querySelectorAll('.s2-arch-node')].map((n) => n.getBoundingClientRect());
          const labels = [...document.querySelectorAll('.s2-arch-edge-label-bg')].map((n) =>
            n.getBoundingClientRect()
          );
          const hits = [];
          for (const label of labels) {
            for (const node of nodes) {
              const overlap = !(
                label.right <= node.left ||
                label.left >= node.right ||
                label.bottom <= node.top ||
                label.top >= node.bottom
              );
              if (overlap) {
                hits.push({
                  label: { l: label.left, r: label.right, t: label.top, b: label.bottom },
                  node: { l: node.left, r: node.right, t: node.top, b: node.bottom }
                });
              }
            }
          }
          return hits;
        });
        expect(labelCollisions, `edge label overlaps node: ${JSON.stringify(labelCollisions)}`).toEqual([]);

        await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
        await expect(page.getByTestId('api-expand-cue').first()).toBeVisible();
        const publicAuth = page.locator('.s2-api-card').filter({ hasText: '/public/lead-forms' });
        if (await publicAuth.count()) {
          await expect(publicAuth.first().getByTestId('api-auth')).toContainText(/Public \/ No Auth/i);
        }

        await page.getByRole('tab', { name: /Overview & Goals/i }).click();
        await expect(page.getByTestId('req-priority').first()).toBeVisible();

        await page.getByRole('tab', { name: /Build Plan/i }).click();
        await expect(page.getByTestId('task-estimate').first()).toBeVisible();

        await page.getByRole('tab', { name: /App Screens/i }).click();
        const mockup = page.getByTestId('screen-mockup');
        await expect(mockup).toBeVisible();
        await expect(mockup).not.toContainText(/app-bar|primary-button|text-input/i);
        const mockupText = (await mockup.innerText()).replace(/\s+/g, ' ').trim();
        expect(mockupText.length).toBeGreaterThan(8);
        await expect(page.getByTestId('mockup-primary-button').first()).toBeVisible();

        await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
        await expect(page.getByTestId('gtm-icp')).toBeVisible();
        await expect(page.getByTestId('gtm-icp')).toContainText(/Founder-led|Buyer persona|Firmographics/i);
      });

      test(`Workspace canvas + coverage (${scheme}/${vp.name})`, async ({ page, baseURL }) => {
        await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=template-saas-mvp`);
        await expect(page.getByTestId('workspace-root')).toBeVisible();
        await expect(page.getByTestId('mission-control')).toBeVisible();
        await assertLightCanvas(page);
        await assertNoHorizontalOverflow(page);

        if (vp.width <= 390) {
          await assertViewportContainment(page, [
            '.ws-alert',
            '.ws-proposal',
            '.ws-next-task',
            '.ws-table-wrap',
            '[data-testid="mission-control"]'
          ]);
          const tableScroll = await page.locator('.ws-table-wrap').evaluate((el) => ({
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth,
            canScroll: el.scrollWidth > el.clientWidth + 1
          }));
          expect(tableScroll.clientWidth).toBeLessThanOrEqual(vp.width);
          expect(tableScroll.canScroll || tableScroll.scrollWidth <= tableScroll.clientWidth + 1).toBeTruthy();
          if (tableScroll.canScroll) {
            await page.locator('.ws-table-wrap').evaluate((el) => {
              el.scrollLeft = el.scrollWidth;
            });
            const coverageVisible = await page.locator('[data-req-row] td:nth-child(5)').first().evaluate((el) => {
              const rect = el.getBoundingClientRect();
              const wrap = el.closest('.ws-table-wrap')?.getBoundingClientRect();
              if (!wrap) return false;
              return rect.left >= wrap.left - 1 && rect.right <= wrap.right + 1;
            });
            expect(coverageVisible).toBe(true);
          }
        }

        const headerCoverage = Number(
          (await page.getByTestId('coverage-stat').locator('.ws-stat__value').innerText()).replace('%', '')
        );
        const rowCoverages = await page.locator('[data-req-row] td:nth-child(5)').evaluateAll((cells) =>
          cells.map((c) => Number(String(c.textContent || '').replace('%', '').trim()))
        );
        expect(rowCoverages.length).toBeGreaterThan(0);
        const avg = Math.round(rowCoverages.reduce((a, b) => a + b, 0) / rowCoverages.length);
        expect(headerCoverage).toBe(avg);
      });
    });
  }
}

test.describe('Sprint 7B handoff + edge cases', () => {
  test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test('all 6 templates load in Spec 2.0 and Workspace', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('example-switcher')).toBeVisible();
    for (const id of SPEC_TEMPLATES) {
      await page.getByTestId('example-switcher-picker-toggle').click();
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(new RegExp(id));
      await expect(page.getByTestId(`example-${id}`)).toHaveClass(/is-active/);
    }

    await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('template-switcher')).toBeVisible();
    for (const id of SPEC_TEMPLATES) {
      await page.getByTestId('template-switcher-picker-toggle').click();
      await page.getByTestId(`template-${id}`).click();
      await expect(page.getByTestId(`template-${id}`)).toHaveClass(/is-active/);
      await expect(page.getByTestId('workspace-title')).not.toHaveText('');
    }
  });

  test('bidirectional handoff preserves exact template', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&demo=1`);
    await expect(page.getByTestId('spec-id')).toHaveText('saas-crm');
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Pipeflow/i);

    const wsHref = await page.getByTestId('top-open-workspace').getAttribute('href');
    expect(wsHref).toMatch(/id=saas-crm/);
    await page.goto(`${baseURL}${wsHref}`);
    await expect(page.getByTestId('workspace-title')).toContainText(/Pipeflow/i);
    await expect(page.getByTestId('template-saas-crm')).toHaveClass(/is-active/);

    const specHref = await page.getByTestId('spec-v2-view-link').getAttribute('href');
    expect(specHref).toMatch(/id=saas-crm/);
    await page.goto(`${baseURL}${specHref}`);
    await expect(page.getByTestId('spec-id')).toHaveText('saas-crm');
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Pipeflow/i);

    await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=template-saas-mvp`);
    await expect(page.getByTestId('workspace-title')).toContainText(/LaunchPad/i);
    const launchHref = await page.getByTestId('spec-v2-view-link').getAttribute('href');
    await page.goto(`${baseURL}${launchHref}`);
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/LaunchPad/i);
    await expect(page.getByTestId('spec-id')).toHaveText(/saas-mvp/);
  });

  test('invalid id shows banner on Spec and Workspace', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=nonexistent-spec-999&demo=1`);
    await expect(page.getByTestId('spec-not-found-banner')).toBeVisible();
    await expect(page.getByTestId('spec-not-found-banner')).toContainText(
      /This Spec isn’t available|Spec not found or requires sign-in/i
    );

    await page.goto(`${baseURL}/pages/workspace.html?id=nonexistent-spec-999`);
    await expect(page.getByTestId('spec-not-found-banner')).toBeVisible();
    await expect(page.getByTestId('spec-not-found-banner')).toContainText(
      /This Spec isn’t available|Spec not found or requires sign-in/i
    );
  });

  test('1-char New Spec keeps modal open with validation', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await page.getByTestId('tools-menu-toggle').click();
    await page.getByTestId('new-spec-btn').click();
    await expect(page.getByTestId('new-spec-modal')).toBeVisible();
    await page.getByTestId('new-spec-idea').fill('a');
    await page.getByTestId('generate-spec-submit').click();
    await expect(page.getByTestId('new-spec-modal')).toBeVisible();
    await expect(page.getByTestId('new-spec-validation')).toBeVisible();
    await expect(page.getByTestId('new-spec-validation')).toContainText(/at least/i);
  });

  test('Connect IDE has no button/caption overlap; Share hides API paths and prompts when signed out', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=template-saas-mvp`);
    await page.getByTestId('connect-ide-btn').click();
    await expect(page.getByTestId('connect-ide-drawer')).toBeVisible();
    const overlap = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="cursor-deeplink"]');
      const caption = document.querySelector('.ws-ide-caption');
      if (!btn || !caption) return true;
      const a = btn.getBoundingClientRect();
      const b = caption.getBoundingClientRect();
      const intersects = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return intersects;
    });
    expect(overlap).toBe(false);

    // Close Connect IDE drawer before opening Share (drawer intercepts topbar clicks).
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('connect-ide-drawer')).toBeHidden();

    await page.getByTestId('export-menu-toggle').click();
    await page.getByTestId('share-btn').click();
    await expect(page.getByTestId('share-modal')).toBeVisible();
    await expect(page.getByTestId('share-modal')).not.toContainText(/\/api\/specs/i);
    await page.getByTestId('enable-share').click();
    await expect(page.getByTestId('share-signin-prompt')).toBeVisible();
    await expect(page.getByTestId('share-modal')).toBeVisible();
  });

  test('Spec-drift and proposals are not verbatim duplicates; proposals show impact analysis', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=template-saas-mvp`);
    const driftTitle = (await page.locator('.ws-alert strong').first().textContent())?.trim() || '';
    const driftBody = (await page.locator('.ws-alert p').first().textContent())?.trim() || '';
    expect(driftTitle.toLowerCase()).not.toBe(driftBody.toLowerCase());

    const proposal = page.locator('.ws-proposal').first();
    await expect(proposal.getByTestId('proposal-impact')).toBeVisible();
    await expect(proposal.getByTestId('proposal-impact')).toContainText(/Requirements:|Tasks:|Files:|Risk:/i);
  });

  test('LaunchPad / Habitide / ReviewerMCP have rich non-goals, GTM ICP, estimates, arch, APIs', async ({
    page,
    baseURL
  }) => {
    const rich = [
      { id: 'saas-mvp', title: /LaunchPad/i, nonGoal: /white-label|marketing automation|air-gapped/i },
      { id: 'mobile-app', title: /Habitide/i, nonGoal: /leaderboard|clinical|wearable/i },
      { id: 'ai-agent-tool', title: /ReviewerMCP/i, nonGoal: /foundation model|chat UI|VCS/i }
    ];

    for (const item of rich) {
      await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=${item.id}`);
      await expect(page.locator('[data-role="spec-title"]')).toContainText(item.title);
      await expect(page.locator('[data-brief-key="nonGoals"]')).toContainText(item.nonGoal);
      await expect(page.locator('[data-brief-key="nonGoals"]')).not.toContainText(/^—$|\n—\n/);

      await page.getByRole('tab', { name: /Build Plan/i }).click();
      const estimates = await page.getByTestId('task-estimate').allTextContents();
      expect(estimates.length).toBeGreaterThan(0);
      expect(estimates.every((t) => /\d/.test(t))).toBeTruthy();

      await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
      const techDetails = page.getByTestId('architecture-tech-details');
      if (await techDetails.count()) {
        await techDetails.locator('summary').click();
      }
      const modelNames = await page.locator('.s2-entity-card h3').allTextContents();
      expect(modelNames.join(' ')).not.toMatch(/^Requirement\s*Task$/);
      expect(modelNames.length).toBeGreaterThanOrEqual(3);

      await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
      const apiCount = await page.locator('.s2-api-card').count();
      expect(apiCount).toBeGreaterThanOrEqual(6);

      await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
      await expect(page.getByTestId('gtm-icp')).toBeVisible();
      await expect(page.getByTestId('gtm-icp')).toContainText(/Buyer persona|Firmographics/i);
    }
  });

  test('invalid id banner is in view at 390px', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseURL}/pages/spec-v2.html?id=nonexistent-spec-999&demo=1`);
    const banner = page.getByTestId('spec-not-found-banner');
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    expect(box).toBeTruthy();
    expect(box.x + box.width).toBeLessThanOrEqual(392);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeLessThan(844);
  });
});
