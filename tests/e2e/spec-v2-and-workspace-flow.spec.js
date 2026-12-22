import { test, expect } from '@playwright/test';

const EXAMPLES = ['saas-crm', 'habit-tracker-mobile', 'ai-support-agent'];

test.describe('Spec 2.0 + Workspace cross-navigation flow', () => {
  test('Spec 2.0 loads cleanly in demo mode with Brief + Screen Map', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1`);

    await expect(page.getByTestId('spec-v2-root')).toBeVisible();
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();
    await expect(page.getByTestId('spec-source')).toContainText(/Demo/i);
    await expect(page.getByTestId('spec-id')).toHaveText('saas-crm');
    await expect(page.getByRole('heading', { name: 'What we are building' })).toBeVisible();
    await expect(page.locator('.s2-screen-map, [data-pan-root]').first()).toBeVisible();
    await expect(page.getByTestId('example-switcher')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
  });

  test('switches between all 3 clean Spec 2.0 examples', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?e2e=1&id=saas-crm`);

    for (const id of EXAMPLES) {
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(id);
      await expect(page.getByTestId(`example-${id}`)).toHaveClass(/is-active/);
    }
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
  });

  test('wireframe states, REQ chips, architecture, and API explorer', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1`);

    await page.getByRole('tab', { name: 'Wireframes' }).click();
    await expect(page.getByTestId('regenerate-wireframe')).toBeVisible();

    for (const state of ['default', 'loading', 'empty', 'error']) {
      await page.locator(`[data-action="wireframe-state"][data-state="${state}"]`).click();
      await expect(
        page.locator(`[data-action="wireframe-state"][data-state="${state}"]`)
      ).toHaveClass(/is-active/);
    }

    const reqChip = page.locator('.s2-req-chip').first();
    await expect(reqChip).toBeVisible();
    await reqChip.click();
    await expect(page.locator('.s2-wf-inspector')).toContainText(/REQ-/);

    await page.getByRole('tab', { name: 'Architecture' }).click();
    await expect(page.locator('.s2-architecture')).toBeVisible();
    await expect(page.locator('.s2-arch-nodes')).toBeVisible();

    await page.getByRole('tab', { name: 'API' }).click();
    await expect(page.locator('.s2-api-explorer')).toBeVisible();
    await expect(page.locator('body')).toContainText(/API-/);
  });

  test('legacy upgrade banner and optional GTM add-on', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1&legacy=1`);

    await expect(page.locator('.s2-upgrade-banner')).toBeVisible();
    await page.locator('[data-action="upgrade-legacy"]').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Upgraded|upgrade/i);
    await expect(page.locator('.s2-upgrade-banner')).toHaveCount(0);

    await page.getByRole('tab', { name: 'GTM Add-On' }).click();
    await page.locator('[data-action="generate-gtm"]').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/GTM/i);
    await expect(page.locator('.s2-gtm')).toContainText(/Go-To-Market|Channels|GEO/i);
  });

  test('navigates to Workspace and back preserving e2e + id', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1&tab=tasks`);

    await page.getByRole('tab', { name: 'Tasks' }).click();
    const openWorkspace = page.getByTestId('open-control-plane').first();
    await expect(openWorkspace).toHaveAttribute('href', /\/pages\/workspace\.html\?id=saas-crm.*e2e=1/);

    await openWorkspace.click();
    await expect(page).toHaveURL(/\/pages\/workspace\.html\?.*id=saas-crm/);
    await expect(page).toHaveURL(/e2e=1/);
    await expect(page.getByTestId('workspace-root')).toBeVisible();
    await expect(page.getByTestId('mission-control')).toBeVisible();

    const specLink = page.getByTestId('spec-v2-view-link');
    await expect(specLink).toHaveAttribute('href', /\/pages\/spec-v2\.html\?id=saas-crm.*e2e=1/);
    await specLink.click();
    await expect(page).toHaveURL(/\/pages\/spec-v2\.html\?.*id=saas-crm/);
    await expect(page).toHaveURL(/e2e=1/);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();
  });

  test('Workspace templates and AI drift/compile actions in demo mode', async ({
    page,
    baseURL,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-templates&e2e=1&view=mission-control`);

    await expect(page.getByTestId('template-switcher')).toBeVisible();
    await page.getByTestId('template-saas-mvp').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/LaunchPad|SaaS/i);

    await page.getByTestId('template-mobile-app').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/Habitide|Habit/i);

    await page.getByTestId('template-ai-agent-tool').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/ReviewerMCP|Review/i);

    await page.getByTestId('run-drift-scan').click();
    await expect(page.locator('#ws-toast')).toContainText(/drift scan/i);

    await page.getByTestId('compile-agent-prompt').click();
    await expect(page.locator('#ws-toast')).toContainText(/Compiled/i);
  });
});
