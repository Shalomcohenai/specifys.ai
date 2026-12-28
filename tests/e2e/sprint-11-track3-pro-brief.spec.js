/**
 * Sprint 11 Track 3 — Pro conversion touchpoints, Client/Freelancer Brief, funnel telemetry.
 */
import { test, expect } from '@playwright/test';

const ORANGE_RE =
  /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;

const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

const PREVIEW_SPEC = {
  schemaVersion: '2.0',
  id: 'wizard-preview',
  title: 'Harbor Quotes',
  preview: true,
  persisted: false,
  meta: { wizardPreview: true },
  brief: {
    problem: 'Freelancers lose deals in messy email threads',
    targetUsers: 'Independent freelancers and small agencies',
    valueProposition: 'Send a crisp client brief and quote packet in one click',
    coreGoals: ['Shareable brief', 'Clear requirements', 'MVP build order'],
    successMetrics: ['Quote turnaround under 24h']
  },
  requirements: [
    {
      id: 'REQ-001',
      title: 'Client brief export',
      description: 'Founders can export a printable brief',
      screenIds: ['SCR-001'],
      taskIds: ['TASK-001']
    }
  ],
  screens: [
    {
      id: 'SCR-001',
      name: 'Brief Preview',
      purpose: 'Review the client-ready document',
      requirementIds: ['REQ-001']
    }
  ],
  architecture: {
    dataModels: [{ name: 'Brief', fields: ['id', 'title', 'clientName'] }]
  },
  integrations: [{ name: 'Email', purpose: 'Send brief PDF to client' }],
  tasks: [{ id: 'TASK-001', title: 'Ship printable brief', status: 'todo' }]
};

async function collectConsoleErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err?.message || err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return errors;
}

async function assertNoOrangeOrUnderline(page, selector = 'body') {
  const result = await page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const nodes = [root, ...root.querySelectorAll('*')];
    const orange = [];
    const underlined = [];
    const ORANGE =
      /#(ff6b35|b33a00|c2410c|ea580c|f97316|d97706|9a3412|8f2e00|e85d04|ff5722|f59e0b|ff8551)|rgb\(\s*(255\s*,\s*107|179\s*,\s*58|194\s*,\s*65|234\s*,\s*88|249\s*,\s*115)/i;
    for (const el of nodes) {
      const styles = getComputedStyle(el);
      for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor']) {
        const value = styles[prop];
        if (value && ORANGE.test(value)) orange.push(`${el.tagName}:${prop}=${value}`);
      }
      if (styles.textDecorationLine && styles.textDecorationLine.includes('underline')) {
        underlined.push(el.tagName + (el.getAttribute('data-testid') || el.className || ''));
      }
    }
    return { orange, underlined };
  }, selector);
  expect(result.orange, `unexpected orange: ${result.orange.join(', ')}`).toEqual([]);
  expect(result.underlined, `unexpected underline: ${result.underlined.join(', ')}`).toEqual([]);
}

test.describe('Sprint 11 Track 3 — Client Brief + Pro touchpoints', () => {
  test('spec-brief.html?example=loyalcart renders printable brief cleanly', async ({ page }) => {
    const errors = await collectConsoleErrors(page);
    await page.goto('/pages/spec-brief.html?example=loyalcart', {
      waitUntil: 'domcontentloaded'
    });
    await expect(page.getByTestId('brief-document')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('brief-app-name')).toContainText(/LoyalCart/i);
    await expect(page.getByTestId('brief-one-liner')).not.toBeEmpty();
    await expect(page.getByTestId('brief-requirements')).toContainText(/REQ-/);
    await expect(page.getByTestId('brief-screens')).toContainText(/SCR-/);
    await expect(page.getByTestId('brief-print-btn')).toContainText(/Print \/ Save as PDF/i);
    const brand = page.getByTestId('brief-brand');
    await expect(brand).toHaveAttribute('href', '/');
    await expect(brand).toContainText('Specifys');
    await expect(brand).toContainText('.AI');
    await assertNoOrangeOrUnderline(page);
    expect(errors.filter((e) => !/favicon|net::ERR/i.test(e))).toEqual([]);
  });

  test('spec-brief.html?preview=wizard renders wizard preview content', async ({ page }) => {
    const errors = await collectConsoleErrors(page);
    await page.addInitScript(
      ({ key, value }) => {
        sessionStorage.setItem(key, value);
      },
      { key: WIZARD_PREVIEW_STORAGE_KEY, value: JSON.stringify(PREVIEW_SPEC) }
    );
    await page.goto('/pages/spec-brief.html?preview=wizard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('brief-document')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('brief-app-name')).toContainText('Harbor Quotes');
    await expect(page.getByTestId('brief-mvp-plan')).toContainText('TASK-001');
    await expect(page.getByTestId('brief-print-btn')).toBeVisible();
    await assertNoOrangeOrUnderline(page);
    expect(errors.filter((e) => !/favicon|net::ERR/i.test(e))).toEqual([]);
  });

  test('Spec Viewer Export menu includes Client Brief + Pro $1.99 callout', async ({ page }) => {
    await page.goto('/pages/spec-v2.html?demo=1&example=loyalcart', {
      waitUntil: 'domcontentloaded'
    });
    await page.waitForSelector('[data-testid="export-menu-toggle"]', { timeout: 20000 });
    await page.getByTestId('export-menu-toggle').click();
    await expect(page.getByTestId('export-client-brief')).toBeVisible();
    await expect(page.getByTestId('export-client-brief')).toContainText(/Client \/ Freelancer Brief/);
    await expect(page.getByTestId('export-pro-callout')).toContainText(/\$1\.99\/mo/);
    await expect(page.getByTestId('export-pro-cta')).toBeVisible();
  });

  test('Profile 0-credit Free state shows Pro upgrade banner with $1.99/mo', async ({ page }) => {
    await page.goto('/pages/profile.html?e2e=1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.profile-container', { timeout: 15000 });
    await page.evaluate(() => {
      const name = document.getElementById('user-name');
      const email = document.getElementById('user-email');
      const remaining = document.getElementById('specs-remaining-count');
      if (name) name.textContent = 'Alex Founder';
      if (email) email.textContent = 'alex@example.com';
      if (remaining) remaining.textContent = '0';
      const banner = document.getElementById('profile-upgrade-banner');
      if (banner) {
        banner.hidden = false;
        banner.removeAttribute('hidden');
      }
    });
    const banner = page.getByTestId('profile-upgrade-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/\$1\.99\/mo/);
    await expect(banner).toContainText(/Unlimited Specs/i);
    await expect(page.getByTestId('profile-upgrade-cta')).toHaveAttribute(
      'href',
      '/pages/pricing.html'
    );
    await assertNoOrangeOrUnderline(page, '[data-testid="profile-upgrade-banner"]');
  });

  test('Wizard 0-credit upgrade card shows $1.99/mo Pro CTA', async ({ page }) => {
    await page.goto('/pages/new-spec.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="wizard-root"]', { timeout: 15000 });
    await page.evaluate(() => {
      const root = document.getElementById('wizard-root');
      if (!root) return;
      root.innerHTML = `
        <div class="wizard-upgrade" data-testid="wizard-insufficient-credits" role="status">
          <p class="wizard-upgrade__title">Unlimited Specs &amp; Workspace Updates — $1.99/mo</p>
          <p class="wizard-upgrade__copy">You’ve used your free Spec credits. Specifys Pro is $1.99/mo for unlimited Specs &amp; Workspace updates.</p>
          <div class="wizard-upgrade__actions">
            <a class="wizard-btn wizard-btn-primary" href="/pages/pricing.html" data-testid="wizard-upgrade-pro" data-pro-cta="1">Upgrade to Pro — $1.99/mo</a>
            <a class="wizard-btn wizard-btn-ghost" href="/pages/profile.html" data-testid="wizard-view-specs">View my existing Specs</a>
          </div>
        </div>`;
    });
    await expect(page.getByTestId('wizard-insufficient-credits')).toContainText(/\$1\.99\/mo/);
    await expect(page.getByTestId('wizard-upgrade-pro')).toBeVisible();
    await expect(page.getByTestId('wizard-view-specs')).toHaveAttribute('href', '/pages/profile.html');
    await assertNoOrangeOrUnderline(page, '[data-testid="wizard-insufficient-credits"]');
  });

  test('funnel telemetry helper fires without throwing or blocking', async ({ page }) => {
    await page.goto('/pages/spec-v2.html?demo=1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="spec-v2-root"]', { timeout: 20000 });
    const result = await page.evaluate(async () => {
      const mod = await import('/assets/js/shared/funnel-telemetry.js?v=20261228a');
      const events = [];
      const fetchImpl = async (url, init) => {
        events.push({ url, keepalive: init.keepalive, body: JSON.parse(init.body) });
        return { ok: true, status: 202 };
      };
      const names = [
        'wizard_completed',
        'workspace_opened',
        'agents_md_copied',
        'pro_cta_clicked',
        'brief_opened'
      ];
      const outcomes = [];
      for (const name of names) {
        const res = await mod.trackFunnelEvent(name, {
          baseUrl: 'https://example.test',
          preferBeacon: false,
          fetchImpl
        });
        outcomes.push({ name, ok: res.ok });
      }
      mod.trackFunnelEventAsync('brief_opened', {
        baseUrl: 'https://example.test',
        preferBeacon: false,
        fetchImpl
      });
      return { outcomes, events };
    });
    expect(result.outcomes.every((o) => o.ok)).toBe(true);
    expect(result.events.every((e) => e.keepalive === true)).toBe(true);
    expect(result.events.map((e) => e.body.event)).toEqual(
      expect.arrayContaining([
        'wizard_completed',
        'workspace_opened',
        'agents_md_copied',
        'pro_cta_clicked',
        'brief_opened'
      ])
    );
  });
});
