/**
 * Sprint 10 Track 3 — Workspace preview handoff, Quick-Add polish,
 * Share discovery, and 4 new Spec 2.0 gallery examples.
 */
import fs from 'fs';
import path from 'path';
import { test, expect } from '@playwright/test';

const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

const PREVIEW_SPEC = {
  schemaVersion: '2.0',
  title: 'Nova Booking Studio',
  preview: true,
  persisted: false,
  demoMode: true,
  meta: {
    previewNotice: 'Sign in free to save this spec permanently to your account',
    wizardPreview: true
  },
  brief: {
    problem: 'Salons lose bookings in WhatsApp threads',
    targetUsers: 'Clinic and salon owners',
    valueProposition: 'One calendar for staff, clients, and deposits',
    coreGoals: ['Online booking', 'Client CRM', 'Deposit checkout'],
    nonGoals: ['Inventory POS'],
    successMetrics: ['No-show rate under 8%']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Online booking calendar',
      description: 'Clients book available slots',
      priority: 'must',
      state: 'ready',
      acceptanceCriteria: ['Client picks a slot and confirms'],
      screenIds: ['SCR-001'],
      apiIds: [],
      taskIds: ['TASK-001']
    },
    {
      id: 'REQ-002',
      title: 'Client CRM card',
      description: 'Staff see visit history',
      priority: 'must',
      state: 'ready',
      acceptanceCriteria: ['History shows last 5 visits'],
      screenIds: ['SCR-002'],
      apiIds: [],
      taskIds: ['TASK-002']
    }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Booking Calendar',
      purpose: 'Pick a service and time',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-cal',
            type: 'calendar',
            label: 'Week view',
            requirementIds: ['REQ-001']
          }
        ],
        states: {
          default: { banner: null, rows: 2, cta: 'Book' }
        }
      }
    },
    {
      id: 'SCR-002',
      name: 'Client CRM',
      purpose: 'Client history and notes',
      requirementIds: ['REQ-002'],
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-crm',
            type: 'card',
            label: 'Client card',
            requirementIds: ['REQ-002']
          }
        ],
        states: {
          default: { banner: null, rows: 2, cta: 'Save' }
        }
      }
    }
  ],
  tasks: [
    {
      id: 'TASK-001',
      title: 'Build booking calendar',
      status: 'todo',
      requirementIds: ['REQ-001'],
      agentPrompt: 'Implement booking calendar'
    },
    {
      id: 'TASK-002',
      title: 'Build client CRM',
      status: 'todo',
      requirementIds: ['REQ-002'],
      agentPrompt: 'Implement client CRM'
    }
  ],
  architecture: {
    nodes: [
      { id: 'node-web', label: 'Web app', layer: 'client' },
      { id: 'node-api', label: 'API', layer: 'backend' }
    ],
    edges: [{ from: 'node-web', to: 'node-api', protocol: 'HTTPS', label: 'API' }],
    dataModels: [{ name: 'Appointment', fields: ['id', 'clientId', 'startsAt'] }]
  },
  integrations: [],
  apis: [],
  goToMarket: {
    positioning: 'Booking CRM for clinics',
    icp: { title: 'Salon owners' },
    channels: ['Instagram'],
    launchPlan: [
      { phase: 'Pre-Launch', goals: ['Demo'], tactics: ['Record walkthrough'] }
    ]
  }
};

test.describe('Sprint 10 Track 3 — preview handoff & gallery', () => {
  test('wizard preview Open Workspace uses ?preview=wizard with real title (no 401)', async ({
    page
  }) => {
    const workspaceGets = [];
    page.on('request', (req) => {
      if (/\/api\/v2\/workspace\//i.test(req.url())) {
        workspaceGets.push(req.url());
      }
    });

    await page.addInitScript(
      ({ key, spec }) => {
        sessionStorage.setItem(key, JSON.stringify(spec));
        try {
          localStorage.setItem('specifys_spec_v2_tour_done', '1');
        } catch {
          /* ignore */
        }
      },
      { key: WIZARD_PREVIEW_STORAGE_KEY, spec: PREVIEW_SPEC }
    );

    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Nova Booking Studio/i);

    const openWs = page.getByTestId('top-open-workspace');
    await expect(openWs).toHaveAttribute('href', /preview=wizard/);
    await expect(openWs).not.toHaveAttribute('href', /id=wizard-preview/);

    await Promise.all([
      page.waitForURL(/\/pages\/workspace\.html\?preview=wizard/),
      openWs.click()
    ]);

    await expect(page.getByTestId('workspace-root')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('workspace-preview-banner')).toContainText(/Preview mode/i);
    await expect(page.getByTestId('workspace-title')).toContainText(/Nova Booking Studio/i);
    await expect(page.getByTestId('workspace-main')).toContainText(/REQ-001|Online booking/i);
    expect(workspaceGets.filter((u) => /wizard-preview/i.test(u))).toHaveLength(0);
  });

  test('Share Link is visible in preview and opens sign-in modal', async ({ page }) => {
    await page.addInitScript(
      ({ key, spec }) => {
        sessionStorage.setItem(key, JSON.stringify(spec));
        try {
          localStorage.setItem('specifys_spec_v2_tour_done', '1');
        } catch {
          /* ignore */
        }
      },
      { key: WIZARD_PREVIEW_STORAGE_KEY, spec: PREVIEW_SPEC }
    );
    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('subheader-share-link')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('subheader-share-link').click();
    await expect(page.getByTestId('share-preview-modal')).toBeVisible();
    await expect(page.getByTestId('share-preview-sign-in')).toHaveAttribute(
      'href',
      '/pages/auth.html'
    );
  });

  test('Custom Service reveals name input and Add Screen links REQ', async ({ page }) => {
    await page.addInitScript(
      ({ key, spec }) => {
        sessionStorage.setItem(key, JSON.stringify(spec));
        try {
          localStorage.setItem('specifys_spec_v2_tour_done', '1');
        } catch {
          /* ignore */
        }
      },
      { key: WIZARD_PREVIEW_STORAGE_KEY, spec: PREVIEW_SPEC }
    );
    await page.goto('/pages/spec-v2.html?preview=wizard');
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-integration').click();
    await expect(page.getByTestId('add-integration-modal')).toBeVisible();
    await page.getByTestId('integration-preset-custom').click();
    await expect(page.getByTestId('add-integration-custom-name')).toBeVisible();
    await page.getByTestId('add-integration-custom-name').fill('Twilio SMS');
    await page.getByTestId('add-integration-purpose').fill('Send booking reminders by SMS');
    await page.getByTestId('add-integration-submit').click();
    await expect(page.getByTestId('spec-v2-main')).toContainText(/Twilio SMS/i);

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-screen').click();
    await expect(page.getByTestId('add-screen-modal')).toBeVisible();
    await page.getByTestId('add-screen-name').fill('Waitlist Board');
    await page.getByTestId('add-screen-purpose').fill('Manage overflow bookings');
    await page.getByTestId('add-screen-submit').click();
    await expect(page.getByTestId('spec-v2-main')).toContainText(/REQ-\d{3}|Waitlist Board/i);
  });

  test('four new gallery examples load in Spec Viewer and appear on gallery page', async ({
    page
  }) => {
    const ids = ['loyalcart', 'glowdesk', 'mathtrack', 'clientsprint'];
    const titles = {
      loyalcart: /LoyalCart/i,
      glowdesk: /GlowDesk/i,
      mathtrack: /MathTrack/i,
      clientsprint: /ClientSprint/i
    };

    for (const id of ids) {
      await page.goto(`/pages/spec-v2.html?example=${id}`);
      await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
      await expect(page.locator('[data-role="spec-title"]')).toContainText(titles[id]);
      await expect(page.getByTestId('spec-v2-main')).toContainText(/REQ-001|Overview|Goals/i);
    }

    await page.goto('/pages/spec-examples.html');
    for (const id of ids) {
      await expect(page.locator(`[data-example-id="${id}"]`)).toBeVisible();
      await expect(
        page.locator(`[data-example-id="${id}"] a[href*="example=${id}"]`)
      ).toBeVisible();
    }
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
    const wsHtml = fs.readFileSync(path.join(process.cwd(), 'pages/workspace.html'), 'utf8');
    expect(wsHtml).toMatch(/preview=wizard|wizardPreview/);
  });
});
