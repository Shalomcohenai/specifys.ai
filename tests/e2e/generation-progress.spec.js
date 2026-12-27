import { test, expect } from '@playwright/test';

test('homepage states honest generation time and legacy viewer pages are gone', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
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
  await expect(page.locator('body')).not.toContainText('8 to 10 min');
  await expect(page.locator('body')).not.toContainText('~4 min');

  // Local Playwright serves static files (no Vercel/_redirects). Deleted legacy
  // pages must 404 here; production 301s them to Spec 2.0 via vercel.json/_redirects.
  for (const legacyPath of ['/pages/spec-viewer.html', '/pages/legacy-viewer.html', '/pages/planning.html']) {
    const res = await page.request.get(`${baseURL}${legacyPath}`, { maxRedirects: 0 });
    expect([301, 404], legacyPath).toContain(res.status());
    if (res.status() === 301) {
      expect(res.headers().location || '', legacyPath).toMatch(/\/pages\/spec-v2\.html/);
    }
  }

  const specV2 = await page.request.get(`${baseURL}/pages/spec-v2.html`);
  expect(specV2.ok()).toBeTruthy();
  const html = await specV2.text();
  expect(html).toContain('Spec 2.0');
  expect(html).toContain('spec-v2/ui/app.js');
});
