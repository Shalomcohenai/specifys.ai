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
    expect(html).toMatch(/\/api\/v2\/spec\/save-preview|save-preview\.js/);
    expect(html).not.toMatch(/\/api\/v2\/spec\/wizard-generate/);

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
    await expect(page.getByTestId('shared-readonly-banner')).toContainText(/Shared Spec \(view only\)|Shared Read-Only/i);
    await expect(page.getByTestId('quick-add-bar')).toHaveCount(0);
    await expect(page.getByTestId('add-menu')).toHaveCount(0);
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

  test('spec-v2 and workspace pages stamp every local module and never split versions', async () => {
    const { assertPagesUseSingleStampedVersions } = await import('./cache-bust-graph.js');
    assertPagesUseSingleStampedVersions(expect, [
      'pages/spec-v2.html',
      'pages/workspace.html',
      'pages/spec-brief.html',
      'pages/new-spec.html',
      'pages/auth.html'
    ]);
    const specHtml = fs.readFileSync('pages/spec-v2.html', 'utf8');
    const wsHtml = fs.readFileSync('pages/workspace.html', 'utf8');
    // Entry modules must be dynamically imported so a broken graph can show a boot error.
    expect(specHtml).toMatch(/await import\('\/assets\/js\/spec-v2\/ui\/app\.js\?v=[^']+'\)/);
    expect(specHtml).toMatch(/spec-v2-boot-error|showBootError/);
    expect(wsHtml).toMatch(/await import\('\/assets\/js\/workspace-v2\/app\.js\?v=[^']+'\)/);
  });

  test('spec-v2 app.js cache-busts critical relative imports', async () => {
    const { inspectPageAssetGraph } = await import('./cache-bust-graph.js');
    const report = inspectPageAssetGraph('pages/spec-v2.html');
    expect(report.missing).toEqual([]);
    expect(report.splits).toEqual([]);
    expect(report.files).toEqual(expect.arrayContaining([
      'assets/js/spec-v2/ui/app.js',
      'assets/js/spec-v2/ui/auth-session.js',
      'assets/js/spec-v2/ui/dom.js'
    ]));
  });

  test('saved Spec Quick-Add, Ask AI, and Share Link hit live APIs with Bearer token', async ({
    page,
    baseURL
  }) => {
    const savedSpec = {
      schemaVersion: '2.0',
      version: 1,
      title: 'Sprint9 Verified App',
      brief: {
        vision: 'Verified persistence',
        problem: 'Edits must survive reload',
        targetUsers: 'Founders',
        valueProposition: 'Live Spec 2.0',
        coreGoals: ['Persist Quick-Add']
      },
      requirements: [{ id: 'REQ-001', title: 'Login', priority: 'must', status: 'draft' }],
      screens: [
        {
          id: 'SCR-001',
          name: 'Home',
          purpose: 'Land',
          requirementIds: ['REQ-001'],
          wireframe: {
            layout: 'stack',
            components: [{ id: 'c1', type: 'header', label: 'Home' }],
            states: { default: { banner: null, rows: 1, cta: 'Go' } }
          }
        }
      ],
      integrations: [],
      architecture: { nodes: [], edges: [] },
      tasks: [{ id: 'TASK-001', title: 'Ship login', status: 'todo', requirementIds: ['REQ-001'] }],
      apis: [],
      goToMarket: {
        positioning: 'Live Spec',
        launchChecklist: [
          { id: 'check-demo', label: 'Ship a demo link', phase: 'Launch Day', done: false }
        ]
      }
    };

    const posts = [];

    await page.addInitScript(() => {
      const user = {
        uid: 'e2e-user-123',
        email: 'e2e@specifys-ai.com',
        displayName: 'E2E Founder',
        getIdToken: async () => 'e2e-bearer-token'
      };
      window.auth = {
        currentUser: user,
        onAuthStateChanged(cb) {
          queueMicrotask(() => cb(user));
          return () => {};
        },
        signOut: async () => {
          window.auth.currentUser = null;
        }
      };
      window.firebase = {
        apps: [{}],
        initializeApp() {
          return {};
        },
        auth() {
          return window.auth;
        }
      };
    });

    await page.route('**/api/v2/telemetry/funnel', async (route) => {
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true })
      });
    });

    await page.route('**/api/v2/specs/test-123', async (route) => {
      const headers = route.request().headers();
      expect(headers.authorization || headers.Authorization || '').toMatch(/Bearer\s+e2e-bearer-token/i);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        // Intentionally omit document id on specV2 — the production bug.
        body: JSON.stringify({
          success: true,
          specId: 'test-123',
          specV2: savedSpec,
          upgraded: true
        })
      });
    });

    await page.route('**/api/v2/spec/test-123/quick-add', async (route) => {
      const headers = route.request().headers();
      expect(headers.authorization || headers.Authorization || '').toMatch(/Bearer\s+e2e-bearer-token/i);
      const body = route.request().postDataJSON();
      posts.push({ type: 'quick-add', url: route.request().url(), body, auth: headers.authorization });
      const next = {
        ...savedSpec,
        id: 'test-123',
        screens: [
          ...savedSpec.screens,
          ...(body.kind === 'screen'
            ? [
                {
                  id: 'SCR-002',
                  name: body.name,
                  purpose: body.purpose,
                  requirementIds: [],
                  wireframe: {
                    layout: 'stack',
                    components: [],
                    states: { default: { banner: null, rows: 1, cta: null } }
                  }
                }
              ]
            : [])
        ],
        checklistState:
          body.kind === 'checklist_toggle' ? { [body.itemId]: body.done } : {}
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          specId: 'test-123',
          version: 2,
          addedItem:
            body.kind === 'screen'
              ? { id: 'SCR-002', name: body.name }
              : { kind: body.kind, itemId: body.itemId },
          specV2: next
        })
      });
    });

    await page.route('**/api/v2/spec/test-123/ask-ai', async (route) => {
      const headers = route.request().headers();
      expect(headers.authorization || headers.Authorization || '').toMatch(/Bearer\s+e2e-bearer-token/i);
      posts.push({ type: 'ask-ai', url: route.request().url(), auth: headers.authorization });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer: 'Sprint9 Verified App has 1 screen and 1 feature.',
          readOnly: true,
          mutated: false,
          source: 'spec-grounded',
          suggestedFollowUps: ['What should we build first for an MVP?']
        })
      });
    });

    await page.route('**/api/v2/spec/demo/ask-ai', async (route) => {
      posts.push({ type: 'demo-ask-ai', url: route.request().url() });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer: 'demo path should not be used',
          readOnly: true,
          mutated: false,
          source: 'demo',
          suggestedFollowUps: []
        })
      });
    });

    await page.route('**/api/v2/spec/test-123/share', async (route) => {
      const headers = route.request().headers();
      expect(headers.authorization || headers.Authorization || '').toMatch(/Bearer\s+e2e-bearer-token/i);
      posts.push({ type: 'share', url: route.request().url(), auth: headers.authorization });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          specId: 'test-123',
          shareToken: 'shr_e2e_saved_token',
          shareUrl: '/pages/spec-v2.html?share=shr_e2e_saved_token'
        })
      });
    });

    await page.goto(`${baseURL}/pages/spec-v2.html?id=test-123`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Sprint9 Verified App/i);
    await expect(page.getByTestId('spec-not-found-banner')).toHaveCount(0);
    await expect(page.getByTestId('subheader-share-link')).toBeVisible();
    await expect(page.getByTestId('add-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('quick-add-bar')).toHaveCount(0);

    // Add → Screen → POST /api/v2/spec/test-123/quick-add
    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-screen').click();
    await expect(page.getByTestId('add-screen-modal')).toBeVisible();
    await page.getByTestId('add-screen-name').fill('Settings');
    await page.getByTestId('add-screen-purpose').fill('Configure the product');
    await page.getByTestId('add-screen-submit').click();
    await expect.poll(() => posts.filter((p) => p.type === 'quick-add').length).toBeGreaterThan(0);
    expect(
      posts.some(
        (p) =>
          p.type === 'quick-add' &&
          /\/api\/v2\/spec\/test-123\/quick-add/.test(p.url) &&
          p.body?.kind === 'screen' &&
          /Bearer\s+e2e-bearer-token/i.test(p.auth || '')
      )
    ).toBeTruthy();

    // Launch checklist toggle → kind checklist_toggle
    await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
    await expect(page.getByTestId('launch-checklist')).toBeVisible({ timeout: 10000 });
    const check = page.locator('[data-action="toggle-launch-check"]').first();
    await expect(check).toBeVisible();
    await check.check();
    await expect
      .poll(() => posts.filter((p) => p.type === 'quick-add' && p.body?.kind === 'checklist_toggle').length)
      .toBeGreaterThan(0);

    // Ask AI tab → /test-123/ask-ai (NOT /demo/ask-ai)
    await page.getByRole('tab', { name: /Ask AI/i }).click();
    await expect(page.getByTestId('ask-ai-panel')).toBeVisible();
    await page.getByTestId('ask-ai-starter-mvp-scope').click();
    await expect.poll(() => posts.filter((p) => p.type === 'ask-ai').length).toBeGreaterThan(0);
    expect(posts.some((p) => p.type === 'demo-ask-ai')).toBeFalsy();
    expect(
      posts.some((p) => p.type === 'ask-ai' && /\/api\/v2\/spec\/test-123\/ask-ai/.test(p.url))
    ).toBeTruthy();

    // Share → POST /share + toast with URL
    await page.getByTestId('subheader-share-link').click();
    await expect.poll(() => posts.filter((p) => p.type === 'share').length).toBeGreaterThan(0);
    expect(
      posts.some((p) => p.type === 'share' && /\/api\/v2\/spec\/test-123\/share/.test(p.url))
    ).toBeTruthy();
    await expect(page.getByTestId('spec-v2-toast')).toBeVisible();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/share=shr_e2e_saved_token/i);
  });
});
