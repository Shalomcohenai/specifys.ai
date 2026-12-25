import { test, expect } from '@playwright/test';

test.describe('Workspace v2 control plane', () => {
  test('Mission Control loads with matrix, drift, proposals, and next-task launcher', async ({
    page,
    baseURL,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.goto(`${baseURL}/pages/workspace.html?id=template-saas-mvp&e2e=1&view=mission-control`);

    await expect(page.getByTestId('workspace-root')).toBeVisible();
    await expect(page.getByTestId('workspace-title')).toContainText(/LaunchPad|SaaS/i);
    await expect(page.locator('body')).not.toContainText(/relaydesk/i);
    await expect(page.getByTestId('mission-control')).toBeVisible();
    await expect(page.getByTestId('traceability-matrix')).toBeVisible();
    await expect(page.getByTestId('coverage-stat')).toContainText('%');
    await expect(page.getByTestId('drift-alerts')).toBeVisible();
    await expect(page.getByTestId('proposals-inbox')).toBeVisible();
    await expect(page.getByTestId('next-task')).toBeVisible();

    await page.getByTestId('copy-agent-prompt').click();
    await expect(page.locator('#ws-toast')).toBeVisible();
    await expect(page.locator('#ws-toast')).toContainText(/copied/i);
  });

  test('Approve / Reject IDE proposals updates Mission Control', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-proposals&e2e=1&view=mission-control`);

    const approve = page.getByTestId('approve-proposal').first();
    await expect(approve).toBeVisible();
    await approve.click();
    await expect(page.locator('#ws-toast')).toContainText(/approved/i);

    await page.getByTestId('reject-proposal').first().click();
    await expect(page.locator('#ws-toast')).toContainText(/rejected/i);
  });

  test('Connect IDE drawer exposes Cursor deeplink and token generator', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-ide&e2e=1`);

    await page.getByTestId('connect-ide-btn').click();
    const drawer = page.getByTestId('connect-ide-drawer');
    await expect(drawer).toBeVisible();

    await page.getByTestId('create-token').click();
    await expect(page.getByTestId('active-token')).not.toHaveText('<TOKEN>');

    const deeplink = page.getByTestId('cursor-deeplink');
    await expect(deeplink).toHaveAttribute(
      'href',
      /cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?.*config=/
    );

    await page.getByRole('button', { name: 'Claude Code' }).click();
    await expect(page.getByTestId('claude-command')).toContainText('claude mcp add --transport http');

    await page.getByRole('button', { name: 'VS Code' }).click();
    await expect(page.getByTestId('vscode-mcp')).toContainText('mcpServers');

    await page.getByRole('button', { name: 'Windsurf' }).click();
    await expect(page.getByTestId('windsurf-mcp')).toContainText('mcpServers');
  });

  test('Export Pack modal enforces AGENTS.md token budget metadata', async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-pack&e2e=1`);
    await page.getByTestId('export-menu-toggle').click();
    await page.getByTestId('export-pack-btn').click();
    await expect(page.getByTestId('export-pack-modal')).toBeVisible();
    await expect(page.getByTestId('agents-token-meta')).toContainText(/AGENTS\.md \d+\/1800 tokens/);
    await expect(page.getByTestId('pack-preview')).not.toHaveValue('');
  });

  test('Share modal signed-out Enable share shows sign-in prompt', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-share&e2e=1`);
    await page.getByTestId('export-menu-toggle').click();
    await page.getByTestId('share-btn').click();
    await expect(page.getByTestId('share-modal')).toBeVisible();
    await expect(page.getByTestId('share-modal')).not.toContainText(/\/api\/specs/i);
    await page.getByTestId('enable-share').click();
    await expect(page.getByTestId('share-modal')).toBeVisible();
    await expect(page.getByTestId('share-signin-prompt')).toBeVisible();
    await expect(page.getByTestId('share-signin-prompt')).toContainText(/Sign in/i);
  });

  test('Nav switches living views and versions restore works', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/pages/workspace.html?id=e2e-nav&e2e=1&view=mission-control`);

    await page.getByRole('button', { name: 'Requirements & Goals' }).click();
    await expect(page.getByTestId('requirements-view')).toBeVisible();

    await page.getByRole('button', { name: 'App Structure' }).click();
    await expect(page.getByTestId('architecture-view')).toBeVisible();

    await page.getByRole('button', { name: 'Build Tasks' }).click();
    await expect(page.getByTestId('dev-tasks-view')).toBeVisible();

    await page.getByRole('button', { name: 'Ask Specifys' }).click();
    await expect(page.getByTestId('ai-chat-view')).toBeVisible();
    await page.getByTestId('send-chat').click({ trial: true });
    await page.locator('[data-chat-form] textarea').fill('What should we build next?');
    await page.getByTestId('send-chat').click();
    await expect(page.getByTestId('chat-log')).toContainText(/Demo assistant|assistant/i);
    await expect(page.getByTestId('suggested-actions').getByTestId('apply-action')).toBeVisible();
    await page.getByTestId('apply-action').click();
    await expect(page.locator('#ws-toast')).toContainText(/Applied/i);

    await page.getByRole('button', { name: 'Updates & Sync' }).click();
    await expect(page.getByTestId('versions-view')).toBeVisible();
    const restore = page.getByTestId('restore-version').first();
    await expect(restore).toBeVisible();
    await restore.click();
    await expect(page.locator('#ws-toast')).toContainText(/restored/i);
  });
});
