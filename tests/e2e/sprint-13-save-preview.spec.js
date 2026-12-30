import { test, expect } from '@playwright/test';

const PREVIEW_KEY = 'specifys_wizard_preview_spec';

const PREVIEW = {
  previewId: 'preview-e2e-001',
  title: 'Renamed Cut Shop',
  schemaVersion: '2.0',
  version: 1,
  preview: true,
  persisted: false,
  brief: {
    vision: 'Keep chair time clear.',
    problem: 'Barbershop bookings',
    targetUsers: 'Barbershop owners',
    coreValue: 'Clear bookings',
    successMetrics: [],
    constraints: []
  },
  screens: [
    {
      id: 'SCR-001',
      name: 'Book an appointment',
      purpose: 'Pick a time.',
      route: '/book',
      userFlowNextIds: [],
      linkedReqIds: [],
      wireframe: { layout: 'stack', components: [], states: [] }
    },
    {
      id: 'SCR-099',
      name: 'Walk-in list',
      purpose: 'See who is waiting.',
      route: '/walk-in-list',
      userFlowNextIds: [],
      linkedReqIds: [],
      wireframe: { layout: 'stack', components: [], states: [] }
    }
  ],
  requirements: [],
  tasks: [],
  architecture: { nodes: [], edges: [], dataModels: [] },
  apiContract: { endpoints: [] }
};

async function dismissTour(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('specifys_spec_v2_tour_done', '1');
    } catch {
      /* ignore */
    }
  });
}

async function mockSignedIn(page) {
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
}

async function seedPreview(page) {
  await page.addInitScript(
    ({ key, spec }) => {
      if (!location.search.includes('preview=wizard')) return;
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify(spec));
    },
    { key: PREVIEW_KEY, spec: PREVIEW }
  );
}

test.describe('Sprint 13 — sign in saves the previewed Spec', () => {
  test('signed-in return saves the preview and opens the saved spec', async ({ page }) => {
    await dismissTour(page);
    await mockSignedIn(page);
    await seedPreview(page);
    const saves = [];
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      const body = route.request().postDataJSON();
      saves.push(body);
      expect(route.request().headers().authorization || '').toMatch(/Bearer\s+e2e-bearer-token/i);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          specId: 'saved-preview-1',
          persisted: true,
          viewerUrl: '/pages/spec-v2.html?id=saved-preview-1',
          specV2: { ...PREVIEW, title: body.specV2.title }
        })
      });
    });
    await page.route('**/api/v2/spec/wizard-generate', async (route) => {
      throw new Error('save must not regenerate the Spec');
    });
    await page.route('**/api/v2/specs/saved-preview-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          specId: 'saved-preview-1',
          specV2: { ...PREVIEW, id: 'saved-preview-1', preview: false }
        })
      });
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page).toHaveURL(/id=saved-preview-1/);
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect(saves[0].specV2.title).toBe('Renamed Cut Shop');
    expect(saves[0].specV2.screens.some((screen) => screen.name === 'Walk-in list')).toBeTruthy();
    const leftover = await page.evaluate((key) => sessionStorage.getItem(key), PREVIEW_KEY);
    expect(leftover).toBeNull();
  });

  test('failed save keeps the preview and offers Try again', async ({ page }) => {
    await dismissTour(page);
    await mockSignedIn(page);
    await seedPreview(page);
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'nope' } })
      });
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('preview-save-retry')).toBeVisible();
    await expect(page.getByTestId('preview-save-status')).toContainText(/Could not save your Spec/i);
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    const leftover = await page.evaluate((key) => sessionStorage.getItem(key), PREVIEW_KEY);
    expect(leftover).toBeTruthy();
    expect(JSON.parse(leftover).title).toBe('Renamed Cut Shop');
  });

  test('signed-in account with no credits keeps the preview and points to Pro', async ({ page }) => {
    await dismissTour(page);
    await mockSignedIn(page);
    await seedPreview(page);
    let saveCalls = 0;
    let creditCalls = 0;
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      saveCalls += 1;
      await route.fulfill({
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'INSUFFICIENT_CREDITS' } })
      });
    });
    await page.route('**/api/v3/credits', async (route) => {
      creditCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ unlimited: false, total: 0 })
      });
    });
    await page.route('**/api/v2/spec/wizard-generate', async () => {
      throw new Error('save must not regenerate the Spec');
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page).toHaveURL(/preview=wizard/);
    await expect(page.getByTestId('preview-save-status')).toContainText(
      /You have used your free spec\. Your preview is still here/i
    );
    await expect(page.getByTestId('preview-save-pro')).toBeVisible();
    await expect(page.getByTestId('preview-save-pro')).toHaveAttribute('href', '/pages/pricing.html');
    await expect(page.getByTestId('preview-save-again')).toBeVisible();
    await expect(page.getByTestId('preview-save-retry')).toHaveCount(0);
    await expect(page.getByTestId('spec-title-edit')).toContainText('Renamed Cut Shop');
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    const leftover = await page.evaluate((key) => sessionStorage.getItem(key), PREVIEW_KEY);
    expect(leftover).toBeTruthy();
    expect(JSON.parse(leftover).title).toBe('Renamed Cut Shop');
    expect(saveCalls).toBe(1);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/preview=wizard/);
    await expect(page.getByTestId('preview-save-status')).toContainText(
      /You have used your free spec\. Your preview is still here/i
    );
    await expect(page.getByTestId('preview-save-pro')).toBeVisible();
    await expect(page.getByTestId('preview-save-again')).toBeVisible();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Renamed Cut Shop');
    expect(saveCalls).toBe(1);
    expect(creditCalls).toBeGreaterThanOrEqual(1);
  });

  test('limit then Pro credits on reopen saves the preview', async ({ page }) => {
    await dismissTour(page);
    await mockSignedIn(page);
    await seedPreview(page);
    let saveCalls = 0;
    let unlimited = false;
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      saveCalls += 1;
      if (!unlimited) {
        await route.fulfill({
          status: 402,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INSUFFICIENT_CREDITS' } })
        });
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          specId: 'saved-after-upgrade',
          persisted: true,
          viewerUrl: '/pages/spec-v2.html?id=saved-after-upgrade'
        })
      });
    });
    await page.route('**/api/v3/credits', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          unlimited ? { unlimited: true, total: 0 } : { unlimited: false, total: 0 }
        )
      });
    });
    await page.route('**/api/v2/specs/saved-after-upgrade', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          specId: 'saved-after-upgrade',
          specV2: { ...PREVIEW, id: 'saved-after-upgrade', preview: false }
        })
      });
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('preview-save-again')).toBeVisible();
    expect(saveCalls).toBe(1);

    unlimited = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/id=saved-after-upgrade/);
    expect(saveCalls).toBeGreaterThanOrEqual(2);
  });

  test('limit then a different account saves the preview', async ({ page }) => {
    await dismissTour(page);
    await mockSignedIn(page);
    await seedPreview(page);
    const saves = [];
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      const body = route.request().postDataJSON();
      saves.push(body);
      if (saves.length === 1) {
        await route.fulfill({
          status: 402,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INSUFFICIENT_CREDITS' } })
        });
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          specId: 'saved-by-other',
          persisted: true,
          viewerUrl: '/pages/spec-v2.html?id=saved-by-other'
        })
      });
    });
    await page.route('**/api/v3/credits', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ unlimited: false, total: 0 })
      });
    });
    await page.route('**/api/v2/specs/saved-by-other', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          specId: 'saved-by-other',
          specV2: { ...PREVIEW, id: 'saved-by-other', preview: false }
        })
      });
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('preview-save-again')).toBeVisible();
    expect(saves.length).toBe(1);

    await page.addInitScript(() => {
      const user = {
        uid: 'e2e-user-other',
        email: 'other@specifys-ai.com',
        displayName: 'Other Founder',
        getIdToken: async () => 'e2e-other-token'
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
    await seedPreview(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/id=saved-by-other/);
    expect(saves.length).toBe(2);
  });

  test('rename and Add stay in the preview that sign-in saves', async ({ page }) => {
    await dismissTour(page);
    await seedPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-title-edit')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('start-rename').click();
    await page.getByTestId('rename-input').fill('Neighborhood Book');
    await page.getByTestId('commit-rename').click();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Neighborhood Book');

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-screen').click();
    await page.getByTestId('add-screen-name').fill('Chair queue');
    await page.getByTestId('add-screen-purpose').fill('See who is waiting for a chair.');
    await page.getByTestId('add-screen-submit').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Added/i);

    const stored = await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)), PREVIEW_KEY);
    expect(stored.title).toBe('Neighborhood Book');
    expect(stored.overview.appName).toBe('Neighborhood Book');
    expect(stored.screens.some((screen) => screen.name === 'Chair queue')).toBeTruthy();

    await mockSignedIn(page);
    const saves = [];
    await page.route('**/api/v2/spec/save-preview', async (route) => {
      saves.push(route.request().postDataJSON());
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          specId: 'saved-preview-2',
          persisted: true,
          viewerUrl: '/pages/spec-v2.html?id=saved-preview-2'
        })
      });
    });
    await page.route('**/api/v2/spec/wizard-generate', async () => {
      throw new Error('save must not regenerate the Spec');
    });
    await page.route('**/api/v2/specs/saved-preview-2', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          specId: 'saved-preview-2',
          specV2: { ...stored, id: 'saved-preview-2', preview: false }
        })
      });
    });

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page).toHaveURL(/id=saved-preview-2/);
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect(saves[0].specV2.title).toBe('Neighborhood Book');
    expect(saves[0].specV2.overview.appName).toBe('Neighborhood Book');
    expect(saves[0].specV2.screens.some((screen) => screen.name === 'Chair queue')).toBeTruthy();
  });
});
