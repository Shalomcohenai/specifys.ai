/**
 * Sprint 13 Track B — founder Spec Viewer UX + Brief new-tab preview handoff.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACTS = '/opt/cursor/artifacts';
const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';
const WIZARD_PREVIEW_HANDOFF_KEY = 'specifys_wizard_preview_handoff';

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551|fbbf24|fcd34d|fb923c|fdba74)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115|245\s*,\s*158|251\s*,\s*191)/i;

/** Spotlight pad around the target — keep in sync with TOUR_SPOTLIGHT_PAD. */
const TOUR_SPOTLIGHT_PAD = 8;

/** Mirrors TOUR_STEPS in first-run-tour.js (exact selector; first CSV part wins). */
const TOUR_STEPS_E2E = [
  {
    id: 'title',
    selector: '[data-testid="spec-title-edit"], [data-role="spec-title"]',
    expectedMatched: '[data-testid="spec-title-edit"]'
  },
  { id: 'actions', selector: '[data-testid="viewer-actions"]', expectedMatched: '[data-testid="viewer-actions"]' },
  { id: 'tabs', selector: '.s2-tabs', expectedMatched: '.s2-tabs' },
  {
    id: 'screens-tab',
    selector: '[data-tab="wireframes"]',
    expectedMatched: '[data-tab="wireframes"]'
  },
  {
    id: 'mockup',
    selector: '[data-testid="screen-mockup"]',
    expectedMatched: '[data-testid="screen-mockup"]'
  },
  {
    id: 'reopen',
    selector: '[data-testid="how-this-works"]',
    expectedMatched: '[data-testid="how-this-works"]'
  }
];
const TOUR_STEP_SELECTORS = TOUR_STEPS_E2E.map((s) => s.selector);

const PREVIEW_SPEC = {
  schemaVersion: '2.0',
  id: 'wizard-preview',
  title: 'Easy Cut',
  preview: true,
  persisted: false,
  nameSuggested: true,
  metadata: { nameSuggested: true },
  meta: {
    wizardPreview: true,
    previewNotice: 'Sign in free to save this spec permanently to your account',
    nameSuggested: true
  },
  overview: { appName: 'Easy Cut' },
  brief: {
    problem: 'Easy Cut helps barbers who lose walk-ins without online booking',
    targetUsers: 'Neighborhood barbershop owners',
    valueProposition: 'Book a haircut without calling the shop',
    coreGoals: ['Online booking', 'Client list'],
    successMetrics: ['20 bookings in week one']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Online booking',
      description: 'Clients pick a time and book a cut',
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
      plainSummary: 'The client picks a time and confirms the appointment.',
      purpose: 'Book an appointment',
      requirementIds: ['REQ-001'],
      wireframe: {
        layout: 'stack',
        components: [
          { id: 'c1', type: 'app-bar', label: 'Easy Cut' },
          {
            id: 'c2',
            type: 'table',
            label: 'Open times',
            sampleRows: [
              ['Tue 10:00', 'Jordan', 'Open'],
              ['Tue 11:30', 'Alex', 'Booked']
            ]
          },
          { id: 'c3', type: 'primary-button', label: 'Confirm booking' }
        ],
        states: {
          default: { banner: null },
          loading: { banner: 'Loading times…' },
          empty: { banner: 'Nothing here yet' },
          error: { banner: 'Something went wrong', cta: 'Retry' }
        }
      }
    },
    {
      id: 'SCR-002',
      name: 'Client list',
      purpose: 'See upcoming clients',
      requirementIds: ['REQ-001'],
      wireframe: {
        components: [{ id: 'd1', type: 'list', label: 'Today’s clients' }],
        states: { default: { banner: null } }
      }
    }
  ],
  integrations: [{ id: 'INT-001', name: 'WhatsApp', purpose: 'Send reminders' }],
  tasks: [
    {
      id: 'TASK-001',
      title: 'Ship booking screen',
      description: 'Build the Easy Cut booking screen',
      status: 'todo',
      requirementIds: ['REQ-001']
    }
  ],
  apis: [],
  architecture: { nodes: [], edges: [], dataModels: [] },
  goToMarket: {
    positioning: 'Booking for neighborhood barbers',
    channels: ['WhatsApp'],
    launchPlan: []
  }
};

/**
 * Seed wizard preview once per page-context. Uses a marker so reloads keep
 * in-session edits (rename / Quick-Add) instead of clobbering sessionStorage.
 * @param {import('@playwright/test').Page} page
 * @param {object} [spec]
 * @param {{ autoCompleteTour?: boolean, force?: boolean }} [opts]
 */
async function seedPreview(page, spec = PREVIEW_SPEC, opts = {}) {
  const autoCompleteTour = opts.autoCompleteTour !== false;
  const force = Boolean(opts.force);
  await page.addInitScript(
    ({ key, value, tourDoneKey, autoCompleteTour: completeTour, force: forceSeed }) => {
      try {
        localStorage.removeItem('specifys_wizard_preview_handoff');
      } catch {
        /* ignore */
      }
      const marker = `${key}__e2e_seeded`;
      if (forceSeed || !sessionStorage.getItem(marker)) {
        sessionStorage.setItem(key, value);
        sessionStorage.setItem(marker, '1');
      }
      if (completeTour) {
        try {
          localStorage.setItem(tourDoneKey, '1');
        } catch {
          /* ignore */
        }
      }
    },
    {
      key: WIZARD_PREVIEW_STORAGE_KEY,
      value: JSON.stringify(spec),
      tourDoneKey: 'specifys_spec_v2_tour_done',
      autoCompleteTour,
      force
    }
  );
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} selector
 */
/**
 * Wait until tour placement has settled for this step, then assert the painted
 * spotlight tightly fits the exact target (no page-sized fallback).
 * @param {import('@playwright/test').Page} page
 * @param {string} selector
 * @param {{ stepId?: string, stepIndex?: number, expectedMatched?: string }} [opts]
 */
async function assertTourStepLayout(page, selector, opts = {}) {
  const expectedMatched = opts.expectedMatched || String(selector).split(',')[0].trim();
  await page.waitForFunction(
    ({ sel, stepId, stepIndex, expectedMatched: matched, spotlightPad }) => {
      const tour = document.querySelector('[data-testid="first-run-tour"]');
      if (!tour || tour.getAttribute('data-tour-settled') !== '1') return false;
      if (stepId && tour.getAttribute('data-tour-step') !== stepId) return false;
      if (stepIndex && tour.getAttribute('data-tour-step-index') !== String(stepIndex)) {
        return false;
      }

      const used =
        tour.getAttribute('data-tour-matched-selector') ||
        document
          .querySelector('[data-testid="tour-spotlight"], .s2-tour__spotlight')
          ?.getAttribute('data-tour-matched-selector');
      if (!used || used !== matched) return false;

      // Exact selector only — never allow a page-main fallback for mockup.
      if (String(sel).includes('screen-mockup') && /spec-v2-main/.test(used)) return false;

      let target = null;
      try {
        target = document.querySelector(matched);
      } catch {
        return false;
      }
      const spotlight = document.querySelector(
        '[data-testid="tour-spotlight"], .s2-tour__spotlight'
      );
      const card = document.querySelector('.s2-tour__card');
      if (!target || !spotlight || !card) return false;
      if (stepId && spotlight.getAttribute('data-tour-target') !== stepId) return false;

      const tol = 6;
      const sizeTol = 10;
      const t = target.getBoundingClientRect();
      const s = spotlight.getBoundingClientRect();
      const c = card.getBoundingClientRect();

      const partial = Boolean(stepId === 'mockup' && t.bottom > window.innerHeight + tol);
      const focusBottom = partial ? Math.min(t.bottom, s.bottom) : t.bottom;

      // Whole target must be in the viewport, unless a tall mockup only shows its top.
      const targetVisible =
        t.width > 2 &&
        t.height > 2 &&
        t.top >= -tol &&
        t.left >= -tol &&
        t.right <= window.innerWidth + tol &&
        (partial ? t.top < window.innerHeight - 40 && s.bottom <= window.innerHeight + tol : t.bottom <= window.innerHeight + tol);
      if (!targetVisible) return false;

      const contains =
        s.left <= t.left + tol &&
        s.top <= t.top + tol &&
        s.right >= t.right - tol &&
        s.bottom >= focusBottom - tol;
      if (!contains) return false;
      if (partial && s.height >= t.height - 8) return false;

      // Highlight must not be much larger than the focused part + pad.
      const maxW = t.width + spotlightPad * 2 + sizeTol;
      const maxH = (partial ? s.height : t.height) + spotlightPad * 2 + sizeTol;
      if (s.width > maxW || s.height > maxH) return false;

      const pad = 4;
      const cardInViewport =
        c.left >= pad &&
        c.top >= pad &&
        c.right <= window.innerWidth - pad &&
        c.bottom <= window.innerHeight - pad;
      if (!cardInViewport) return false;

      const ix = Math.max(0, Math.min(c.right, t.right) - Math.max(c.left, t.left));
      const iy = Math.max(0, Math.min(c.bottom, focusBottom) - Math.max(c.top, t.top));
      const intersection = ix * iy;
      const noOverlap = intersection <= 1;
      return noOverlap;
    },
    {
      sel: selector,
      stepId: opts.stepId || null,
      stepIndex: opts.stepIndex || null,
      expectedMatched,
      spotlightPad: TOUR_SPOTLIGHT_PAD
    },
    { timeout: 15000 }
  );
}

async function assertNoOrangeOrUnderline(page, selector = 'body') {
  const result = await page.evaluate(
    ({ sel, orangeReSource }) => {
      const ORANGE = new RegExp(orangeReSource, 'i');
      const root = document.querySelector(sel) || document.body;
      const nodes = [root, ...root.querySelectorAll('*')];
      const orange = [];
      const underlined = [];
      for (const el of nodes) {
        const styles = getComputedStyle(el);
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor']) {
          const value = styles[prop];
          if (value && ORANGE.test(value)) orange.push(`${el.tagName}:${prop}=${value}`);
        }
        if (styles.textDecorationLine && styles.textDecorationLine.includes('underline')) {
          underlined.push(
            el.tagName + (el.getAttribute('data-testid') || el.className || '')
          );
        }
      }
      return { orange, underlined };
    },
    { sel: selector, orangeReSource: ORANGE_RE.source }
  );
  expect(result.orange, `unexpected orange: ${result.orange.join(', ')}`).toEqual([]);
  expect(result.underlined, `unexpected underline: ${result.underlined.join(', ')}`).toEqual(
    []
  );
}

test.describe('Sprint 13 Track B — founder UX', () => {
  test('wizard: app name optional + language hint', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/new-spec.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('wizard-root')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('wizard-app-name-optional')).toContainText(/Optional/i);
    await expect(page.getByTestId('wizard-app-name-hint')).toContainText(/suggest/i);
    await expect(page.getByTestId('wizard-language-hint')).toContainText(/any language/i);
    await expect(page.locator('[data-step-indicator="1"]')).toHaveClass(/is-active/);
    await expect(page.locator('[data-step-indicator="2"]')).not.toHaveClass(/is-active/);
    // Retake optional-name shots on step 1 (not after advancing).
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-wizard-optional-name-1440.png'),
      fullPage: false
    });

    await page.getByTestId('wizard-idea-summary').fill(
      'Help neighborhood barbers take bookings online without a complicated website'
    );
    await page.getByTestId('wizard-next-1').click();
    await expect(page.getByTestId('wizard-step-2')).toBeVisible();
    await page.getByTestId('wizard-next-2').click();
    await expect(page.getByTestId('wizard-step-3')).toBeVisible();
    await expect(page.getByTestId('wizard-launch-goal')).toHaveValue('');
    await expect(page.getByTestId('wizard-launch-goal')).toHaveAttribute(
      'placeholder',
      /Get first 10 paying users in 30 days/
    );
    await page.getByTestId('wizard-back-3').click();
    await expect(page.getByTestId('wizard-step-2')).toBeVisible();
    await expect(page.locator('[data-step-indicator="1"]')).toHaveClass(/is-done/);
    await expect(page.locator('[data-step-indicator="1"]')).not.toHaveClass(/is-active/);
    await expect(page.locator('[data-step-indicator="2"]')).toHaveClass(/is-active/);
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-wizard-step2-progress-1440.png'),
      fullPage: false
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pages/new-spec.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('wizard-app-name-optional')).toBeVisible();
    await expect(page.locator('[data-step-indicator="1"]')).toHaveClass(/is-active/);
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-wizard-optional-name-390.png'),
      fullPage: false
    });
    await assertNoOrangeOrUnderline(page, '[data-testid="wizard-shell"]');
  });

  test('preview action row, App Screens mockups, codes secondary, no type names', async ({
    page
  }) => {
    await seedPreview(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await expect(page.getByTestId('viewer-actions')).toBeVisible();
    await expect(page.getByTestId('add-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('subheader-share-link')).toContainText(/^Share$/);
    await expect(page.getByTestId('how-this-works')).toBeVisible();
    await expect(page.getByTestId('create-own-spec')).toHaveCount(0);
    await expect(page.getByTestId('quick-add-bar')).toHaveCount(0);
    await expect(page.getByTestId('bar-ask-ai')).toHaveCount(0);

    await expect(page.getByTestId('name-suggested-chip')).toHaveCount(0);
    await expect(page.getByTestId('start-rename')).toBeVisible();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Easy Cut');
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    await expect(page.getByTestId('spec-v2-home-link')).toHaveCount(0);
    await expect(page.getByTestId('auth-sign-in')).toContainText(/Sign in to save/i);
    await expect(page.getByTestId('auth-sign-in')).toHaveCount(1);
    await expect(page.locator('.s2-page-title')).toHaveCount(0);
    // LINKED TO: name + code, no empty outer pill from nested buttons.
    await expect(page.getByTestId('jump-screen-SCR-001')).toContainText(/Book a haircut/i);
    await expect(page.getByTestId('jump-screen-SCR-001')).toContainText(/SCR-001/);
    await expect(page.getByTestId('jump-task-TASK-001')).toContainText(/Ship booking/i);
    await expect(page.locator('.s2-jump-link button')).toHaveCount(0);
    await expect(page.getByTestId('brief-add-nonGoals')).toBeVisible();
    await expect(page.locator('.s2-brief-empty-hint')).toContainText(/Nothing listed yet/i);

    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('screen-mockup')).toBeVisible();
    await expect(page.getByTestId('screen-plain-summary')).toContainText(/picks a time/i);
    await expect(page.getByTestId('spec-v2-main')).toContainText('Book a haircut');
    await expect(page.getByTestId('spec-v2-main')).toContainText('Open times');
    await expect(page.getByTestId('spec-v2-main')).toContainText('Confirm booking');

    const visibleText = await page.locator('[data-testid="spec-v2-main"]').innerText();
    expect(visibleText).not.toMatch(/\bapp-bar\b/i);
    expect(visibleText).not.toMatch(/\btable\b/i);
    expect(visibleText).not.toMatch(/\bprimary-button\b/i);

    await expect(page.getByTestId('screen-advanced')).toBeVisible();
    await page.getByTestId('screen-advanced').locator('summary').click();
    await expect(page.getByTestId('regenerate-wireframe')).toContainText(/Redesign this screen/i);
    await expect(page.getByTestId('wireframe-state-default')).toContainText(/Normal/i);
    await expect(page.getByTestId('wireframe-state-empty')).toContainText(/Nothing here yet/i);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-app-screens-1440.png'),
      fullPage: false
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-app-screens-390.png'),
      fullPage: false
    });
    await assertNoOrangeOrUnderline(page, '[data-testid="spec-v2-app"]');
  });

  test('Add menu keyboard + shared mode hides edits; example shows Create Your Own', async ({
    page
  }) => {
    await seedPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('add-menu-toggle')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('add-menu-toggle').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('add-menu-panel')).toBeVisible();
    await expect(page.getByTestId('add-menu-screen')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('add-menu-panel')).toBeHidden();

    await page.goto('/pages/spec-v2.html?demo=1&example=saas-crm', {
      waitUntil: 'domcontentloaded'
    });
    await expect(page.getByTestId('viewer-actions')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('create-own-spec')).toBeVisible();
    await expect(page.getByTestId('add-menu')).toHaveCount(0);
    await expect(page.getByTestId('how-this-works')).toBeVisible();

    await page.route('**/api/v2/spec/shared/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          specV2: { ...PREVIEW_SPEC, title: 'Shared Easy Cut', preview: false },
          shareToken: 'tok-demo'
        })
      });
    });
    await page.goto('/pages/spec-v2.html?share=tok-demo', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('viewer-actions')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('create-own-spec')).toBeVisible();
    await expect(page.getByTestId('add-menu')).toHaveCount(0);
    await expect(page.getByTestId('subheader-share-link')).toHaveCount(0);
  });

  test('preview rename survives refresh', async ({ page }) => {
    await seedPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-title-edit')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('start-rename').click();
    await page.getByTestId('rename-input').fill('Neighborhood Book');
    await page.getByTestId('commit-rename').click();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Neighborhood Book');
    await expect(page.getByTestId('spec-v2-main')).toContainText('Neighborhood Book helps barbers');
    await expect(page.getByTestId('spec-v2-main')).not.toContainText('Easy Cut helps barbers');
    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('screen-mockup')).toContainText('Neighborhood Book');
    await expect(page.getByTestId('screen-mockup')).not.toContainText('Easy Cut');
    await page.getByRole('tab', { name: /Build Plan/i }).click();
    await expect(page.getByTestId('spec-v2-main')).toContainText('Build the Neighborhood Book booking screen');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-title-edit')).toContainText('Neighborhood Book', {
      timeout: 20000
    });
  });

  test('common-word preview rename leaves ordinary copy alone', async ({ page }) => {
    const bookSpec = {
      ...PREVIEW_SPEC,
      title: 'Book',
      overview: { appName: 'Book', oneLiner: 'Book helps shops take appointments' },
      brief: {
        ...PREVIEW_SPEC.brief,
        problem: 'Book an appointment without calling the shop',
        valueProposition: 'Clients use Book today'
      },
      screens: PREVIEW_SPEC.screens.map((screen, index) =>
        index === 0
          ? {
              ...screen,
              wireframe: {
                ...screen.wireframe,
                components: screen.wireframe.components.map((component) =>
                  component.id === 'c1' ? { ...component, label: 'Book' } : component
                )
              }
            }
          : screen
      ),
      tasks: [
        {
          ...PREVIEW_SPEC.tasks[0],
          title: 'Ship booking screen',
          description: 'try Book today'
        }
      ]
    };
    await seedPreview(page, bookSpec, { force: true });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-title-edit')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('start-rename').click();
    await page.getByTestId('rename-input').fill('Rosterly');
    await page.getByTestId('commit-rename').click();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Rosterly');
    await expect(page.getByTestId('spec-v2-main')).toContainText('Book an appointment without calling');
    await expect(page.getByTestId('spec-v2-main')).toContainText('Clients use Rosterly today');
    await expect(page.getByTestId('spec-v2-main')).not.toContainText('Rosterly an appointment');
    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('screen-mockup')).toContainText('Rosterly');
    await page.getByRole('tab', { name: /Build Plan/i }).click();
    await expect(page.getByTestId('spec-v2-main')).toContainText('try Rosterly today');
  });

  test('tour spotlight and card placement for all steps at 1440 and 390', async ({ page }) => {
    const viewports = [
      { width: 1440, height: 900 },
      { width: 390, height: 844 }
    ];
    const motionModes = /** @type {const} */ (['no-preference', 'reduce']);

    for (const vp of viewports) {
      for (const motion of motionModes) {
        await page.setViewportSize(vp);
        await page.emulateMedia({ reducedMotion: motion });
        await seedPreview(page, PREVIEW_SPEC, { autoCompleteTour: false, force: true });
        await page.addInitScript(() => {
          try {
            localStorage.removeItem('specifys_spec_v2_tour_done');
          } catch {
            /* ignore */
          }
        });
        await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
        await expect(page.getByTestId('first-run-tour')).toBeVisible({ timeout: 20000 });
        await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

        for (let step = 0; step < TOUR_STEPS_E2E.length; step += 1) {
          const meta = TOUR_STEPS_E2E[step];
          await expect(page.getByTestId('tour-progress')).toContainText(
            `Step ${step + 1} of ${TOUR_STEPS_E2E.length}`
          );
          if (meta.id === 'mockup') {
            await expect(page.getByTestId('tour-body')).toContainText(
              /how the screen could look/i
            );
            await expect(page.getByTestId('screen-mockup')).toBeVisible();
          }
          await assertTourStepLayout(page, meta.selector, {
            stepId: meta.id,
            stepIndex: step + 1,
            expectedMatched: meta.expectedMatched
          });
          // Canonical screenshots once per viewport (motion = no-preference).
          if (motion === 'no-preference') {
            await page.screenshot({
              path: path.join(
                ARTIFACTS,
                `sprint13-tour-step${step + 1}-${meta.id}-${vp.width}.png`
              ),
              fullPage: false
            });
          }
          if (step < TOUR_STEPS_E2E.length - 1) {
            await page.getByTestId('tour-next').click();
          }
        }

        // Finish restores the entry tab (overview) — not App Screens left open by step 5.
        await page.getByTestId('tour-next').click(); // Finish on last step
        await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
        await expect(page.locator('.s2-tab.is-active[data-tab="overview"]')).toBeVisible();
      }
    }
  });

  test('tour skip, reopen from How this works, no auto-repeat', async ({ page }) => {
    // Seed preview without auto-completing the tour; clear only once before first load.
    await page.addInitScript(
      ({ key, value, tourDoneKey }) => {
        const marker = `${key}__e2e_seeded`;
        if (!sessionStorage.getItem(marker)) {
          sessionStorage.setItem(key, value);
          sessionStorage.setItem(marker, '1');
        }
        if (!sessionStorage.getItem(`${tourDoneKey}__e2e_cleared`)) {
          try {
            localStorage.removeItem(tourDoneKey);
          } catch {
            /* ignore */
          }
          sessionStorage.setItem(`${tourDoneKey}__e2e_cleared`, '1');
        }
      },
      {
        key: WIZARD_PREVIEW_STORAGE_KEY,
        value: JSON.stringify(PREVIEW_SPEC),
        tourDoneKey: 'specifys_spec_v2_tour_done'
      }
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('first-run-tour')).toBeVisible({ timeout: 20000 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-tour-390.png'),
      fullPage: false
    });
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(600);
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);

    await page.getByTestId('how-this-works').click();
    await expect(page.getByTestId('first-run-tour')).toBeVisible();
    await page.getByTestId('tour-next').click();
    await expect(page.getByTestId('tour-progress')).toContainText(/Step 2/i);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-tour-1440.png'),
      fullPage: false
    });
  });

  test('Export Brief opens new tab with on-screen preview (noopener handoff) and refresh works', async ({
    page,
    context
  }) => {
    await seedPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    // Mutate in-session Spec before opening Brief.
    await page.getByTestId('start-rename').click();
    await page.getByTestId('rename-input').fill('Fade Forward');
    await page.getByTestId('commit-rename').click();
    await expect(page.getByTestId('spec-title-edit')).toContainText('Fade Forward');

    await page.getByTestId('add-menu-toggle').click();
    await page.getByTestId('add-menu-feature').click();
    await expect(page.getByTestId('add-feature-modal')).toBeVisible();
    await page.getByTestId('add-feature-title').fill('Loyalty punch card');
    await page.getByTestId('add-feature-submit').click();
    await expect(page.getByTestId('spec-v2-toast')).toContainText(/Added/i);

    await page.getByTestId('export-menu-toggle').click();
    const briefLink = page.getByTestId('export-client-brief');
    await expect(briefLink).toBeVisible();
    await expect(briefLink).toHaveAttribute('target', '_blank');
    await expect(briefLink).toHaveAttribute('rel', /noopener/);
    await expect(briefLink).toHaveAttribute('href', /preview=wizard/);

    const [briefPage] = await Promise.all([
      context.waitForEvent('page'),
      briefLink.click()
    ]);
    await briefPage.waitForLoadState('domcontentloaded');
    await expect(briefPage.getByTestId('brief-document')).toBeVisible({ timeout: 20000 });
    await expect(briefPage.getByTestId('brief-app-name')).toContainText('Fade Forward');
    await expect(briefPage.getByTestId('brief-requirements')).toContainText(/Loyalty punch card/i);

    // Handoff removed after read; refresh still works via the new tab's sessionStorage.
    const handoffGone = await briefPage.evaluate((key) => localStorage.getItem(key), WIZARD_PREVIEW_HANDOFF_KEY);
    expect(handoffGone).toBeNull();

    await briefPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(briefPage.getByTestId('brief-document')).toBeVisible({ timeout: 20000 });
    await expect(briefPage.getByTestId('brief-app-name')).toContainText('Fade Forward');
    await expect(briefPage.getByTestId('brief-requirements')).toContainText(/Loyalty punch card/i);
    await briefPage.close();
  });

  test('decluttered chrome: heights, one sign-in, collapsed feedback, mobile tabs scroll', async ({
    page
  }) => {
    await seedPreview(page);
    await page.addInitScript(() => {
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('specifys_feedback_shown:'))
          .forEach((k) => localStorage.removeItem(k));
      } catch {
        /* ignore */
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });

    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    await expect(page.getByTestId('spec-v2-home-link')).toHaveCount(0);
    await expect(page.locator('.s2-page-title')).toHaveCount(0);
    await expect(page.getByTestId('auth-sign-in')).toHaveCount(1);
    await expect(page.getByTestId('auth-sign-in')).toContainText(/Sign in to save/i);

    const desktopMetrics = await page.evaluate(() => {
      const topbar = document.querySelector('.s2-topbar');
      const main = document.querySelector('[data-testid="spec-v2-main"]');
      const card =
        main?.querySelector('.s2-brief-card, .s2-card, [data-testid="brief-problem"], section, article') ||
        main?.firstElementChild;
      const tb = topbar?.getBoundingClientRect();
      const c = card?.getBoundingClientRect();
      return {
        topbarHeight: tb ? Math.round(tb.height) : null,
        contentTop: c ? Math.round(c.top) : null
      };
    });
    expect(desktopMetrics.topbarHeight).toBeLessThanOrEqual(72);
    expect(desktopMetrics.contentTop).toBeLessThanOrEqual(260);
    expect(desktopMetrics.contentTop).toBeGreaterThan(80);

    await expect(page.getByTestId('spec-feedback-open')).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('spec-feedback-open')).toBeVisible();
    await expect(page.getByTestId('spec-feedback-panel')).toBeHidden();
    const feedbackTop = await page.getByTestId('spec-feedback-open').evaluate((el) => {
      return el.getBoundingClientRect().top;
    });
    expect(feedbackTop).toBeGreaterThan(400);
    await page.getByTestId('spec-feedback-open').click();
    await expect(page.getByTestId('spec-feedback-panel')).toBeVisible();
    await expect(page.getByTestId('spec-feedback-panel')).toContainText(/What's missing here for you/i);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-declutter-preview-after-1440.png'),
      fullPage: false
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await expect(page.getByTestId('more-menu-toggle')).toBeVisible();
    await expect(page.getByTestId('tools-menu-toggle')).toBeHidden();
    await expect(page.getByTestId('export-menu-toggle')).toBeHidden();
    const workspaceBox = await page.getByTestId('top-open-workspace').boundingBox();
    expect(workspaceBox).toBeTruthy();
    expect(workspaceBox.x + workspaceBox.width).toBeLessThanOrEqual(390 + 1);
    const mobileMetrics = await page.evaluate(() => {
      window.scrollTo(0, 0);
      const topbar = document.querySelector('.s2-topbar');
      const tabs = document.querySelector('[data-testid="spec-tabs"]');
      const tb = topbar?.getBoundingClientRect();
      const t = tabs?.getBoundingClientRect();
      const styles = tabs ? getComputedStyle(tabs) : null;
      const tabButtons = tabs ? Array.from(tabs.querySelectorAll('.s2-tab')) : [];
      // Keep tabs in view so tops are not negative after prior desktop scroll.
      tabs?.scrollIntoView?.({ block: 'nearest' });
      const t2 = tabs?.getBoundingClientRect();
      let maxBottom = -Infinity;
      let minTop = Infinity;
      for (const btn of tabButtons) {
        const r = btn.getBoundingClientRect();
        maxBottom = Math.max(maxBottom, r.bottom);
        minTop = Math.min(minTop, r.top);
      }
      return {
        topbarHeight: tb ? Math.round(tb.height) : null,
        tabsTop: t2 ? Math.round(t2.top) : t ? Math.round(t.top) : null,
        tabsWrap: styles?.flexWrap || null,
        tabsOverflowX: styles?.overflowX || null,
        tabRowHeight:
          Number.isFinite(minTop) && Number.isFinite(maxBottom)
            ? Math.round(maxBottom - minTop)
            : null
      };
    });
    expect(mobileMetrics.topbarHeight).toBeLessThanOrEqual(140);
    expect(mobileMetrics.tabsTop).toBeLessThanOrEqual(220);
    expect(mobileMetrics.tabsWrap).toBe('nowrap');
    expect(['auto', 'scroll', 'overlay']).toContain(mobileMetrics.tabsOverflowX);
    expect(mobileMetrics.tabRowHeight).toBeLessThanOrEqual(56);

    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-declutter-preview-after-390.png'),
      fullPage: false
    });
  });

  test('header Sign in to save returns to the same preview URL', async ({ page }) => {
    await seedPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('auth-sign-in')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('auth-sign-in')).toContainText(/Sign in to save/i);
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    await expect(page.locator('[data-action="sign-in"]')).toHaveCount(1);

    await page.getByTestId('auth-sign-in').click();
    await expect(page).toHaveURL(/\/pages\/auth\.html/);
    const url = new URL(page.url());
    const ret = url.searchParams.get('return') || '';
    expect(decodeURIComponent(ret)).toMatch(/\/pages\/spec-v2\.html\?preview=wizard/);
  });

  test('example and demo use Sign In label; feedback stays collapsed at bottom', async ({
    page
  }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('specifys_spec_v2_tour_done', '1');
        Object.keys(localStorage)
          .filter((k) => k.startsWith('specifys_feedback_shown:'))
          .forEach((k) => localStorage.removeItem(k));
      } catch {
        /* ignore */
      }
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pages/spec-v2.html?demo=1&example=saas-crm', {
      waitUntil: 'domcontentloaded'
    });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('auth-sign-in')).toContainText(/^Sign In$/);
    await expect(page.getByTestId('auth-sign-in')).toHaveCount(1);
    await expect(page.getByTestId('preview-banner')).toHaveCount(0);
    await expect(page.getByTestId('spec-source')).toContainText(/Demo/i);
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-declutter-example-after-1440.png'),
      fullPage: false
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(ARTIFACTS, 'sprint13-declutter-example-after-390.png'),
      fullPage: false
    });
  });

  test('older specs without plainSummary fall back to purpose; zero orange/underline on viewer+wizard', async ({
    page
  }) => {
    const older = {
      ...PREVIEW_SPEC,
      screens: [
        {
          id: 'SCR-001',
          name: 'Home',
          purpose: 'See today’s overview',
          wireframe: {
            components: [{ id: 'x', type: 'card', label: 'Today' }],
            states: { default: {} }
          }
        }
      ]
    };
    delete older.screens[0].plainSummary;
    await seedPreview(page, older);
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: /App Screens/i }).click();
    await expect(page.getByTestId('screen-plain-summary')).toContainText(/today’s overview/i);
    await assertNoOrangeOrUnderline(page, '[data-testid="spec-v2-app"]');
  });

  test('example header hides the name under 700px; visitor names keep 12 characters', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('example-switcher')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('example-switcher')).toContainText(/Pipeflow/i);
    await expect(page.locator('.s2-app[data-view-mode="example"] .s2-title-slot')).toBeHidden();

    await page.setViewportSize({ width: 700, height: 844 });
    await expect(page.locator('[data-role="spec-title"]')).toBeVisible();
    await expect(page.locator('[data-role="spec-title"]')).toContainText(/Pipeflow/i);

    const longName = 'Neighborhood Booking Studio';
    await seedPreview(page, {
      ...PREVIEW_SPEC,
      title: longName,
      overview: { appName: longName }
    });
    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-title-edit')).toBeVisible({ timeout: 20000 });
    const visibleChars = await page.locator('.s2-title-edit__name').evaluate((el) => {
      const text = String(el.textContent || '');
      const style = getComputedStyle(el);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      if (el.scrollWidth <= el.clientWidth + 1) return text.length;
      const room = el.clientWidth - ctx.measureText('…').width;
      let lo = 0;
      let hi = text.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(text.slice(0, mid)).width <= room + 0.5) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    });
    expect(visibleChars).toBeGreaterThanOrEqual(12);
  });

  test('Pipeline Board linked goal prefers the matching title', async ({ page }) => {
    await page.goto('/pages/spec-v2.html?demo=1&id=saas-crm', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
    await page.getByRole('tab', { name: /App Screens/i }).click();
    await page.getByTestId('wireframe-screen-SCR-002').click();
    await expect(page.locator('.s2-wf-inspector')).toContainText(/Deal pipeline board/i);
    await expect(page.locator('.s2-wf-inspector')).not.toContainText(/Workspace & team onboarding/i);
  });
});
