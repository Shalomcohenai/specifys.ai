/**
 * Spec Viewer chrome must not overlap and must not overflow the page.
 * Widths: 320, 390, 768, 820, 1024, 1280, 1440 — preview, example, and every tab
 * of a generated-style spec (long mockup rows + 5 screens).
 */
import { test, expect } from '@playwright/test';

const WIDTHS = [320, 390, 768, 820, 1024, 1280, 1440];
const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';
const TOUR_DONE_KEY = 'specifys_spec_v2_tour_done';

const TABS = [
  /Overview & Goals/i,
  /App Screens/i,
  /How It Works/i,
  /Build Plan/i,
  /Launch & Marketing/i,
  /Ask AI/i
];

const PREVIEW_SPEC = {
  schemaVersion: '2.0',
  id: 'wizard-preview',
  title: 'Easy Cut',
  preview: true,
  persisted: false,
  nameSuggested: true,
  metadata: { nameSuggested: true },
  meta: { wizardPreview: true, nameSuggested: true },
  overview: { appName: 'Easy Cut' },
  brief: {
    problem: 'Barbers lose walk-ins without online booking',
    targetUsers: 'Neighborhood barbershop owners',
    valueProposition: 'Book a haircut without calling the shop',
    coreGoals: ['Online booking'],
    successMetrics: ['20 bookings in week one']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Online booking',
      description: 'Clients pick a time',
      status: 'draft',
      priority: 'must',
      acceptanceCriteria: ['Shows open slots'],
      screenIds: ['SCR-001'],
      taskIds: ['TASK-001']
    }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Book a haircut',
      plainSummary: 'The client picks a time and confirms.',
      purpose: 'Book an appointment',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [{ id: 'c1', type: 'primary-button', label: 'Confirm booking' }],
        states: { default: { banner: null } }
      }
    }
  ],
  integrations: [],
  tasks: [{ id: 'TASK-001', title: 'Ship booking screen', status: 'todo', requirementIds: ['REQ-001'] }]
};

/** Generated-style visitor spec: empty coreGoals, 5 screens, long status rows. */
const GENERATED_STYLE_SPEC = {
  schemaVersion: '2.0',
  id: 'wizard-preview',
  title: 'Barber Book',
  preview: true,
  persisted: false,
  nameSuggested: true,
  metadata: { nameSuggested: true, source: 'generated' },
  meta: { wizardPreview: true, nameSuggested: true },
  overview: { appName: 'Barber Book' },
  brief: {
    problem: 'Walk-ins are lost without online booking',
    targetUsers: 'Neighborhood barbers',
    valueProposition: 'Book a cut without calling',
    coreGoals: [],
    nonGoals: [
      'No extra features beyond the must-haves in the first release',
      'No second product until the first launch goal is reached',
      'No native mobile app for the first release'
    ],
    successMetrics: ['10 bookings in week one']
  },
  requirements: [
    { id: 'REQ-001', title: 'Online booking', description: 'Pick a time', priority: 'must' },
    { id: 'REQ-002', title: 'Client list', description: 'See clients', priority: 'must' },
    { id: 'REQ-003', title: 'Reminders', description: 'Send reminders', priority: 'must' },
    { id: 'REQ-004', title: 'Staff schedule', description: 'Set hours', priority: 'should' },
    { id: 'REQ-005', title: 'Payments', description: 'Take deposits', priority: 'should' }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Home',
      purpose: 'See today at a glance',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Barber Book' },
          {
            id: 'c2',
            type: 'table',
            label: 'Today',
            sampleRows: [
              ['Haircut with Anna', 'Tue 10:00 · 30 mins', 'Confirmed'],
              ['Beard trim with Leo', 'Tue 11:30 · 20 mins', 'Pending']
            ]
          },
          { id: 'c3', type: 'primary-button', label: 'Cancel' }
        ]
      }
    },
    {
      id: 'SCR-002',
      name: 'Book a haircut',
      purpose: 'Create a booking',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Book a haircut' },
          { id: 'c2', type: 'input', label: 'Name', example: 'Jordan' },
          { id: 'c3', type: 'primary-button', label: 'Confirm booking' }
        ]
      }
    },
    {
      id: 'SCR-003',
      name: 'Client list',
      purpose: 'Browse clients',
      requirementIds: ['REQ-002'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Clients' },
          {
            id: 'c2',
            type: 'table',
            label: 'Clients',
            sampleRows: [
              ['Maya Chen', 'Last visit Tue', 'Active'],
              ['Sam Rivera', 'Last visit Mon', 'New']
            ]
          },
          { id: 'c3', type: 'primary-button', label: 'Add client' }
        ]
      }
    },
    {
      id: 'SCR-004',
      name: 'Reminders',
      purpose: 'Send visit reminders',
      requirementIds: ['REQ-003'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Reminders' },
          { id: 'c2', type: 'primary-button', label: 'Save reminders' }
        ]
      }
    },
    {
      id: 'SCR-005',
      name: 'Staff schedule',
      purpose: 'Set open hours',
      requirementIds: ['REQ-004'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Schedule' },
          { id: 'c2', type: 'primary-button', label: 'Save hours' }
        ]
      }
    }
  ],
  architecture: {
    nodes: [
      { id: 'node-client', label: 'Barber Book App', type: 'frontend' },
      { id: 'node-api', label: 'Barber Book API', type: 'backend' },
      { id: 'node-db', label: 'Primary Database', type: 'database' }
    ],
    edges: [
      { from: 'node-client', to: 'node-api', label: 'HTTPS JSON' },
      { from: 'node-api', to: 'node-db', label: 'Read/Write' }
    ]
  },
  dataModels: [
    {
      id: 'DM-001',
      name: 'Booking',
      fields: [
        { name: 'when', type: 'datetime' },
        { name: 'client', type: 'string' },
        { name: 'status', type: 'string' }
      ]
    }
  ],
  integrations: [],
  tasks: [
    { id: 'TASK-001', title: 'Ship booking screen', status: 'todo', requirementIds: ['REQ-001'] },
    { id: 'TASK-002', title: 'Ship client list', status: 'todo', requirementIds: ['REQ-002'] }
  ],
  goToMarket: {
    positioning: 'Book a cut without calling the shop',
    channels: ['Instagram posts', 'Neighborhood WhatsApp groups', 'Partner barbers'],
    geoSeo: {
      primaryQueries: ['book barber online', 'neighborhood haircut booking'],
      contentPillars: ['Before/after cuts', 'Walk-in vs book']
    },
    launchPlan: [
      {
        phase: 'Pre-Launch',
        goals: ['Finalize positioning'],
        tactics: ['Host a live demo night for first customers']
      },
      {
        phase: 'Launch Day',
        goals: ['Announce launch'],
        tactics: ['Email the waitlist on day one']
      },
      {
        phase: 'First 100 Users',
        goals: ['Onboard early users'],
        tactics: ['Offer a 1:1 onboarding call']
      }
    ],
    source: 'generated'
  },
  gtm: { source: 'generated' }
};

async function seedPreview(page, spec = PREVIEW_SPEC) {
  await page.addInitScript(
    ({ key, value, tourDoneKey }) => {
      try {
        sessionStorage.setItem(key, value);
        localStorage.setItem(tourDoneKey, '1');
      } catch {
        /* ignore */
      }
    },
    {
      key: WIZARD_PREVIEW_STORAGE_KEY,
      value: JSON.stringify(spec),
      tourDoneKey: TOUR_DONE_KEY
    }
  );
}

async function assertChromeNoOverlap(page, label) {
  const report = await page.evaluate(() => {
    const roots = [
      document.querySelector('.s2-topbar'),
      document.querySelector('.s2-subheader'),
      document.querySelector('[data-testid="spec-tabs-shell"]')
    ].filter(Boolean);
    const interactiveSel =
      'a[href], button, input, select, textarea, [role="tab"], [role="button"], [role="menuitem"]';
    const nodes = [];
    const seen = new Set();
    for (const root of roots) {
      for (const el of root.querySelectorAll(interactiveSel)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.closest('[hidden], [aria-hidden="true"]')) continue;
        const panel = el.closest('.tb-menu__panel, .s2-add-menu__panel');
        if (panel && (panel.hidden || getComputedStyle(panel).display === 'none')) continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
          continue;
        }
        if (el.offsetParent === null && style.position !== 'fixed') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        nodes.push({
          text: String(el.getAttribute('data-testid') || el.textContent || el.tagName)
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40),
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom
        });
      }
    }
    const hits = [];
    const slack = 0.5;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const separated =
          a.right <= b.left + slack ||
          a.left >= b.right - slack ||
          a.bottom <= b.top + slack ||
          a.top >= b.bottom - slack;
        if (!separated) hits.push([a.text, b.text]);
      }
    }
    return {
      hits,
      count: nodes.length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    };
  });
  expect(report.count, `${label}: expected header/action/tab controls`).toBeGreaterThan(4);
  expect(report.hits, `${label} overlapping controls: ${JSON.stringify(report.hits)}`).toEqual([]);
  expect(
    report.overflow,
    `${label} horizontal overflow: ${report.scrollWidth} > ${report.innerWidth}`
  ).toBe(false);
}

async function assertNoPageOverflow(page, label) {
  const report = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    report.overflow,
    `${label} horizontal overflow: ${report.scrollWidth} > ${report.innerWidth}`
  ).toBe(false);
}

test('preview and example chrome have no overlap or page overflow from 320 to 1440', async ({
  page
}) => {
  await seedPreview(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('spec-tabs')).toBeVisible();
    await assertChromeNoOverlap(page, `preview@${width}`);

    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('example-switcher')).toBeVisible();
    await expect(page.getByTestId('spec-tabs')).toBeVisible();
    await assertChromeNoOverlap(page, `example@${width}`);
  }
});

test('generated-style preview has no sideways scroll on every tab from 320 to 1440', async ({
  page
}) => {
  await seedPreview(page, GENERATED_STYLE_SPEC);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    if (width <= 390) {
      await expect(page.locator('[data-brief-key="coreGoals"]')).toContainText(
        /Online booking|Client list|Reminders/i
      );
      await expect(page.locator('[data-brief-key="coreGoals"]')).not.toContainText(/Nothing listed yet/i);
    }

    for (const tab of TABS) {
      await page.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(80);
      if (/App Screens/i.test(String(tab))) {
        await expect(page.getByTestId('screen-mockup')).toBeVisible();
        if (width <= 390) {
          await expect(page.getByTestId('mockup-primary-button')).not.toHaveText(/^Cancel$/i);
          const statusWrap = await page.locator('.s2-mockup__status').first().evaluate((el) => {
            const style = getComputedStyle(el);
            return {
              whiteSpace: style.whiteSpace,
              text: el.textContent || ''
            };
          });
          expect(statusWrap.whiteSpace).toBe('nowrap');
          expect(statusWrap.text).toMatch(/Confirmed|Pending|Active|New/i);
        }
      }
      if (/How It Works/i.test(String(tab))) {
        await expect(page.locator('.s2-architecture')).toContainText(/sends and receives data|saves and reads/i);
        await expect(page.locator('.s2-architecture')).not.toContainText(/HTTPS JSON/i);
        await expect(page.getByTestId('architecture-tech-details')).toBeVisible();
        if (width < 768) {
          const stack = page.getByTestId('architecture-phone-stack');
          await expect(stack).toBeVisible();
          const sizes = await stack.evaluate((el) => {
            const nodes = [...el.querySelectorAll('.s2-arch-stack__label, .s2-arch-stack__edge-text')];
            return nodes.map((n) => Number.parseFloat(getComputedStyle(n).fontSize));
          });
          expect(sizes.length).toBeGreaterThan(0);
          expect(sizes.every((px) => px >= 12)).toBe(true);
        }
      }
      if (/Launch & Marketing/i.test(String(tab))) {
        await expect(page.locator('.s2-gtm')).not.toContainText(/Source: generated/i);
      }
      await assertNoPageOverflow(page, `generated ${String(tab)}@${width}`);
      await assertChromeNoOverlap(page, `generated chrome ${String(tab)}@${width}`);
    }
  }
});
