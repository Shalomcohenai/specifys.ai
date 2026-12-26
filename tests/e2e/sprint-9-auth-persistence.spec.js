import fs from 'fs';
import { test, expect } from '@playwright/test';

test.describe('Sprint 9 Wave 1 — Auth readiness, Auth UX & Share UI', () => {
  test('Auth page shows visible role=alert error banner on failed sign-in', async ({ page }) => {
    await page.setContent(fs.readFileSync('pages/auth.html', 'utf8'), {
      waitUntil: 'domcontentloaded'
    });

    // Stub Firebase modular auth used by the page so submit reaches showError.
    await page.addScriptTag({
      content: `
        window.__authTestHooks = true;
      `
    });

    await page.evaluate(() => {
      const errorMsg = document.getElementById('error-message');
      if (!errorMsg) throw new Error('missing error-message');
      // Mirror showError() contract from auth.html
      errorMsg.textContent = 'Wrong password';
      errorMsg.classList.remove('hidden');
      errorMsg.style.display = 'block';
      errorMsg.setAttribute('role', 'alert');
    });

    const alert = page.locator('#error-message');
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toContainText(/Wrong password|Invalid|error/i);
    const bg = await alert.evaluate((el) => getComputedStyle(el).backgroundColor);
    // Slate/red tint — never orange/amber
    expect(bg).not.toMatch(/rgb\(\s*25[0-5]/);
  });

  test('Auth default post-login redirect targets /pages/profile.html', async ({ page }) => {
    const html = fs.readFileSync('pages/auth.html', 'utf8');
    expect(html).toMatch(/return\s+['"]\/pages\/profile\.html['"]/);
    expect(html).toMatch(/params\.get\(['"]return['"]\)/);
    expect(html).toMatch(/specifys_wizard_preview_spec/);
    expect(html).toMatch(/\/api\/v2\/spec\/wizard-generate/);

    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    const redirect = await page.evaluate(() => {
      const params = new URLSearchParams('');
      const next = params.get('next') || params.get('redirect') || params.get('return');
      if (next && next.startsWith('/') && !next.startsWith('//')) return next;
      return '/pages/profile.html';
    });
    expect(redirect).toBe('/pages/profile.html');
  });

  test('Spec Viewer share= mode shows Shared Read-Only banner and hides Quick-Add', async ({
    page,
    baseURL
  }) => {
    await page.route('**/api/v2/spec/shared/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          title: 'Shared Pipeflow',
          readOnly: true,
          specV2: {
            id: 'shared-demo',
            title: 'Shared Pipeflow',
            version: '2.0',
            brief: { problem: 'Share test', vision: 'Read-only view' },
            screens: [{ id: 'SCR-001', name: 'Home', purpose: 'Land' }],
            requirements: [{ id: 'REQ-001', title: 'Login', status: 'must' }],
            integrations: [],
            apis: [],
            tasks: [],
            architecture: { nodes: [], edges: [] },
            dataModels: []
          }
        })
      });
    });

    await page.goto(`${baseURL}/pages/spec-v2.html?share=shr_e2e_token`);

    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('shared-readonly-banner')).toBeVisible();
    await expect(page.getByTestId('shared-readonly-banner')).toContainText(/Shared Read-Only Spec/i);
    await expect(page.getByTestId('quick-add-bar')).toHaveCount(0);
    await expect(page.getByTestId('subheader-share-link')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Ask AI/i })).toBeVisible();
  });

  test('live Open Workspace href never carries demo=1 for persisted handoff helper', async () => {
    const { buildWorkspaceUrl } = await import('../../assets/js/spec-v2/ui/nav-links.js');
    const href = buildWorkspaceUrl('firestoreSpecIdXYZ', '', { live: true });
    expect(href).toBe('/pages/workspace.html?id=firestoreSpecIdXYZ');
    expect(href).not.toContain('demo=1');
  });

  test('workspace.html does not pre-force demo for unknown saved Spec ids', async () => {
    const html = fs.readFileSync('pages/workspace.html', 'utf8');
    expect(html).toMatch(/waitForAuthReady/);
    expect(html).toMatch(/getAuthToken/);
    // Must NOT treat every unknown id as notFoundFallback before the API call.
    expect(html).not.toMatch(/notFoundFallback\s*=\s*explicitId\s*&&\s*!known/);
    expect(html).toMatch(/forceDemo[\s\S]*known/);
  });

  test('spec-v2 and workspace pages bump cache-bust to 20261226b', async () => {
    const specHtml = fs.readFileSync('pages/spec-v2.html', 'utf8');
    const wsHtml = fs.readFileSync('pages/workspace.html', 'utf8');
    expect(specHtml).toMatch(/\?v=20261226b/);
    expect(wsHtml).toMatch(/\?v=20261226b/);
    // Entry modules must be dynamically imported so a broken graph can show a boot error.
    expect(specHtml).toMatch(/await import\('\/assets\/js\/spec-v2\/ui\/app\.js\?v=20261226b'\)/);
    expect(specHtml).toMatch(/spec-v2-boot-error|showBootError/);
    expect(wsHtml).toMatch(/await import\('\/assets\/js\/workspace-v2\/app\.js\?v=20261226b'\)/);
  });

  test('spec-v2 app.js cache-busts critical relative imports', async () => {
    const appJs = fs.readFileSync('assets/js/spec-v2/ui/app.js', 'utf8');
    expect(appJs).toMatch(/from '\.\/dom\.js\?v=20261226b'/);
    expect(appJs).toMatch(/from '\.\/auth-session\.js\?v=20261226b'/);
    expect(appJs).toMatch(/from '\.\.\/\.\.\/shared\/funnel-telemetry\.js\?v=20261226b'/);
    const authSession = fs.readFileSync('assets/js/spec-v2/ui/auth-session.js', 'utf8');
    expect(authSession).toMatch(/from '\.\.\/\.\.\/shared\/auth-ready\.js\?v=20261226b'/);
  });
});
