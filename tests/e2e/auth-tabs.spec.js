import { test, expect } from '@playwright/test';

async function humanPathOverrides(page) {
  await page.addInitScript(() => {
    window.__SPECIFYS_JOURNEY_TEST__ = { webdriver: false, publicHost: true };
    try {
      Object.defineProperty(Navigator.prototype, 'webdriver', {
        configurable: true,
        get: () => false
      });
    } catch {
      /* ignore */
    }
  });
}

test('login is a tab panel, not a form role, and gtag waits for interaction', async ({ page }) => {
  await humanPathOverrides(page);
  await page.goto('/pages/auth.html');
  const loginForm = page.locator('#login-form');
  await expect(loginForm).not.toHaveAttribute('role', 'tabpanel');
  await expect(page.locator('#login-panel')).toHaveAttribute('role', 'tabpanel');
  await expect(page.locator('#register-panel')).toBeHidden();
  await page.getByRole('tab', { name: 'Register' }).click();
  await expect(page.locator('#register-panel')).toBeVisible();
  await expect(page.locator('#login-panel')).toBeHidden();
  await expect
    .poll(async () =>
      page.evaluate(() => (window.dataLayer || []).some((entry) => entry && entry[0] === 'config'))
    )
    .toBe(true);
  await page.locator('body').dispatchEvent('pointerdown');
  await expect.poll(async () => page.locator('script[src*="googletagmanager"]').count()).toBeGreaterThan(0);
});
