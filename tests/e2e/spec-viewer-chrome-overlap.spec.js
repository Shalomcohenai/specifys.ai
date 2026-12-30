/**
 * Spec Viewer chrome must not overlap and must not overflow the page.
 * Widths: 320, 390, 768, 820, 1024, 1280, 1440 — preview and example.
 */
import { test, expect } from '@playwright/test';

const WIDTHS = [320, 390, 768, 820, 1024, 1280, 1440];
const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';
const TOUR_DONE_KEY = 'specifys_spec_v2_tour_done';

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

async function seedPreview(page) {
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
      value: JSON.stringify(PREVIEW_SPEC),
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
