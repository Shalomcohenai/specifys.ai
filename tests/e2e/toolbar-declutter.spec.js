import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';

async function openMenu(page, toggleTestId) {
  const toggle = page.getByTestId(toggleTestId);
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

test.describe('Decluttered Spec 2.0 + Workspace toolbars', () => {
  test('Spec 2.0 toolbar keeps primary CTA and Tools menu with clear descriptions', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await page.waitForSelector('[data-testid="spec-v2-brand"]', { timeout: 20000 });

    await expect(page.getByTestId('top-open-workspace')).toBeVisible();
    await expect(page.getByTestId('top-open-workspace')).toContainText(/Open Workspace/i);
    await expect(page.getByTestId('tools-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('export-menu-toggle')).toBeVisible();

    // Only one primary teal CTA in the action row (not a pile of ghost buttons)
    const topbarButtons = page.locator('.s2-topbar-meta > .s2-btn, .s2-topbar-meta > a.s2-btn');
    await expect(topbarButtons).toHaveCount(1);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-toolbar-decluttered-1440.png'),
      fullPage: false
    });

    await openMenu(page, 'tools-menu-toggle');
    const toolsPanel = page.getByTestId('tools-menu-panel');
    await expect(toolsPanel).toBeVisible();
    await expect(toolsPanel).toContainText('New Spec 2.0');
    await expect(toolsPanel).toContainText('Start a fresh Spec 2.0 from your product idea');
    // Example/demo mode hides redesign (no editing). Launch tools remain.
    await expect(toolsPanel).not.toContainText('Regenerate Wireframe');
    await expect(toolsPanel).not.toContainText('Redesign this screen');
    await expect(toolsPanel).toContainText('Generate Launch & Marketing');
    await expect(toolsPanel.getByTestId('new-spec-btn')).toBeVisible();

    // Menu stays inside viewport
    const box = await toolsPanel.boundingBox();
    expect(box).toBeTruthy();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1440 + 1);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-tools-menu-open-1440.png'),
      fullPage: false
    });

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tools-menu-toggle')).toHaveAttribute('aria-expanded', 'false');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await page.waitForSelector('[data-testid="more-menu-toggle"]', { timeout: 20000 });
    await expect(page.getByTestId('more-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('tools-menu-toggle')).toBeHidden();
    await expect(page.getByTestId('export-menu-toggle')).toBeHidden();
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-toolbar-decluttered-390.png'),
      fullPage: false
    });
    await openMenu(page, 'more-menu-toggle');
    await page.waitForTimeout(50);
    const mobilePanel = page.getByTestId('more-menu-panel');
    await expect(mobilePanel).toBeVisible();
    await expect(mobilePanel).toContainText('New Spec 2.0');
    await expect(mobilePanel).toContainText('Generate Launch & Marketing');
    await expect(mobilePanel.getByTestId('more-new-spec-btn')).toBeVisible();
    await expect(mobilePanel.getByTestId('more-export-client-brief')).toBeVisible();
    await expect(mobilePanel.getByTestId('more-export-share-link')).toBeVisible();
    const mobileBox = await mobilePanel.boundingBox();
    expect(mobileBox.x).toBeGreaterThanOrEqual(-1);
    expect(mobileBox.x + mobileBox.width).toBeLessThanOrEqual(390 + 1);
    await page.screenshot({
      path: path.join(ARTIFACTS, 'spec-v2-tools-menu-open-390.png'),
      fullPage: false
    });
  });

  test('Workspace toolbar groups tools/export with clear descriptions', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
    await page.waitForSelector('[data-testid="workspace-brand"]', { timeout: 20000 });

    await expect(page.getByTestId('connect-ide-btn')).toBeVisible();
    await expect(page.getByTestId('tools-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('export-menu-toggle')).toBeVisible();

    // Export Pack / Share / Spec 2.0 View are no longer top-level siblings
    await expect(page.locator('.ws-actions > [data-testid="export-pack-btn"]')).toHaveCount(0);
    await expect(page.locator('.ws-actions > [data-testid="share-btn"]')).toHaveCount(0);
    await expect(page.locator('.ws-actions > [data-testid="spec-v2-view-link"]')).toHaveCount(0);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'workspace-toolbar-decluttered-1440.png'),
      fullPage: false
    });

    await openMenu(page, 'tools-menu-toggle');
    const toolsPanel = page.getByTestId('tools-menu-panel');
    await expect(toolsPanel).toBeVisible();
    await expect(toolsPanel).toContainText('Drift Scan');
    await expect(toolsPanel).toContainText('Compare code against spec and flag mismatches');
    await expect(toolsPanel).toContainText('Compile Agent Prompt');
    await expect(toolsPanel).toContainText('Generate a ready-to-run prompt for Cursor or Claude');
    await expect(toolsPanel).toContainText('Traceability Matrix');
    await expect(toolsPanel).toContainText('Change Proposals');
    await expect(toolsPanel.getByTestId('spec-v2-view-link')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, 'workspace-tools-menu-open-1440.png'),
      fullPage: false
    });

    await page.keyboard.press('Escape');
    await openMenu(page, 'export-menu-toggle');
    const exportPanel = page.getByTestId('export-menu-panel');
    await expect(exportPanel).toContainText('Export AGENTS.md Pack');
    await expect(exportPanel).toContainText('Download repo guardrails for AI coding agents');
    await expect(exportPanel).toContainText('Share Link');
    await expect(exportPanel).toContainText('Copy Remote MCP Config');
    await expect(exportPanel).toContainText('Connect Cursor, Claude Code, or Codex directly');
    await expect(exportPanel.getByTestId('export-pack-btn')).toBeVisible();
    await expect(exportPanel.getByTestId('share-btn')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
    await page.waitForSelector('[data-testid="more-menu-toggle"]', { timeout: 20000 });
    await expect(page.getByTestId('more-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('tools-menu-toggle')).toBeHidden();
    await expect(page.getByTestId('export-menu-toggle')).toBeHidden();
    await page.screenshot({
      path: path.join(ARTIFACTS, 'workspace-toolbar-decluttered-390.png'),
      fullPage: false
    });
    await openMenu(page, 'more-menu-toggle');
    await page.screenshot({
      path: path.join(ARTIFACTS, 'workspace-tools-menu-open-390.png'),
      fullPage: false
    });
  });
});
