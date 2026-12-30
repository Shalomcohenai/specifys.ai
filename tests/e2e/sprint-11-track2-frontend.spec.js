/**
 * Sprint 11 Track 2 — AGENTS.md Quick-Add sync, Ask AI starter chips,
 * founder-friendly homepage demo card labels.
 */
import fs from 'fs';
import path from 'path';
import { test, expect } from '@playwright/test';

const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

const PREVIEW_SPEC = {
  schemaVersion: '2.0',
  title: 'Studio Merch Hub',
  preview: true,
  persisted: false,
  demoMode: true,
  meta: {
    previewNotice: 'Sign in free to save this spec permanently to your account',
    wizardPreview: true
  },
  brief: {
    problem: 'Studios lose merch and review context across tools',
    targetUsers: 'Boutique studio founders',
    valueProposition: 'Reviews + merch in one living Spec',
    coreGoals: ['Studio reviews', 'Merch sync'],
    nonGoals: ['POS hardware'],
    successMetrics: ['Review response under 24h']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Member home',
      description: 'Members see studio highlights',
      priority: 'must',
      state: 'ready',
      acceptanceCriteria: ['Home loads highlights'],
      screenIds: ['SCR-001'],
      apiIds: [],
      taskIds: ['TASK-001']
    }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Home',
      purpose: 'Studio highlights',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [{ id: 'cmp-home', type: 'card', label: 'Highlights', requirementIds: ['REQ-001'] }],
        states: { default: { banner: null, rows: 2, cta: 'Continue' } }
      }
    }
  ],
  tasks: [
    {
      id: 'TASK-001',
      title: 'Build home screen',
      status: 'todo',
      requirementIds: ['REQ-001'],
      agentPrompt: 'Implement home highlights'
    }
  ],
  architecture: {
    summary: 'Studio merch stack',
    components: [
      { id: 'cmp-web', name: 'Web App', role: 'Member screens' },
      { id: 'cmp-api', name: 'API', role: 'Domain rules' }
    ],
    nodes: [
      { id: 'node-web', label: 'Web app', layer: 'client' },
      { id: 'node-api', label: 'API', layer: 'backend' }
    ],
    edges: [],
    dataModels: [{ name: 'Review', fields: ['id', 'rating'] }]
  },
  integrations: [],
  apis: [{ id: 'API-001', method: 'GET', path: '/home', summary: 'Home feed' }],
  goToMarket: {
    icp: 'Boutique studio founders',
    channels: ['Organic'],
    launchChecklist: [{ id: 'check-1', label: 'Publish waitlist', done: false }]
  }
};

test.describe('Sprint 11 Track 2 frontend', () => {
  test('Quick-Add screen + Shopify appear in copied Workspace AGENTS.md with zero undefined', async ({
    page,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // Seed once after first document load — do NOT use addInitScript, which would
    // overwrite Quick-Add mutations when navigating to Workspace.
    await page.goto('/pages/spec-v2.html?preview=wizard');
    await page.evaluate(
      ({ key, value }) => {
        sessionStorage.setItem(key, value);
        try {
          localStorage.setItem('specifys_spec_v2_tour_done', '1');
        } catch {
          /* ignore */
        }
      },
      { key: WIZARD_PREVIEW_STORAGE_KEY, value: JSON.stringify(PREVIEW_SPEC) }
    );
    await page.reload();
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-screen').click();
    await expect(page.getByTestId('add-screen-modal')).toBeVisible();
    await page.getByTestId('add-screen-name').fill('Studio Reviews');
    await page.getByTestId('add-screen-purpose').fill('Members leave and read studio reviews');
    await page.getByTestId('add-screen-submit').click();
    await expect(page.getByRole('tab', { name: /App Screens/i })).toBeVisible();
    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Studio Reviews/i);

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-integration').click();
    await expect(page.getByTestId('add-integration-modal')).toBeVisible();
    await page.getByTestId('integration-preset-custom').click();
    await page.getByTestId('add-integration-custom-name').fill('Shopify');
    await page.getByTestId('add-integration-purpose').fill('Sync studio merch orders');
    await page.getByTestId('add-integration-submit').click();
    await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Shopify/i);

    // Confirm preview storage carries Quick-Add mutations before Workspace boot.
    const stored = await page.evaluate((key) => sessionStorage.getItem(key), WIZARD_PREVIEW_STORAGE_KEY);
    expect(stored).toMatch(/Studio Reviews/);
    expect(stored).toMatch(/Shopify/);

    await page.goto('/pages/workspace.html?preview=wizard');
    await expect(page.getByTestId('workspace-root')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('copy-agents-md-btn')).toBeVisible({ timeout: 15000 });

    const agentsMd = await page.locator('[data-agents-md-source]').inputValue();
    expect(agentsMd).toContain('SCR-002 · Studio Reviews');
    expect(agentsMd).toContain('REQ-002 — Support screen: Studio Reviews');
    expect(agentsMd).toContain('Shopify: Sync studio merch orders');
    expect(agentsMd).not.toMatch(/undefined/);

    await page.getByTestId('copy-agents-md-btn').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(agentsMd);

    await page.getByTestId('copy-agent-prompt').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('# Agent task:');
    const nextTaskPrompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(nextTaskPrompt).toContain('Studio Reviews');
    expect(nextTaskPrompt).toContain('Shopify');
    expect(nextTaskPrompt).not.toMatch(/undefined/);
  });

  test('Ask AI starter chip populates and submits the question', async ({ page }) => {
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
          answer: 'A focused MVP for a freelancer is about 3–5 weeks for the must-have journey.',
          readOnly: true,
          mutated: false,
          source: 'llm',
          suggestedFollowUps: [
            'Which screen should we build first?',
            'What is the biggest technical risk in this plan?'
          ]
        })
      });
    });

    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm');
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await page.getByRole('tab', { name: /Ask AI/i }).click();
    await expect(page.getByTestId('ask-ai-starters')).toBeVisible();
    await expect(page.getByTestId('ask-ai-starter-mvp-scope')).toBeVisible();
    await expect(page.getByTestId('ask-ai-starter-tech-risk')).toBeVisible();
    await expect(page.getByTestId('ask-ai-starter-first-screen')).toBeVisible();
    await expect(page.getByTestId('ask-ai-starter-ask-dev')).toBeVisible();

    await page.getByTestId('ask-ai-starter-mvp-scope').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('ask-ai-input')).toHaveValue(/MVP scope & timeline for a freelancer/i);

    expect(askAiPosts.length).toBeGreaterThanOrEqual(1);
    expect(askAiPosts[0].body?.question).toMatch(/Estimate MVP scope & timeline for a freelancer/);
    expect(askAiPosts[0].body?.specV2).toBeTruthy();
  });

  test('homepage demo card uses founder-friendly labels with zero orange or underlines', async ({
    page
  }) => {
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`${msg.text()} ${msg.location().url}`);
    });

    await page.goto('/');
    const plane = page.locator('[data-control-plane]');
    await expect(plane).toBeVisible();
    await expect(plane.locator('[data-bd-node="ide"]')).toContainText('Synced to AI Agents');
    await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Cursor' })).toBeVisible();
    await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Claude Code' })).toBeVisible();
    await expect(plane.locator('.hv-cp__ide').filter({ hasText: 'Codex' })).toBeVisible();
    await expect(plane.locator('.hv-bd-sync__via')).toContainText('Ready for your dev or AI coder');
    await expect(plane.locator('.hv-bd-sync__via')).not.toContainText(/Remote MCP/i);
    await expect(plane.locator('code').filter({ hasText: 'Database · Login · Offline Sync' })).toBeVisible();
    await expect(plane.locator('code').filter({ hasText: 'Sync Queue' })).toHaveCount(0);

    const brandAudit = await plane.evaluate((root) => {
      const bad = [];
      for (const el of root.querySelectorAll('*')) {
        const styles = getComputedStyle(el);
        if (styles.textDecorationLine?.includes('underline')) {
          bad.push(`underline:${el.tagName}.${el.className}`);
        }
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor']) {
          const value = styles[prop];
          if (!value || value === 'rgba(0, 0, 0, 0)' || value === 'transparent') continue;
          const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
          if (!m) continue;
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          // orange / amber family
          if (r > 180 && g > 80 && g < 180 && b < 80) {
            bad.push(`orange:${prop}:${value}`);
          }
        }
      }
      return bad;
    });
    expect(brandAudit).toEqual([]);

    // Stage copy is rendered by script, so check every stage and not just the static labels.
    for (const stage of [1, 2, 3, 4]) {
      await plane.locator(`[data-bd-phase="${stage}"]`).click();
      await expect(plane).toHaveAttribute('data-stage', String(stage));
      await expect(plane).not.toContainText(/Remote MCP|Sync Queue/i);
    }

    // The static test server has no Vercel analytics script, backend, or guaranteed internet access.
    const unavailableInTests =
      /\/_vercel\/insights\/|localhost:10000\/api\/|https:\/\/[^/ ]*(google|doubleclick|googletagmanager)[^/ ]*\//i;
    expect(consoleErrors.filter((e) => !unavailableInTests.test(e))).toEqual([]);
  });

  test('source files stamp local modules and keep a single version per page', async () => {
    const { assertPagesUseSingleStampedVersions } = await import('./cache-bust-graph.js');
    assertPagesUseSingleStampedVersions(expect, [
      'pages/spec-v2.html',
      'pages/workspace.html',
      'pages/spec-brief.html',
      'pages/new-spec.html',
      'pages/auth.html'
    ]);
  });
});
