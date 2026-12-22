import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'wide', width: 1440, height: 900 }
];

test('homepage explains Spec 2.0 and Workspace Control Plane', async ({ page }) => {
  await page.goto('/index.html');
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { name: /Turn an idea into a visual Spec 2\.0/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Try Spec 2.0 Live' }).first()).toHaveAttribute('href', '/pages/spec-v2.html');
    await expect(page.locator('#home-v2-demo')).toBeVisible();
    await expect(page.locator('#how-it-works')).toContainText('Visual Spec 2.0');
    await expect(page.locator('#how-it-works')).toContainText('Workspace v2 Control Plane');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
