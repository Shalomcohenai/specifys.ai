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

        await page.getByRole('tab', { name: 'Architecture' }).click();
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

        await page.getByRole('tab', { name: 'API' }).click();
        await expect(page.getByTestId('api-expand-cue').first()).toBeVisible();
        const publicAuth = page.locator('.s2-api-card').filter({ hasText: '/public/lead-forms' });
        if (await publicAuth.count()) {
          await expect(publicAuth.first().getByTestId('api-auth')).toContainText(/Public \/ No Auth/i);
        }

        await page.getByRole('tab', { name: 'Requirements' }).click();
        await expect(page.getByTestId('req-priority').first()).toBeVisible();

        await page.getByRole('tab', { name: 'Tasks' }).click();
        await expect(page.getByTestId('task-estimate').first()).toBeVisible();

        await page.getByRole('tab', { name: 'Wireframes' }).click();
        await expect(page.locator('.s2-wf-label-chip, .s2-wf-cta-block--labeled, .s2-wf-metric--labeled').first()).toBeVisible();

        await page.getByRole('tab', { name: 'GTM Add-On' }).click();
        await expect(page.getByTestId('gtm-icp')).toBeVisible();
        await expect(page.getByTestId('gtm-icp')).toContainText(/Founder-led|Buyer persona|Firmographics/i);
      });

      test(`Workspace canvas + coverage (${scheme}/${vp.name})`, async ({ page, baseURL }) => {
        await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=template-saas-mvp`);
        await expect(page.getByTestId('workspace-root')).toBeVisible();
        await expect(page.getByTestId('mission-control')).toBeVisible();
        await assertLightCanvas(page);
        await assertNoHorizontalOverflow(page);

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
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(new RegExp(id));
      await expect(page.getByTestId(`example-${id}`)).toHaveClass(/is-active/);
    }

    await page.goto(`${baseURL}/pages/workspace.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('template-switcher')).toBeVisible();
    for (const id of SPEC_TEMPLATES) {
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
    await expect(page.getByTestId('spec-not-found-banner')).toContainText(/Spec not found or requires sign-in/i);

    await page.goto(`${baseURL}/pages/workspace.html?id=nonexistent-spec-999`);
    await expect(page.getByTestId('spec-not-found-banner')).toBeVisible();
    await expect(page.getByTestId('spec-not-found-banner')).toContainText(/Spec not found or requires sign-in/i);
  });

  test('1-char New Spec keeps modal open with validation', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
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
});
