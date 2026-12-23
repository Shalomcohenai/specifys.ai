import { test, expect } from '@playwright/test';

const EXAMPLES = ['saas-crm', 'habit-tracker-mobile', 'ai-support-agent'];

test.describe('Spec 2.0 + Workspace cross-navigation flow', () => {
  test('Spec 2.0 loads cleanly in demo mode with Overview & Goals', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1`);

    await expect(page.getByTestId('spec-v2-root')).toBeVisible();
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();
    await expect(page.getByTestId('spec-source')).toContainText(/Demo/i);
    await expect(page.getByTestId('spec-id')).toHaveText('saas-crm');
    await expect(page.getByRole('heading', { name: 'What we are building' })).toBeVisible();
    await expect(page.locator('.s2-screen-map, [data-pan-root]').first()).toBeVisible();
    await expect(page.getByTestId('example-switcher')).toBeVisible();
    await expect(page.getByTestId('example-switcher-picker-toggle')).toContainText(/Example App/i);
    await expect(page.getByTestId('quick-add-bar')).toBeVisible();
    await expect(page.getByRole('tab', { name: /Overview & Goals/i })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index,\s*follow/i);
  });

  test('switches between all 3 clean Spec 2.0 examples', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?e2e=1&id=saas-crm`);

    for (const id of EXAMPLES) {
      await page.getByTestId('example-switcher-picker-toggle').click();
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(id);
      await expect(page.getByTestId(`example-${id}`)).toHaveClass(/is-active/);
    }
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
  });

  test('wireframe screen switcher, REQ auto-select, system view, and API explorer', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1`);

    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('regenerate-wireframe')).toBeVisible();
    await expect(page.getByTestId('wireframe-screen-switcher')).toBeVisible();
    await expect(page.locator('.s2-kicker').filter({ hasText: 'App Screens' })).toBeVisible();
    await expect(page.locator('.s2-wf-inspector')).toContainText(/REQ-/);
    await expect(page.locator('.s2-wf-visual').first()).toBeVisible();

    const switcher = page.getByTestId('wireframe-screen-switcher');
    const switcherStyle = await switcher.evaluate((el) => {
      const s = getComputedStyle(el);
      return { display: s.display, gap: s.gap || s.columnGap };
    });
    expect(switcherStyle.display).toBe('flex');
    expect(Number.parseFloat(switcherStyle.gap)).toBeGreaterThanOrEqual(10);

    const scrButtons = switcher.locator('.s2-screen-switch');
    const scrCount = await scrButtons.count();
    expect(scrCount).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < Math.min(scrCount, 5); i += 1) {
      const pad = await scrButtons.nth(i).evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          paddingInline: Number.parseFloat(s.paddingLeft) + Number.parseFloat(s.paddingRight),
          whiteSpace: s.whiteSpace
        };
      });
      expect(pad.paddingInline).toBeGreaterThanOrEqual(20);
      expect(pad.whiteSpace).toBe('nowrap');
    }
    if (scrCount >= 2) {
      const boxes = await Promise.all([0, 1].map(async (i) => scrButtons.nth(i).boundingBox()));
      expect(boxes[0]).toBeTruthy();
      expect(boxes[1]).toBeTruthy();
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width + 4);
    }

    for (const state of ['default', 'loading', 'empty', 'error']) {
      await page.locator(`[data-action="wireframe-state"][data-state="${state}"]`).click();
      await expect(
        page.locator(`[data-action="wireframe-state"][data-state="${state}"]`)
      ).toHaveClass(/is-active/);
    }

    await page.getByTestId('wireframe-screen-SCR-002').click();
    await expect(page.locator('.s2-wf-inspector')).toContainText(/REQ-/);

    await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
    await expect(page.locator('.s2-architecture')).toBeVisible();
    await expect(page.getByTestId('integrations-section')).toBeVisible();
    await expect(page.locator('.s2-api-explorer')).toBeVisible();
    await expect(page.locator('body')).toContainText(/API-/);
  });

  test('legacy upgrade UI is retired; Launch & Marketing has distinct pillars and tactics', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1&legacy=1`);

    await expect(page.locator('.s2-upgrade-banner')).toHaveCount(0);

    await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
    await page.locator('.s2-main [data-action="generate-gtm"]').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Launch|Marketing|GTM/i);
    await expect(page.locator('.s2-gtm')).toContainText(/Go-To-Market|Channels|GEO|Content pillars/i);
    await expect(page.locator('.s2-gtm')).toContainText(/Tactics:/);
    await expect(page.locator('.s2-gtm')).not.toContainText(/Tactics:\s*$/);
  });

  test('New Spec signed-out path shows Sign-In + Interactive Preview (no Pipeflow clone)', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1`);
    await page.getByTestId('tools-menu-toggle').click();
    await page.getByTestId('new-spec-btn').click();
    await page.getByTestId('new-spec-idea').fill('A meditation timer for remote teams');
    await page.getByTestId('new-spec-title-input').fill('Stillpoint');
    await page.getByTestId('generate-spec-submit').click();

    await expect(page.getByTestId('new-spec-signin-banner')).toBeVisible();
    await expect(page.getByTestId('new-spec-sign-in')).toBeVisible();
    await page.getByTestId('try-interactive-preview').click();

    await expect(page.getByTestId('spec-v2-toast')).toContainText(/preview|ready|sign in/i);
    await expect(page.getByTestId('preview-banner')).toBeVisible();
    await expect(page.getByTestId('spec-id')).toHaveText(/preview-/);
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Stillpoint|meditation/i);
    await expect(page.getByTestId('spec-v2-main')).not.toContainText(/Pipeflow CRM/i);
  });

  test('navigates to Workspace and back with demo handoff and zero RelayDesk', async ({
    page,
    baseURL
  }) => {
    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));

    await page.goto(`${baseURL}/pages/spec-v2.html?id=saas-crm&e2e=1&tab=tasks`);

    await page.getByRole('tab', { name: /Build Plan/i }).click();
    const openWorkspace = page.getByTestId('open-control-plane').first();
    await expect(openWorkspace).toHaveAttribute('href', /\/pages\/workspace\.html\?id=saas-crm/);
    await expect(openWorkspace).toHaveAttribute('href', /e2e=1/);

    await openWorkspace.click();
    await expect(page).toHaveURL(/\/pages\/workspace\.html\?.*id=saas-crm/);
    await expect(page).toHaveURL(/e2e=1/);
    await expect(page.getByTestId('workspace-root')).toBeVisible();
    await expect(page.getByTestId('mission-control')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
    await expect(page.getByTestId('workspace-title')).not.toContainText(/relaydesk/i);

    await page.getByTestId('tools-menu-toggle').click();
    const specLink = page.getByTestId('spec-v2-view-link');
    await expect(specLink).toHaveAttribute('href', /\/pages\/spec-v2\.html\?id=saas-crm.*e2e=1/);
    await expect(specLink).toHaveCSS('text-decoration-line', 'none');
    await specLink.click();
    await expect(page).toHaveURL(/\/pages\/spec-v2\.html\?.*id=saas-crm/);
    await expect(page).toHaveURL(/e2e=1/);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();

    const authNoise = errors.filter(
      (e) => /401|404|relaydesk/i.test(e) && !/favicon|firebase/i.test(e)
    );
    expect(authNoise).toEqual([]);
  });

  test('Workspace defaults away from RelayDesk; compile modal switches IDE targets', async ({
    page,
    baseURL,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.goto(`${baseURL}/pages/workspace.html?e2e=1&view=mission-control`);

    await expect(page.getByTestId('workspace-title')).toContainText(/LaunchPad|SaaS/i);
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
    await expect(page.getByTestId('proposal-risk').first()).toBeVisible();

    await page.getByTestId('template-switcher').waitFor({ state: 'visible' });
    await page.getByTestId('template-switcher-picker-toggle').click();
    await page.getByTestId('template-saas-mvp').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/LaunchPad|SaaS/i);

    await page.getByTestId('template-switcher-picker-toggle').click();
    await page.getByTestId('template-mobile-app').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/Habitide|Habit/i);

    await page.getByTestId('template-switcher-picker-toggle').click();
    await page.getByTestId('template-ai-agent-tool').click();
    await expect(page.getByTestId('workspace-title')).toContainText(/ReviewerMCP|Review/i);

    await page.getByTestId('run-drift-scan').click();
    await expect(page.locator('#ws-toast')).toContainText(/drift scan/i);

    await page.getByTestId('compile-ide-select').selectOption('claude');
    await page.getByTestId('compile-agent-prompt').click();
    const compileModal = page.getByTestId('compile-prompt-modal');
    await expect(compileModal).toBeVisible();
    await expect(page.getByTestId('compile-token-badge')).toBeVisible();
    await expect(page.getByTestId('compile-prompt-preview')).not.toHaveValue('');

    await page.getByTestId('compile-target-cursor').click();
    await expect(page.getByTestId('compile-prompt-preview')).not.toHaveValue('');
    await page.getByTestId('compile-target-codex').click();
    await expect(page.getByTestId('compile-prompt-preview')).not.toHaveValue('');

    await page.keyboard.press('Escape');
    await expect(compileModal).toBeHidden();
  });

  test('Escape closes Export Pack; Connect IDE keeps exact filenames and GitHub Action tab', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=template-saas-mvp&e2e=1`);

    await page.getByTestId('export-menu-toggle').click();
    await page.getByTestId('export-pack-btn').click();
    await expect(page.getByTestId('export-pack-modal')).toBeVisible();
    await expect(page.getByTestId('export-pack-modal')).toContainText('AGENTS.md');
    await expect(page.getByTestId('export-pack-modal')).toContainText('.cursor/rules/specifys.mdc');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('export-pack-modal')).toBeHidden();

    await page.getByTestId('connect-ide-btn').click();
    const drawer = page.getByTestId('connect-ide-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toContainText(/Wired to POST\/GET\/DELETE/i);
    await expect(drawer).toContainText('.cursor/rules/specifys.mdc');
    await page.getByRole('button', { name: 'Claude Code' }).click();
    await expect(page.getByTestId('claude-command')).toBeVisible();
    await page.getByRole('button', { name: 'GitHub Action' }).click();
    await expect(page.getByTestId('github-action-yaml')).toContainText('Specifys Spec Sync');
    await page.getByRole('button', { name: 'VS Code' }).click();
    await expect(page.getByTestId('vscode-mcp')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  });
});
