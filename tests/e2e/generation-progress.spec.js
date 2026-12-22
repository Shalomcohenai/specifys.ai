import { test, expect } from '@playwright/test';

test('homepage states honest generation time and legacy viewer URLs redirect to Spec 2.0', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await expect(page.getByRole('link', { name: 'Try Spec 2.0 Live' }).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('8 to 10 min');
  await expect(page.locator('body')).not.toContainText('~4 min');

  for (const legacyPath of ['/pages/spec-viewer.html', '/pages/legacy-viewer.html', '/pages/planning.html']) {
    const res = await page.request.get(`${baseURL}${legacyPath}`, { maxRedirects: 0 });
    expect(res.status(), legacyPath).toBe(301);
    expect(res.headers().location || '', legacyPath).toMatch(/\/pages\/spec-v2\.html/);
  }

  const specV2 = await page.request.get(`${baseURL}/pages/spec-v2.html`);
  expect(specV2.ok()).toBeTruthy();
  const html = await specV2.text();
  expect(html).toContain('Spec 2.0');
  expect(html).toContain('spec-v2/ui/app.js');
});