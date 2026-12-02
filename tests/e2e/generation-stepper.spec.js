import fs from 'fs';
import { test, expect } from '@playwright/test';

const source = fs.readFileSync('pages/spec-viewer.html', 'utf8');
const start = source.indexOf('<div id="approval-container"');
const end = source.indexOf('<div id="stage-recovery-banner"');
if (start < 0 || end < start) {
  throw new Error('Live spec viewer is missing the overview-ready banner');
}

const liveBanner = source.slice(start, end).trim();

function bannerAsShownByViewer(html) {
  return html
    .replace('class="approval-container hidden"', 'class="approval-container"')
    .replace(' hidden aria-hidden="true"', ' aria-hidden="false"');
}

test('the live overview-ready banner stays readable after the viewer unhides it', async ({ page }) => {
  expect(liveBanner).toContain('class="approval-container hidden"');
  expect(liveBanner).toContain('hidden');
  expect(liveBanner).toContain('One credit is used when the spec is created');
  expect(liveBanner).toContain('id="editBtn"');
  expect(liveBanner).toContain('aria-label="Generate the full spec"');

  await page.setContent(`<!doctype html><main id="main-content">${bannerAsShownByViewer(liveBanner)}</main>`);
  await page.addStyleTag({ path: 'assets/css/pages/spec-viewer.css' });

  const banner = page.locator('#approval-container');
  const cta = page.getByRole('button', { name: 'Generate the full spec' });
  const edit = page.getByRole('button', { name: 'Edit overview specification' });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 }
  ]) {
    await page.setViewportSize(viewport);
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('aria-hidden', 'false');
    await expect(banner).toContainText('Step 1 of 2 complete. Overview is ready.');
    await expect(banner).toContainText('Generating the full spec does not use a second credit');
    await expect(edit).toBeVisible();
    await expect(cta).toBeVisible();
    const box = await cta.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(40);
    const overflow = await banner.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
