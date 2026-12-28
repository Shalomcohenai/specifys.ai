/**
 * Sprint 11 Track 3 — Pro conversion touchpoints, Client/Freelancer Brief, funnel telemetry.
 */
import http from 'node:http';
import { test, expect } from '@playwright/test';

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

function collectConsoleErrors(page) {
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

const USER = { uid: 'e2e-free', email: 'free@example.com', displayName: 'Free Founder' };

/**
 * A real cross-origin backend with the production CORS shape. Requests are observed on the
 * server, because interception can miss beacons sent while a page unloads.
 */
async function startBackend(routes = {}) {
  const events = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
      if (req.method === 'OPTIONS') return res.writeHead(204).end();
      const { pathname } = new URL(req.url, 'http://backend');
      let reply = { status: 200, body: {} };
      if (pathname === '/api/v2/telemetry/funnel') {
        events.push({ ...JSON.parse(raw), authorization: req.headers.authorization || null });
        reply = { status: 202, body: { ok: true } };
      } else if (routes[pathname]) {
        reply = routes[pathname](req);
      }
      res.writeHead(reply.status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    events,
    names: () => events.map((e) => e.event),
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    })
  };
}

/**
 * Point every page in the context at the local backend. config.js assigns
 * window.API_CONFIG, so pin it with an accessor. Rewriting config.js through
 * context.route() is not an option: interception aborts requests during unload.
 */
async function useBackend(context, backend) {
  await context.addInitScript((baseUrl) => {
    Object.defineProperty(window, 'API_CONFIG', { get: () => ({ baseUrl }), set() {} });
  }, backend.url);
}

/**
 * Install a Firebase compat session.
 * `restoreMs` delays session restore; `tokenMs` delays each ID token.
 */
async function signIn(context, { user = USER, restoreMs = 0, tokenMs = 0 } = {}) {
  await context.addInitScript(
    ({ profile, restore, tokenDelay }) => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const signedIn = profile && {
        ...profile,
        getIdToken: async () => {
          await wait(tokenDelay);
          return 'e2e-token';
        }
      };
      const auth = {
        currentUser: restore ? null : signedIn,
        onAuthStateChanged(cb) {
          setTimeout(() => {
            auth.currentUser = signedIn;
            cb(signedIn);
          }, restore);
          return () => {};
        }
      };
      window.auth = auth;
      window.firebase = { apps: [{}], initializeApp: () => ({}), auth: () => auth };
    },
    { profile: user, restore: restoreMs, tokenDelay: tokenMs }
  );
}

/** Profile imports the modular SDK from the CDN, so serve signed-in stand-ins for it. */
async function stubModularFirebase(context) {
  const modules = {
    app: 'export const initializeApp = () => ({});',
    auth: `
      const user = { ...${JSON.stringify(USER)}, getIdToken: async () => 'e2e-token' };
      const auth = { currentUser: user, onAuthStateChanged(cb) { setTimeout(() => cb(user)); return () => {}; } };
      export const getAuth = () => auth;
      export const onAuthStateChanged = (a, cb) => a.onAuthStateChanged(cb);
      export class GoogleAuthProvider {}
      const noop = async () => ({});
      export { noop as createUserWithEmailAndPassword, noop as signInWithEmailAndPassword,
        noop as signOut, noop as signInWithPopup, noop as updateProfile };`,
    firestore: `
      const ref = () => ({});
      const noop = async () => ({});
      const emptyDoc = async () => ({ exists: () => false, data: () => undefined });
      const emptyList = async () => ({ docs: [], size: 0, empty: true, forEach() {} });
      export { ref as getFirestore, ref as collection, ref as query, ref as where, ref as orderBy,
        ref as doc, ref as serverTimestamp, noop as addDoc, noop as setDoc, noop as deleteDoc,
        emptyDoc as getDoc, emptyList as getDocs };`
  };
  await context.route('https://www.gstatic.com/firebasejs/**', (route) => {
    const name = /firebase-(app|auth|firestore)\.js$/.exec(route.request().url())?.[1];
    if (!name) return route.abort();
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: modules[name]
    });
  });
}

async function seedWizardPreview(page) {
  // Seed one tab only. An init script on the context would hide a broken tab handoff.
  await page.goto('/pages/spec-brief.html?example=loyalcart');
  await page.evaluate(
    ([key, value]) => sessionStorage.setItem(key, value),
    [WIZARD_PREVIEW_STORAGE_KEY, JSON.stringify(PREVIEW_SPEC)]
  );
}

async function openBriefFromMenu(page) {
  await page.getByTestId('export-menu-toggle').click();
  const [brief] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByTestId('export-client-brief').click()
  ]);
  return { brief, errors: collectConsoleErrors(brief) };
}

test.describe('Sprint 11 Track 3 — Client Brief + Pro touchpoints', () => {
  let backend;

  async function boot(context, routes) {
    backend = await startBackend(routes);
    await useBackend(context, backend);
  }

  test.afterEach(async () => {
    await backend?.close();
    backend = null;
  });

  test('example brief renders every section, prints, and hides chrome on paper', async ({
    page,
    context
  }) => {
    await boot(context);
    await context.addInitScript(() => {
      window.printCalls = 0;
      window.print = () => (window.printCalls += 1);
    });
    const errors = collectConsoleErrors(page);
    await page.goto('/pages/spec-brief.html?example=loyalcart');
    await expect(page.getByTestId('brief-app-name')).toContainText(/LoyalCart/i);
    await expect(page.getByTestId('brief-one-liner')).not.toBeEmpty();
    await expect(page.getByTestId('brief-requirements')).toContainText(/REQ-/);
    await expect(page.getByTestId('brief-screens')).toContainText(/SCR-/);
    await expect(page.getByTestId('brief-mvp-plan')).toContainText(/TASK-/);
    await expect(page.getByTestId('brief-brand')).toHaveAttribute('href', '/');
    await assertNoOrangeOrUnderline(page);

    await page.getByTestId('brief-print-btn').click();
    expect(await page.evaluate(() => window.printCalls)).toBe(1);

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('brief-header')).toBeHidden();
    await expect(page.getByTestId('brief-document')).toBeVisible();
    await expect.poll(() => backend.names()).toContain('brief_opened');
    expect(errors).toEqual([]);
  });

  test('Export menu opens the wizard preview brief in a new tab', async ({ page, context }) => {
    await boot(context);
    await seedWizardPreview(page);
    await page.goto('/pages/spec-v2.html?preview=wizard');
    const { brief, errors } = await openBriefFromMenu(page);
    await expect(brief.getByTestId('brief-app-name')).toHaveText('Harbor Quotes');
    await expect(brief.getByTestId('brief-mvp-plan')).toContainText('TASK-001');
    await expect(brief.getByTestId('brief-data-integrations')).toContainText('Email');
    expect(errors).toEqual([]);
  });

  test('Export menu brief follows an example switched inside the viewer', async ({
    page,
    context
  }) => {
    await boot(context);
    await page.goto('/pages/spec-v2.html?example=loyalcart');
    const title = page.getByTestId('export-client-brief');
    await expect(title).toHaveAttribute('href', /example=loyalcart/);
    const other = page.locator('[data-action="load-example"]:not([data-example-id="loyalcart"])').first();
    const otherId = await other.getAttribute('data-example-id');
    await other.evaluate((el) => el.click());
    await expect(title).toHaveAttribute('href', new RegExp(`=${otherId}$`));
  });

  test('Export menu brief link is right while the saved Spec is still loading', async ({
    page,
    context
  }) => {
    await boot(context);
    await signIn(context, { restoreMs: 3000 });
    await page.goto('/pages/spec-v2.html?id=saved-1');
    await expect(page.getByTestId('export-client-brief')).toHaveAttribute('href', /\?id=saved-1$/);
  });

  test('signed-in saved Spec: Export menu opens its own brief', async ({ page, context }) => {
    const saved = { ...PREVIEW_SPEC, id: undefined, preview: false, meta: {}, title: 'Saved Quotes' };
    let auth = null;
    await boot(context, {
      '/api/v2/specs/saved-1': (req) => {
        auth = req.headers.authorization;
        return { status: 200, body: { success: true, specId: 'saved-1', specV2: saved } };
      }
    });
    await signIn(context, { restoreMs: 300 });
    await page.goto('/pages/spec-v2.html?id=saved-1');
    // The toolbar is redrawn when the Spec arrives, which closes an open menu.
    await expect(page.getByTestId('spec-v2-root')).toContainText('Saved Quotes');
    const { brief, errors } = await openBriefFromMenu(page);
    await expect(brief).toHaveURL(/spec-brief\.html\?id=saved-1$/);
    await expect(brief.getByTestId('brief-app-name')).toHaveText('Saved Quotes');
    expect(auth).toBe('Bearer e2e-token');
    await expect
      .poll(() => backend.events.find((e) => e.event === 'brief_opened'))
      .toMatchObject({ specId: 'saved-1', authorization: 'Bearer e2e-token' });
    expect(errors).toEqual([]);
  });

  for (const [status, message] of [
    [401, /Sign in to open the brief/],
    [404, /couldn’t find this Spec/],
    [500, /couldn’t load this Spec right now/]
  ]) {
    test(`saved Spec brief explains a ${status} and never shows demo content`, async ({
      page,
      context
    }) => {
      await boot(context, {
        '/api/v2/specs/saved-1': () => ({ status, body: { error: { message: 'nope' } } })
      });
      await signIn(context, { user: null });
      await page.goto('/pages/spec-brief.html?id=saved-1');
      await expect(page.getByTestId('brief-error')).toContainText(message);
      await expect(page.getByTestId('brief-document')).toHaveCount(0);
      await expect(page.getByTestId('brief-print-btn')).toHaveCount(0);
      await assertNoOrangeOrUnderline(page);
    });
  }

  test('Export menu Pro callout records the click while navigating to Pricing', async ({
    page,
    context
  }) => {
    await boot(context);
    await signIn(context, { tokenMs: 60000 });
    await page.goto('/pages/spec-v2.html?example=loyalcart');
    await page.getByTestId('export-menu-toggle').click();
    await expect(page.getByTestId('export-pro-callout')).toContainText(/\$1\.99\/mo/);
    await page.getByTestId('export-pro-cta').click();
    await page.waitForURL(/\/pages\/pricing/);
    await expect.poll(() => backend.names()).toContain('pro_cta_clicked');
    expect(backend.events.filter((e) => e.event === 'pro_cta_clicked')).toHaveLength(1);
  });

  for (const [label, credits, visible] of [
    ['0 credits', { status: 200, body: { success: true, unlimited: false, total: 0 } }, true],
    ['credits left', { status: 200, body: { success: true, unlimited: false, total: 2 } }, false],
    ['Pro', { status: 200, body: { success: true, unlimited: true, total: null } }, false],
    ['a failed credits request', { status: 400, body: { error: { message: 'down' } } }, false]
  ]) {
    test(`Profile Pro banner is ${visible ? 'shown' : 'hidden'} with ${label}`, async ({
      page,
      context
    }) => {
      await boot(context, { '/api/v3/credits': () => credits });
      await stubModularFirebase(context);
      await page.goto('/pages/profile.html');
      await expect(page.locator('#user-email')).toHaveText(USER.email);
      // Painted together with the banner once the credits request settles.
      await expect(page.locator('#info-plan')).toHaveText(credits.body.unlimited ? 'Pro' : 'Free');
      const banner = page.getByTestId('profile-upgrade-banner');
      if (!visible) {
        await expect(banner).toBeHidden();
        return;
      }
      await expect(banner).toBeVisible();
      await expect(banner).toContainText(/Unlimited Specs[\s\S]*\$1\.99\/mo/);
      await assertNoOrangeOrUnderline(page, '[data-testid="profile-upgrade-banner"]');
      await page.getByTestId('profile-upgrade-cta').click();
      await page.waitForURL(/\/pages\/pricing/);
      await expect.poll(() => backend.names()).toContain('pro_cta_clicked');
    });
  }

  test('Wizard shows the Pro card at 0 credits without interrupting typing', async ({
    page,
    context
  }) => {
    await boot(context, {
      '/api/v3/credits': () => ({ status: 200, body: { unlimited: false, total: 0 } })
    });
    await signIn(context, { restoreMs: 800 });
    const errors = collectConsoleErrors(page);
    await page.goto('/pages/new-spec.html');
    const name = page.getByTestId('wizard-app-name');
    await name.click();
    await page.keyboard.type('Harbor');
    const card = page.getByTestId('wizard-insufficient-credits');
    await expect(card).toContainText(/\$1\.99\/mo/);
    await expect(name).toBeFocused();
    await page.keyboard.type(' Quotes');
    await expect(name).toHaveValue('Harbor Quotes');
    await expect(page.getByTestId('wizard-view-specs')).toHaveAttribute('href', '/pages/profile.html');
    await expect(page.getByTestId('wizard-error')).toHaveCount(0);
    await assertNoOrangeOrUnderline(page, '[data-testid="wizard-insufficient-credits"]');
    expect(errors).toEqual([]);
  });

  test('Workspace records workspace_opened and agents_md_copied', async ({ page, context }) => {
    await boot(context);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/pages/workspace.html?id=loyalcart&demo=1');
    await expect.poll(() => backend.names()).toContain('workspace_opened');
    await page.getByTestId('copy-agents-md-btn').click();
    await expect.poll(() => backend.names()).toContain('agents_md_copied');
    expect(backend.names().filter((n) => n === 'workspace_opened')).toHaveLength(1);
  });

  test('Wizard completion is recorded even though it navigates away', async ({ page, context }) => {
    await boot(context, {
      '/api/v2/spec/wizard-generate': () => ({
        status: 200,
        body: { specId: null, persisted: false, demoMode: true, specV2: PREVIEW_SPEC }
      })
    });
    await signIn(context, { user: null, restoreMs: 1000 });
    await page.goto('/pages/new-spec.html');
    await page.locator('[data-action="apply-sample"]').first().click();
    await page.getByTestId('wizard-next-1').click();
    await page.getByTestId('wizard-next-2').click();
    await page.getByTestId('wizard-generate').click();
    await page.waitForURL(/spec-v2\.html\?preview=wizard/);
    await expect.poll(() => backend.names()).toContain('wizard_completed');
  });
});
