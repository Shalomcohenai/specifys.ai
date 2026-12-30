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
    // Example mode: no editing actions — Create Your Own + How this works only.
    await expect(page.getByTestId('viewer-actions')).toBeVisible();
    await expect(page.getByTestId('create-own-spec')).toBeVisible();
    await expect(page.getByTestId('how-this-works')).toBeVisible();
    await expect(page.getByTestId('add-menu')).toHaveCount(0);
    await expect(page.getByTestId('quick-add-bar')).toHaveCount(0);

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

  test('Add menu Screen and Integration update a wizard preview Spec live', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const preview = {
      schemaVersion: '2.0',
      title: 'Founder UX Preview',
      preview: true,
      meta: { wizardPreview: true },
      brief: { problem: 'Demo', targetUsers: 'Founders', valueProposition: 'Ship faster', coreGoals: [] },
      requirements: [],
      screens: [
        {
          id: 'SCR-001',
          name: 'Home',
          purpose: 'Landing',
          wireframe: { components: [{ id: 'c1', type: 'header', label: 'Home' }], states: { default: {} } }
        }
      ],
      integrations: [],
      tasks: [],
      apis: [],
      architecture: { nodes: [], edges: [] }
    };
    await page.addInitScript(
      ({ key, value }) => {
        sessionStorage.setItem(key, value);
        try {
          localStorage.setItem('specifys_spec_v2_tour_done', '1');
        } catch {
          /* ignore */
        }
      },
      { key: 'specifys_wizard_preview_spec', value: JSON.stringify(preview) }
    );
    await page.goto(`${baseURL}/pages/spec-v2.html?preview=wizard`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-screen').click();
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

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-integration').click();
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
    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-integration').click();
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
    await expect(page.getByTestId('ask-ai-readonly-note')).toContainText(
      /Ask AI answers questions and does not change your spec/i
    );
    await page.getByTestId('ask-ai-starter-mvp-scope').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible();
    await expect(page.getByTestId('ask-ai-answer')).toContainText(/week|MVP|freelancer|scope/i);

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

  test('default demo Ask AI attempts live /api/v2/spec/demo/ask-ai with offline fallback', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const askAiPosts = [];
    await page.route('**/api/v2/spec/*/ask-ai', async (route) => {
      const request = route.request();
      askAiPosts.push({
        url: request.url(),
        method: request.method(),
        body: request.postDataJSON()
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer:
            'This demo plan currently includes several screens and features grounded in the Spec.',
          readOnly: true,
          mutated: false,
          source: 'llm',
          suggestedFollowUps: [
            'What should we build first for an MVP?',
            'Which 3rd-party integrations does this app need?'
          ]
        })
      });
    });

    // Default Pipeflow demo: no ?id= and no ?preview=wizard (forceDemo path).
    await page.goto(`${baseURL}/pages/spec-v2.html`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await page.getByRole('tab', { name: /Ask AI/i }).click();
    await expect(page.getByTestId('ask-ai-panel')).toBeVisible();
    await page.getByTestId('ask-ai-starter-mvp-scope').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('ask-ai-followups')).toBeVisible();

    expect(askAiPosts.length).toBeGreaterThanOrEqual(1);
    expect(askAiPosts[0].method).toBe('POST');
    expect(askAiPosts[0].url).toMatch(/\/api\/v2\/spec\/demo\/ask-ai/);
    expect(askAiPosts[0].body?.question).toMatch(/MVP scope|timeline|freelancer/i);
    expect(askAiPosts[0].body?.specV2).toBeTruthy();

    // Offline / backend failure still answers via local grounded fallback.
    await page.unroute('**/api/v2/spec/*/ask-ai');
    await page.route('**/api/v2/spec/*/ask-ai', async (route) => {
      await route.abort('failed');
    });
    await page.getByTestId('ask-ai-starter-tech-risk').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('ask-ai-answer')).toContainText(/risk/i);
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
