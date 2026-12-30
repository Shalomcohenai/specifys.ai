import { test, expect } from '@playwright/test';

const LONG_EMAIL = 'verylong.garage.owner.email@example.com';
const WIDTHS = [390, 768, 1440];
const HEADER_FIT_WIDTHS = [320, 390, 768];
const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';
const TOUR_DONE_KEY = 'specifys_spec_v2_tour_done';

async function injectSignedInLongEmail(page) {
  await page.evaluate((email) => {
    const slot = document.querySelector('[data-role="auth-slot"]');
    if (!slot) return;
    const initial = email.trim().charAt(0).toUpperCase() || 'U';
    slot.innerHTML = `
      <span class="s2-auth-badge ws-auth-badge" data-testid="auth-user-badge" title="${email}">
        <span class="s2-auth-avatar" aria-hidden="true">${initial}</span>
        <span class="s2-auth-name">${email}</span>
      </span>
      <button type="button" class="s2-btn s2-btn-ghost ws-btn" data-action="sign-out" data-testid="auth-sign-out">Sign Out</button>
    `;
    const morePanel = document.querySelector('[data-testid="more-menu-panel"]');
    if (morePanel && !morePanel.querySelector('[data-testid="more-auth-sign-out"]')) {
      morePanel.insertAdjacentHTML(
        'beforeend',
        `<button type="button" class="tb-menu__item" role="menuitem" tabindex="-1" data-tb-menu-item data-action="sign-out" data-testid="more-auth-sign-out">
          <span class="tb-menu__text"><span class="tb-menu__title">Sign Out</span></span>
        </button>`
      );
    }
  }, LONG_EMAIL);
}

function visibleHeaderMenus(width) {
  if (width <= 1023) return ['more-menu-toggle'];
  return ['tools-menu-toggle', 'export-menu-toggle'];
}

async function assertMenuItemsHittableAndClickable(page, toggleTestId) {
  const toggle = page.getByTestId(toggleTestId);
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const panelId = toggleTestId.replace(/-toggle$/, '-panel');
  const panel = page.getByTestId(panelId);
  await expect(panel).toBeVisible();
  await page.waitForFunction((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    return Boolean(el && !el.hidden && el.getBoundingClientRect().height > 8);
  }, panelId);

  const items = panel.locator('[data-tb-menu-item]');
  const count = await items.count();
  expect(count).toBeGreaterThan(0);

  for (let i = 0; i < count; i += 1) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(panel).toBeVisible();
    }
    const item = items.nth(i);
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    const box = await item.boundingBox();
    expect(box, `${toggleTestId} item ${i} missing box`).toBeTruthy();
    const hit = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el && el.closest('[data-tb-menu-item]'));
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    );
    expect(hit, `${toggleTestId} item ${i} must be hittable`).toBe(true);

    const tag = await item.evaluate((el) => el.tagName);
    if (tag === 'A') {
      // Anchors navigate away; still prove a click lands on the item.
      await item.evaluate((el) => {
        el.addEventListener('click', (event) => event.preventDefault(), { once: true });
        el.click();
      });
    } else {
      await item.click();
    }
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      document.querySelectorAll('[data-close-drawer], [data-close-modal]').forEach((btn) => {
        if (btn instanceof HTMLElement) btn.click();
      });
    });
    await page.keyboard.press('Escape');
  }
}

async function assertHeaderControlsFit(page) {
  const report = await page.evaluate(() => {
    const header = document.querySelector('.ws-topbar, .s2-topbar');
    if (!header) return { missing: true };
    const controls = [...header.querySelectorAll('a, button, .s2-auth-badge, .ws-auth-badge')].filter(
      (el) => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      }
    );
    const vw = window.innerWidth;
    const boxes = controls.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-testid') || el.className,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom
      };
    });
    const outside = boxes.filter((b) => b.left < -1 || b.right > vw + 1);
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        const hit = !(
          a.right <= b.left + 1 ||
          a.left >= b.right - 1 ||
          a.bottom <= b.top + 1 ||
          a.top >= b.bottom - 1
        );
        if (hit) overlaps.push([a.id, b.id]);
      }
    }
    return { missing: false, outside, overlaps, count: boxes.length };
  });
  expect(report.missing).toBe(false);
  expect(report.count).toBeGreaterThan(0);
  expect(report.outside, JSON.stringify(report.outside)).toEqual([]);
  expect(report.overlaps, JSON.stringify(report.overlaps)).toEqual([]);
}

test.describe('Header menus stay clickable and the Workspace header fits', () => {
  for (const width of WIDTHS) {
    test(`Workspace header menus are hittable at ${width}px`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
      await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
      await page.waitForSelector('[data-testid="workspace-brand"]', { timeout: 20000 });
      for (const toggle of visibleHeaderMenus(width)) {
        await assertMenuItemsHittableAndClickable(page, toggle);
      }
    });

    test(`Spec viewer header menus are hittable at ${width}px`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
      await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
      await page.waitForSelector('[data-testid="spec-v2-app"]', { timeout: 20000 });
      for (const toggle of visibleHeaderMenus(width)) {
        await assertMenuItemsHittableAndClickable(page, toggle);
      }
    });
  }

  for (const width of HEADER_FIT_WIDTHS) {
    test(`signed-in Workspace header fits at ${width}px with a long email`, async ({
      page,
      baseURL
    }) => {
      await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
      await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
      await page.waitForSelector('[data-testid="workspace-brand"]', { timeout: 20000 });
      await page.waitForSelector('[data-testid="auth-sign-in"]', { timeout: 20000 });
      await page.waitForTimeout(800);
      await injectSignedInLongEmail(page);
      await expect(page.getByTestId('auth-user-badge')).toBeVisible();
      await expect(page.getByTestId('auth-sign-in')).toHaveCount(0);
      if (width <= 1023) {
        await expect(page.getByTestId('more-menu-toggle')).toBeVisible();
        await expect(page.getByTestId('tools-menu-toggle')).toBeHidden();
        await expect(page.getByTestId('export-menu-toggle')).toBeHidden();
        await expect(page.locator('.ws-auth-slot [data-action="sign-out"]')).toBeHidden();
        await page.getByTestId('more-menu-toggle').click();
        await expect(page.getByTestId('more-auth-sign-out')).toBeVisible();
        await page.keyboard.press('Escape');
      }
      if (width <= 480) {
        await expect(page.locator('.ws-auth-slot .s2-auth-name')).toBeHidden();
      }
      await assertHeaderControlsFit(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    });
  }
});

test('chosen features that share screen names stay in Core Goals', async ({ page }) => {
  const goals = ['Client list', 'Payments', 'Reminders', 'Staff schedule', 'Deposits', 'Waitlist'];
  const spec = {
    schemaVersion: '2.0',
    id: 'wizard-preview',
    title: 'Easy Cut',
    preview: true,
    persisted: false,
    brief: {
      problem: 'Barbers lose walk-ins',
      targetUsers: 'Barbers',
      valueProposition: 'Book without calling',
      coreGoals: goals
    },
    requirements: [
      { id: 'REQ-001', title: 'Manage Appointments', priority: 'must' },
      { id: 'REQ-002', title: 'Take payments', priority: 'must' }
    ],
    screens: [
      { id: 'SCR-001', name: 'Client list', purpose: 'See clients', requirementIds: ['REQ-001'] },
      { id: 'SCR-002', name: 'Payments', purpose: 'Take deposits', requirementIds: ['REQ-002'] }
    ],
    tasks: [],
    integrations: []
  };
  await page.addInitScript(
    ({ key, value, tourDoneKey }) => {
      sessionStorage.setItem(key, value);
      localStorage.setItem(tourDoneKey, '1');
    },
    {
      key: WIZARD_PREVIEW_STORAGE_KEY,
      value: JSON.stringify(spec),
      tourDoneKey: TOUR_DONE_KEY
    }
  );
  await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
  const core = page.locator('[data-brief-key="coreGoals"]');
  for (const goal of goals) {
    await expect(core).toContainText(goal);
  }
  await expect(core).not.toContainText('Manage Appointments');
  await expect(core).not.toContainText('Take payments');
});

test('protocol-only HTTPS edges read as sends and receives data', async ({ page }) => {
  const spec = {
    schemaVersion: '2.0',
    id: 'wizard-preview',
    title: 'Easy Cut',
    preview: true,
    persisted: false,
    brief: { problem: 'Walk-ins', targetUsers: 'Barbers', valueProposition: 'Book online', coreGoals: ['Booking'] },
    requirements: [{ id: 'REQ-001', title: 'Booking', priority: 'must' }],
    screens: [{ id: 'SCR-001', name: 'Home', purpose: 'Start', requirementIds: ['REQ-001'] }],
    architecture: {
      nodes: [
        { id: 'node-client', label: 'Frontend', type: 'frontend' },
        { id: 'node-api', label: 'Backend', type: 'backend' }
      ],
      edges: [{ from: 'node-client', to: 'node-api', protocol: 'HTTPS' }]
    },
    tasks: [],
    integrations: []
  };
  await page.addInitScript(
    ({ key, value, tourDoneKey }) => {
      sessionStorage.setItem(key, value);
      localStorage.setItem(tourDoneKey, '1');
    },
    {
      key: WIZARD_PREVIEW_STORAGE_KEY,
      value: JSON.stringify(spec),
      tourDoneKey: TOUR_DONE_KEY
    }
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pages/spec-v2.html?preview=wizard', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('spec-v2-app')).toBeVisible({ timeout: 20000 });
  await page.getByRole('tab', { name: /How It Works/i }).click();
  await expect(page.locator('.s2-architecture')).toContainText('sends and receives data');
  await expect(page.locator('.s2-architecture')).not.toContainText(/\bHTTPS\b/);
});
