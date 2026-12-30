import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';

const DEMO_SPEC = {
  schemaVersion: '2.0',
  version: 1,
  title: 'Pulse Habit',
  preview: true,
  brief: {
    vision: 'Help remote teams build healthy habits',
    problem: 'Remote teams lose momentum without gentle accountability',
    targetUsers: 'Remote team leads',
    valueProposition: 'Daily check-ins that stick',
    coreGoals: ['User Accounts', 'Dashboard', 'Notifications']
  },
  requirements: [
    { id: 'REQ-001', title: 'User Accounts', priority: 'must', status: 'draft' },
    { id: 'REQ-002', title: 'Dashboard', priority: 'should', status: 'draft' },
    { id: 'REQ-003', title: 'Notifications', priority: 'nice', status: 'draft' }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Home Dashboard',
      purpose: 'See today’s habit check-ins',
      requirementIds: ['REQ-002'],
      wireframe: {
        layout: 'stack',
        components: [{ id: 'c1', type: 'header', label: 'Home' }],
        states: { default: { banner: null, rows: 2, cta: 'Continue' } }
      }
    },
    {
      id: 'SCR-002',
      name: 'Check-In',
      purpose: 'Log a habit for the day',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [{ id: 'c2', type: 'cta', label: 'Check in' }],
        states: { default: { banner: null, rows: 1, cta: 'Save' } }
      }
    }
  ],
  integrations: [
    { id: 'INT-001', name: 'Google Sign-In', purpose: 'Sign in with Google' },
    { id: 'INT-002', name: 'SendGrid Email', purpose: 'Send reminders' }
  ],
  architecture: {
    nodes: [
      { id: 'node-web', label: 'Web App', layer: 'frontend', tech: 'Web' },
      { id: 'node-api', label: 'API', layer: 'backend', tech: 'API' },
      { id: 'node-google', label: 'Google Sign-In', layer: 'external', tech: '3rd-party' }
    ],
    edges: [
      { from: 'node-web', to: 'node-api', label: 'HTTPS', protocol: 'HTTPS' },
      { from: 'node-api', to: 'node-google', label: 'OAuth', protocol: 'HTTPS' }
    ]
  },
  tasks: [
    { id: 'TASK-001', title: 'Ship sign-in', status: 'todo', requirementIds: ['REQ-001'] },
    { id: 'TASK-002', title: 'Build dashboard', status: 'todo', requirementIds: ['REQ-002'] }
  ],
  apis: [],
  goToMarket: {
    positioning: 'Habit coaching for remote teams',
    icp: { title: 'Remote team leads', buyerPersona: 'Distributed managers' },
    channels: ['LinkedIn', 'Indie Hackers', 'Warm intros'],
    launchPlan: [
      {
        phase: 'Pre-Launch',
        goals: ['Finalize pitch'],
        tactics: ['Publish API token docs on /pages/spec-v2.html example']
      },
      { phase: 'Launch Day', goals: ['Announce'], tactics: ['Email warm list'] },
      { phase: 'First 100 Users', goals: ['Learn'], tactics: ['Talk to 5 users'] }
    ]
  },
  meta: {
    previewNotice: 'Sign in free to save this spec permanently to your account',
    wizardPreview: true
  }
};

async function mockWizardApis(page) {
  await page.route('**/api/v2/spec/wizard-generate', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        specId: null,
        specV2: DEMO_SPEC,
        persisted: false,
        demoMode: true,
        source: 'deterministic'
      })
    });
  });

  await page.route('**/api/v2/spec/*/ask-ai', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        answer:
          'Pulse Habit currently includes 2 screens and 3 features. Focus on the Home Dashboard first.',
        readOnly: true,
        mutated: false,
        source: 'spec-grounded',
        suggestedFollowUps: [
          'What should we build first for an MVP?',
          'Which 3rd-party integrations does this app need?'
        ]
      })
    });
  });

  await page.route('**/api/v2/telemetry/funnel', async (route) => {
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, stored: false, event: 'wizard_started' })
    });
  });
}

test.describe('Sprint 8 Wave 2 — Idea Wizard + Spec Viewer', () => {
  test('3-step wizard generates a demo Spec and opens preview viewer', async ({
    page,
    baseURL
  }) => {
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await mockWizardApis(page);
    // Sprint 13 covers the tour; keep this flow unblocked for Ask AI clicks.
    await page.addInitScript(() => {
      try {
        localStorage.setItem('specifys_spec_v2_tour_done', '1');
      } catch {
        /* ignore */
      }
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/new-spec.html`);

    await expect(page.getByTestId('wizard-header')).toBeVisible();
    await expect(page.getByTestId('wizard-brand')).toContainText(/Specifys/i);
    await expect(page.getByTestId('wizard-home-link')).toHaveCount(0);
    await expect(page.getByTestId('wizard-step-1')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint8-wizard-step1-1440.png'),
      fullPage: false
    });

    await page.getByTestId('wizard-sample-habit').click();
    await expect(page.getByTestId('wizard-app-name')).toHaveValue(/Pulse Habit/i);
    await page.getByTestId('wizard-next-1').click();
    await expect(page.getByTestId('wizard-step-2')).toBeVisible();
    await page.getByTestId('wizard-next-2').click();
    await expect(page.getByTestId('wizard-step-3')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint8-wizard-step3-1440.png'),
      fullPage: false
    });

    await Promise.all([
      page.waitForURL(/\/pages\/spec-v2\.html\?preview=wizard/),
      page.getByTestId('wizard-generate').click()
    ]);

    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    await expect(page.getByTestId('auth-sign-in')).toContainText(/Sign in to save/i);
    await expect(page.getByTestId('viewer-actions')).toBeVisible();
    await expect(page.getByTestId('add-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('how-this-works')).toBeVisible();
    await expect(page.getByTestId('create-own-spec')).toHaveCount(0);
    await expect(page.getByTestId('spec-v2-home-link')).toHaveCount(0);
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Pulse Habit/i);
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Remote teams|Daily check-ins|User Accounts/i);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint8-spec-preview-wizard-1440.png'),
      fullPage: false
    });

    // Ask AI + suggested follow-ups
    await page.getByRole('tab', { name: /Ask AI/i }).click();
    await expect(page.getByTestId('ask-ai-panel')).toBeVisible();
    await page.getByTestId('ask-ai-starter-first-screen').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('ask-ai-readonly-note')).toContainText(
      /Ask AI answers questions and does not change your spec/i
    );
    await expect(page.getByTestId('ask-ai-followups')).toBeVisible();
    await page.getByTestId('ask-ai-followup-0').click();
    await expect(page.getByTestId('ask-ai-answer')).toBeVisible();

    // Zero orange/amber — including .s2-priority-should
    await page.getByRole('tab', { name: /Overview & Goals/i }).click();
    const colorAudit = await page.evaluate(() => {
      const bad = [];
      const nodes = [...document.querySelectorAll('body *')];
      for (const el of nodes) {
        const styles = getComputedStyle(el);
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor']) {
          const value = styles[prop];
          if (!value || value === 'rgba(0, 0, 0, 0)' || value === 'transparent') continue;
          const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
          if (!m) continue;
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          // Amber/orange heuristic: high red, mid green, low blue
          if (r > 140 && g > 70 && g < 160 && b < 80) {
            bad.push({
              tag: el.tagName,
              className: el.className,
              prop,
              value
            });
          }
        }
      }
      const should = document.querySelector('.s2-priority-should');
      const shouldColor = should ? getComputedStyle(should).color : null;
      return { bad, shouldColor, shouldClass: should?.className || null };
    });

    expect(colorAudit.bad, JSON.stringify(colorAudit.bad.slice(0, 8), null, 2)).toEqual([]);
    if (colorAudit.shouldColor) {
      expect(colorAudit.shouldColor).not.toMatch(/154,\s*91,\s*18/);
      expect(colorAudit.shouldColor).not.toMatch(/rgb\(154/);
    }

    // Zero underlines on hover for key links/buttons
    const underlineAudit = await page.evaluate(async () => {
      const targets = [
        ...document.querySelectorAll(
          'a, button, .s2-create-own, .s2-ask-chip, .s2-home-link, .brand-lockup'
        )
      ].slice(0, 40);
      const offenders = [];
      for (const el of targets) {
        el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        const deco = getComputedStyle(el).textDecorationLine || getComputedStyle(el).textDecoration;
        if (String(deco).includes('underline')) {
          offenders.push(el.className || el.tagName);
        }
      }
      return offenders;
    });
    expect(underlineAudit).toEqual([]);

    // Founder-friendly checklist copy (no API token docs)
    await page.getByRole('tab', { name: /Launch & Marketing/i }).click();
    await expect(page.getByTestId('launch-checklist')).toBeVisible();
    await expect(page.getByTestId('launch-checklist')).toContainText(/beta testers/i);
    await expect(page.getByTestId('launch-checklist')).not.toContainText(/API token docs/i);

    expect(
      consoleErrors.filter((e) => !/favicon|Firebase|net::ERR/i.test(e)),
      consoleErrors.join('\n')
    ).toEqual([]);
  });

  test('Spec Viewer create-own CTA and priority-should tone on demo example', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('create-own-spec')).toBeVisible();

    const shouldTone = await page.evaluate(() => {
      const el = document.querySelector('.s2-priority-should');
      if (!el) return { present: false };
      const color = getComputedStyle(el).color;
      return { present: true, color };
    });
    if (shouldTone.present) {
      expect(shouldTone.color).not.toMatch(/154,\s*91,\s*18/);
      expect(shouldTone.color).not.toMatch(/rgb\(154,\s*91/);
    }
  });
});
