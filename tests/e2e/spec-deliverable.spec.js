import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'wide', width: 1440, height: 900 }
];

test('homepage explains Spec 2.0 and Workspace Control Plane', async ({ page }) => {
  await page.goto('/');
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Turn your app idea into a living product spec in 60 seconds.'
    );
    await expect(page.getByRole('link', { name: 'Create Your Free Spec in 60s' }).first()).toHaveAttribute(
      'href',
      '/pages/new-spec.html'
    );
    await expect(page.getByRole('link', { name: 'Try Live Workspace — Free' }).first()).toHaveAttribute(
      'href',
      '/pages/workspace.html?demo=1'
    );
    await expect(page.getByRole('link', { name: 'Open Spec 2.0 viewer' })).toHaveAttribute(
      'href',
      /\/pages\/spec-v2\.html/
    );
    await expect(page.locator('#home-v2-demo')).toBeVisible();
    await expect(page.locator('#lifecycle')).toContainText('Spec 2.0');
    await expect(page.locator('#pricing')).toContainText('Workspace v2 Control Plane');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
