import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';

async function openSpec(page, baseURL, query = 'demo=1&id=saas-crm') {
  await page.goto(`${baseURL}/pages/spec-v2.html?${query}`);
  await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
}

test.describe('Spec Viewer founder UX', () => {
  test('Overview shows compact Example selector, icon tabs, and Quick-Add', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSpec(page, baseURL);

    await expect(page.getByTestId('example-switcher-picker-toggle')).toContainText(/Example App/i);
    await expect(page.getByTestId('quick-add-bar')).toBeVisible();
    await expect(page.getByTestId('bar-add-screen')).toBeVisible();
    await expect(page.getByTestId('bar-add-integration')).toBeVisible();
    await expect(page.getByTestId('bar-add-feature')).toBeVisible();
    await expect(page.getByTestId('bar-ask-ai')).toBeVisible();

    await expect(page.getByRole('tab', { name: /Overview & Goals/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /App Screens/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /How It Works & Integrations/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Build Plan/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Launch & Marketing/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Ask AI/i })).toBeVisible();
    await expect(page.locator('.s2-tab-icon').first()).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-overview-founder-ux-1440.png'),
      fullPage: false
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-overview-founder-ux-390.png'),
      fullPage: false
    });
  });

  test('+ Add Screen and + Add Integration update the Spec live', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSpec(page, baseURL);

    await page.getByTestId('bar-add-screen').click();
    await expect(page.getByTestId('add-screen-modal')).toBeVisible();
    await page.getByTestId('add-screen-name').fill('Checkout Page');
    await page.getByTestId('add-screen-purpose').fill('Review the cart and pay securely');
    await page.getByTestId('add-screen-submit').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Added SCR-/i);
    await expect(page.getByRole('tab', { name: /App Screens/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Checkout Page/i);

    await page.getByTestId('bar-add-integration').click();
    await expect(page.getByTestId('add-integration-modal')).toBeVisible();
    await page.getByTestId('integration-preset-stripe').click();
    await page.getByTestId('add-integration-purpose').fill('Collect subscription payments');
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-add-integration-modal-1440.png'),
      fullPage: false
    });
    await page.getByTestId('add-integration-submit').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Stripe/i);
    await expect(page.getByTestId('integrations-section')).toContainText(/Stripe Payments/i);
    await expect(page.getByTestId('integrations-section')).toContainText(/Collect subscription/i);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('bar-add-integration').click();
    await expect(page.getByTestId('add-integration-modal')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-add-integration-modal-390.png'),
      fullPage: false
    });
  });

  test('Ask AI read-only panel answers grounded questions', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSpec(page, baseURL);

    await page.getByRole('tab', { name: /Ask AI/i }).click();
    await expect(page.getByTestId('ask-ai-panel')).toBeVisible();
    await expect(page.getByTestId('ask-ai-banner')).toContainText(/never edit or overwrite/i);
    await page.getByTestId('ask-ai-starter-counts').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible();
    await expect(page.getByTestId('ask-ai-answer')).toContainText(/screen/i);
    await expect(page.getByTestId('ask-ai-answer')).toContainText(/feature/i);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-ask-ai-answered-1440.png'),
      fullPage: false
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-ask-ai-answered-390.png'),
      fullPage: false
    });
  });

  test('Launch & Marketing visual dashboard is scannable', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSpec(page, baseURL);

    await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
    await expect(page.getByTestId('launch-marketing')).toBeVisible();
    await expect(page.getByTestId('gtm-icp')).toContainText(/Who|Audience|Founder/i);
    await expect(page.getByTestId('launch-pitch')).toBeVisible();
    await expect(page.getByTestId('launch-channel-organic')).toBeVisible();
    await expect(page.getByTestId('launch-checklist')).toBeVisible();
    await expect(page.getByTestId('launch-progress')).toContainText(/% complete/);

    const firstCheck = page.locator('[data-action="toggle-launch-check"]').first();
    await firstCheck.check();
    await expect(page.getByTestId('launch-progress')).not.toContainText('0% complete');

    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-launch-marketing-1440.png'),
      fullPage: false
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-launch-marketing-390.png'),
      fullPage: false
    });
  });
});
