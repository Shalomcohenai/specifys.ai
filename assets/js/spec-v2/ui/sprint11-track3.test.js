/**
 * Sprint 11 Track 3 — Pro conversion touchpoints, Client Brief, funnel telemetry.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FUNNEL_EVENTS,
  isAllowedFunnelEvent,
  trackFunnelEvent
} from '../../shared/funnel-telemetry.js';
import { toolbarMenuHtml, TOOLBAR_ICONS } from '../../brand/toolbar-menu.js';
import {
  extractBriefSections,
  readBriefBootOptions,
  renderBriefDocumentHtml,
  createSpecBriefApp
} from '../../pages/spec-brief.js';
import { createIdeaWizard } from '../../pages/new-spec.js';
import { getSpecV2Example } from '../telemetry/spec-v2-examples-loader.js';
import { adaptSpecV2Example } from './example-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../../../');

test('Sprint 11 funnel allowlist covers conversion + brief telemetry', () => {
  for (const name of [
    'wizard_completed',
    'workspace_opened',
    'agents_md_copied',
    'pro_cta_clicked',
    'brief_opened'
  ]) {
    assert.equal(isAllowedFunnelEvent(name), true, name);
    assert.ok(FUNNEL_EVENTS.includes(name));
  }
});

test('trackFunnelEvent for Sprint 11 events never throws and uses keepalive', async () => {
  for (const name of ['workspace_opened', 'agents_md_copied', 'pro_cta_clicked', 'brief_opened']) {
    const result = await trackFunnelEvent(name, {
      baseUrl: 'https://example.test',
      preferBeacon: false,
      fetchImpl: async (_url, init) => {
        assert.equal(init.keepalive, true);
        return { ok: true, status: 202 };
      }
    });
    assert.equal(result.ok, true, name);
  }
});

test('export menu supports Client Brief item + Pro $1.99 callout', () => {
  const html = toolbarMenuHtml({
    id: 'export-menu',
    label: 'Export / Sync',
    items: [
      {
        title: 'Client / Freelancer Brief (PDF)',
        subtitle: 'Clean printable brief for quotes, clients, and developers',
        icon: TOOLBAR_ICONS.brief,
        tag: 'a',
        href: '/pages/spec-brief.html?example=loyalcart',
        testId: 'export-client-brief'
      }
    ],
    callout: {
      text: 'Want unlimited specs & ongoing AI updates? Pro is $1.99/mo',
      href: '/pages/pricing.html',
      cta: 'Upgrade to Pro — $1.99/mo',
      testId: 'export-pro-callout',
      ctaTestId: 'export-pro-cta',
      surface: 'spec-export'
    }
  });
  assert.match(html, /Client \/ Freelancer Brief \(PDF\)/);
  assert.match(html, /spec-brief\.html\?example=loyalcart/);
  assert.match(html, /export-pro-callout/);
  assert.match(html, /\$1\.99\/mo/);
  assert.match(html, /data-pro-cta="1"/);
  assert.doesNotMatch(html, /text-decoration:\s*underline/i);
  assert.doesNotMatch(html, /#(f59e0b|f97316|ea580c|ff6b35)/i);
});

test('readBriefBootOptions parses preview, example, and id modes', () => {
  assert.equal(readBriefBootOptions('preview=wizard').wizardPreview, true);
  assert.equal(readBriefBootOptions('example=loyalcart').exampleId, 'loyalcart');
  assert.equal(readBriefBootOptions('id=abc123').specId, 'abc123');
});

test('extractBriefSections + renderBriefDocumentHtml cover LoyalCart example', () => {
  const example = getSpecV2Example('loyalcart');
  assert.ok(example, 'loyalcart example present');
  const spec = adaptSpecV2Example(example);
  const sections = extractBriefSections(spec);
  assert.match(sections.title, /LoyalCart/i);
  assert.ok(sections.requirements.some((r) => /^REQ-/.test(r.id)));
  assert.ok(sections.screens.some((s) => /^SCR-/.test(s.id)));
  assert.ok(sections.dataModels.length > 0);
  assert.ok(sections.integrations.length > 0);
  assert.ok(sections.tasks.length > 0);

  const html = renderBriefDocumentHtml(sections);
  assert.match(html, /data-testid="brief-document"/);
  assert.match(html, /data-testid="brief-app-name"/);
  assert.match(html, /Key Requirements/);
  assert.match(html, /Screens List/);
  assert.match(html, /Data Models/);
  assert.match(html, /MVP Build Plan/);
  assert.match(html, /Specifys\.AI/);
  assert.doesNotMatch(html, /#(f59e0b|f97316|ea580c|ff6b35|amber)/i);
});

test('createSpecBriefApp boots example mode and exposes print action', async () => {
  const root = {
    innerHTML: '',
    addEventListener() {}
  };
  const printed = [];
  const app = createSpecBriefApp(root, {
    boot: { wizardPreview: false, exampleId: 'loyalcart', specId: null },
    printImpl: () => printed.push('print'),
    forceDemo: true
  });
  await app.boot();
  const sections = app.getSections();
  assert.ok(sections);
  assert.match(sections.title, /LoyalCart/i);
  assert.match(root.innerHTML, /brief-print-btn/);
  assert.match(root.innerHTML, /Print \/ Save as PDF/);
  assert.match(root.innerHTML, /data-testid="brief-brand"/);
});

test('wizard upgrade card shows $1.99/mo Pro copy and profile link', () => {
  const root = {
    innerHTML: '',
    querySelector() {
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({ ok: true, status: 200, async json() { return {}; } }),
    getAuthToken: async () => null,
    getCurrentUser: () => null,
    navigate: () => {}
  });
  wizard.boot();
  wizard.showUpgradeCredits(
    'You’ve used your free Spec credits. Specifys Pro is $1.99/mo for unlimited Specs & Workspace updates.'
  );
  assert.equal(wizard.getState().upgradeCredits, true);
  assert.match(root.innerHTML, /wizard-insufficient-credits/);
  assert.match(root.innerHTML, /\$1\.99\/mo/);
  assert.match(root.innerHTML, /Unlimited Specs/);
  assert.match(root.innerHTML, /wizard-view-specs/);
  assert.match(root.innerHTML, /profile\.html/);
  assert.match(root.innerHTML, /pricing\.html/);
});

test('wizard refreshCreditGate shows upgrade card for signed-in Free user with 0 credits', async () => {
  const root = {
    innerHTML: '',
    querySelector() {
      return null;
    },
    addEventListener() {}
  };
  const wizard = createIdeaWizard(root, {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return { unlimited: false, total: 0 };
      }
    }),
    getAuthToken: async () => 'tok',
    getCurrentUser: () => ({ uid: 'u1', email: 'founder@example.com' }),
    fetchCredits: async () => ({ unlimited: false, total: 0 }),
    navigate: () => {}
  });
  wizard.boot();
  await wizard.refreshCreditGate();
  assert.equal(wizard.getState().upgradeCredits, true);
  assert.match(root.innerHTML, /\$1\.99\/mo/);
});

test('profile upgrade banner markup includes $1.99/mo Specifys.AI copy', () => {
  const html = fs.readFileSync(path.join(rootDir, 'pages/profile.html'), 'utf8');
  assert.match(html, /profile-upgrade-banner/);
  assert.match(html, /Unlimited Specs &amp; Workspace Updates — \$1\.99\/mo/);
  assert.match(html, /data-testid="profile-upgrade-cta"/);
  assert.match(html, /Specifys\.AI|Specifys Pro/);
  assert.doesNotMatch(html, /text-decoration:\s*underline/);
});

test('spec-brief page + CSS exist with print styles and no orange/underline', () => {
  const page = fs.readFileSync(path.join(rootDir, 'pages/spec-brief.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'assets/css/pages/spec-brief.css'), 'utf8');
  assert.match(page, /spec-brief-root/);
  assert.match(page, /Specifys\.AI/);
  assert.match(page, /noindex/);
  assert.match(css, /@media print/);
  assert.match(css, /\.brief-print-btn/);
  assert.doesNotMatch(css, /text-decoration:\s*underline/);
  assert.doesNotMatch(css, /#(f59e0b|f97316|ea580c|ff6b35|d97706)/i);
  assert.doesNotMatch(css, /!important/);
});
